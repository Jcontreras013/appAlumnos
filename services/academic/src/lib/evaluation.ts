import { type AccessClaims, conflict } from "@escolar/service-kit";
import {
  type AssignmentDto,
  type AttendanceSheetDto,
  type AttendanceStatus,
  type AttendanceWeekDto,
  addDays,
  attendanceRate,
  attendanceRiskRules,
  currentPeriod,
  type DayOffDto,
  DEFAULT_PASSING_GRADE,
  dayOffOn,
  defaultPeriods,
  type GradebookDto,
  type GradeProgressDto,
  type GradingPeriodDto,
  mondayOf,
  periodGrade,
  personName,
  RISK_RULES,
  type SchoolFollowUpDto,
  type SectionDto,
  type StudentRiskDto,
  type TeacherClassDto,
  type TeacherTodayDto,
} from "@escolar/shared";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import {
  activities,
  attendanceRecords,
  conductIncidents,
  conductMeasures,
  enrollments,
  evaluationSettings,
  gradingPeriods,
  type SchoolYear,
  scores,
  studentFollowUps,
  students,
  substitutions,
  teacherLeaves,
  teachingAssignments,
} from "../db/schema";
import { dayOffFor, daysOffBetween } from "./calendar";
import { weekBoard } from "./plans";
import { findCurrentYear, listAssignments, listSections } from "./queries";
import { photoVersionOf } from "./student-photos";

export const toPeriodDto = (p: typeof gradingPeriods.$inferSelect): GradingPeriodDto => ({
  id: p.id,
  number: p.number,
  name: p.name,
  startsOn: p.startsOn,
  endsOn: p.endsOn,
  closesOn: p.closesOn,
});

export async function passingGradeOf(db: DbOrTx, schoolId: string): Promise<number> {
  const [row] = await db.select().from(evaluationSettings).where(eq(evaluationSettings.schoolId, schoolId));
  return row?.passingGrade ?? DEFAULT_PASSING_GRADE;
}

export async function listPeriods(
  db: DbOrTx,
  schoolId: string,
  schoolYearId: string,
): Promise<GradingPeriodDto[]> {
  const rows = await db
    .select()
    .from(gradingPeriods)
    .where(and(eq(gradingPeriods.schoolId, schoolId), eq(gradingPeriods.schoolYearId, schoolYearId)))
    .orderBy(asc(gradingPeriods.number));
  return rows.map(toPeriodDto);
}

/** Crea los parciales por defecto del año si todavía no tiene. */
export async function ensureDefaultPeriods(db: DbOrTx, year: SchoolYear): Promise<GradingPeriodDto[]> {
  const existing = await listPeriods(db, year.schoolId, year.id);
  if (existing.length > 0) return existing;
  await db.insert(gradingPeriods).values(
    defaultPeriods(year.startsOn, year.endsOn).map((p, i) => ({
      schoolId: year.schoolId,
      schoolYearId: year.id,
      number: i + 1,
      ...p,
    })),
  );
  return listPeriods(db, year.schoolId, year.id);
}

/** Alumnos con matrícula activa en la sección, por apellido. */
export async function rosterOf(db: DbOrTx, schoolId: string, sectionIds: string[]) {
  if (sectionIds.length === 0) return [];
  return db
    .select({
      studentId: students.id,
      sectionId: enrollments.sectionId,
      firstNames: students.firstNames,
      lastNames: students.lastNames,
      nationalId: students.nationalId,
      userId: students.userId,
      photoKey: students.photoKey,
      photoUpdatedAt: students.photoUpdatedAt,
    })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(
      and(
        eq(enrollments.schoolId, schoolId),
        inArray(enrollments.sectionId, sectionIds),
        eq(enrollments.status, "activa"),
      ),
    )
    .orderBy(asc(students.lastNames), asc(students.firstNames));
}

/** Clases que cubre hoy alguien como sustituto (licencia y sustitución vigentes). */
async function substitutionsCoveredBy(db: DbOrTx, schoolId: string, userId: string, date: string) {
  return db
    .select({ assignmentId: substitutions.assignmentId })
    .from(substitutions)
    .innerJoin(teacherLeaves, eq(teacherLeaves.id, substitutions.leaveId))
    .where(
      and(
        eq(substitutions.schoolId, schoolId),
        eq(substitutions.substituteUserId, userId),
        isNull(substitutions.cancelledAt),
        isNull(teacherLeaves.cancelledAt),
        lte(substitutions.startsOn, date),
        gte(substitutions.endsOn, date),
      ),
    );
}

/**
 * ¿Puede esta persona calificar esta clase hoy? La dirección y coordinación siempre; el titular,
 * mientras no esté de licencia; y el sustituto, solo mientras dura su sustitución.
 */
export async function canGrade(
  db: DbOrTx,
  auth: AccessClaims,
  assignment: Pick<AssignmentDto, "id" | "teacherUserId">,
  date: string,
): Promise<boolean> {
  if (auth.role === "admin" || auth.role === "coordinador") return true;
  if (!auth.schoolId) return false;
  if (assignment.teacherUserId === auth.userId) return true;
  const covered = await substitutionsCoveredBy(db, auth.schoolId, auth.userId, date);
  return covered.some((c) => c.assignmentId === assignment.id);
}

/** ¿Puede tomar asistencia en la sección? Dirección, coordinación, secretaría o quien da clases ahí. */
export async function canTakeAttendance(db: DbOrTx, auth: AccessClaims, section: SectionDto, date: string) {
  if (["admin", "coordinador", "secretaria"].includes(auth.role)) return true;
  if (!auth.schoolId) return false;
  const own = await db
    .select({ id: teachingAssignments.id })
    .from(teachingAssignments)
    .where(
      and(eq(teachingAssignments.sectionId, section.id), eq(teachingAssignments.teacherUserId, auth.userId)),
    )
    .limit(1);
  if (own.length) return true;
  const covered = await substitutionsCoveredBy(db, auth.schoolId, auth.userId, date);
  if (covered.length === 0) return false;
  const inSection = await db
    .select({ id: teachingAssignments.id })
    .from(teachingAssignments)
    .where(
      and(
        eq(teachingAssignments.sectionId, section.id),
        inArray(
          teachingAssignments.id,
          covered.map((c) => c.assignmentId),
        ),
      ),
    )
    .limit(1);
  return inSection.length > 0;
}

/** Clases del maestro: las propias del año vigente y las que cubre hoy como sustituto. */
export async function teacherClasses(
  db: DbOrTx,
  schoolId: string,
  userId: string,
  date: string,
): Promise<TeacherClassDto[]> {
  const year = await findCurrentYear(db, schoolId);
  if (!year) return [];
  const all = await listAssignments(db, schoolId, { schoolYearId: year.id });
  const covered = new Set(
    (await substitutionsCoveredBy(db, schoolId, userId, date)).map((c) => c.assignmentId),
  );
  const mine = all.filter((a) => a.teacherUserId === userId || covered.has(a.id));
  const roster = await rosterOf(db, schoolId, [...new Set(mine.map((a) => a.sectionId))]);
  return mine.map((assignment) => ({
    assignment,
    substituting: assignment.teacherUserId !== userId,
    students: roster.filter((r) => r.sectionId === assignment.sectionId).length,
  }));
}

export async function gradebook(
  db: DbOrTx,
  schoolId: string,
  assignment: AssignmentDto,
  periods: GradingPeriodDto[],
  period: GradingPeriodDto,
  canEdit: boolean,
): Promise<GradebookDto> {
  const passingGrade = await passingGradeOf(db, schoolId);
  const acts = await db
    .select()
    .from(activities)
    .where(and(eq(activities.assignmentId, assignment.id), eq(activities.periodId, period.id)))
    .orderBy(asc(activities.date), asc(activities.createdAt));
  const roster = await rosterOf(db, schoolId, [assignment.sectionId]);
  const marks = acts.length
    ? await db
        .select()
        .from(scores)
        .where(
          inArray(
            scores.activityId,
            acts.map((a) => a.id),
          ),
        )
    : [];
  const pointsOf = new Map(marks.map((m) => [`${m.activityId}:${m.studentId}`, m.points]));
  const activityDtos = acts.map((a) => ({ id: a.id, name: a.name, maxPoints: a.maxPoints, date: a.date }));

  return {
    assignment,
    period,
    periods,
    passingGrade,
    canEdit,
    activities: activityDtos,
    possible: activityDtos.reduce((acc, a) => acc + a.maxPoints, 0),
    students: roster.map((r) => {
      const own: Record<string, number | null> = {};
      for (const a of acts) {
        own[a.id] = pointsOf.get(`${a.id}:${r.studentId}`) ?? null;
      }
      const result = periodGrade(activityDtos, own);
      return {
        studentId: r.studentId,
        name: personName(r),
        nationalId: r.nationalId,
        photoVersion: photoVersionOf(r),
        scores: own,
        ...result,
        atRisk:
          result.projected !== null &&
          result.possible >= RISK_RULES.minPointsToProject &&
          result.projected < passingGrade,
      };
    }),
  };
}

export async function attendanceSheet(
  db: DbOrTx,
  schoolId: string,
  section: SectionDto,
  date: string,
  canEdit: boolean,
): Promise<AttendanceSheetDto> {
  const roster = await rosterOf(db, schoolId, [section.id]);
  const ids = roster.map((r) => r.studentId);
  const [marks, suspensions, dayOff, taken, daysOff] = await Promise.all([
    db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.sectionId, section.id), eq(attendanceRecords.date, date))),
    // Quién está suspendido ese día (suspensiones de Conducta no anuladas): la maestra lo ve en la lista.
    ids.length
      ? db
          .select({ studentId: conductIncidents.studentId, until: conductMeasures.endsOn })
          .from(conductMeasures)
          .innerJoin(
            conductIncidents,
            and(
              eq(conductIncidents.schoolId, conductMeasures.schoolId),
              eq(conductIncidents.id, conductMeasures.incidentId),
            ),
          )
          .where(
            and(
              eq(conductMeasures.schoolId, schoolId),
              eq(conductMeasures.kind, "suspension"),
              isNull(conductMeasures.cancelledAt),
              inArray(conductIncidents.studentId, ids),
              lte(conductMeasures.startsOn, date),
              gte(conductMeasures.endsOn, date),
            ),
          )
      : Promise.resolve([]),
    dayOffFor(db, schoolId, date),
    // Los días anteriores con asistencia, para la racha.
    db
      .selectDistinct({ date: attendanceRecords.date })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.schoolId, schoolId),
          eq(attendanceRecords.sectionId, section.id),
          gte(attendanceRecords.date, addDays(date, -STREAK_LOOKBACK_DAYS)),
          lt(attendanceRecords.date, date),
        ),
      ),
    daysOffBetween(db, schoolId, addDays(date, -STREAK_LOOKBACK_DAYS), addDays(date, -1)),
  ]);
  const streak = attendanceStreak(date, new Set(taken.map((t) => t.date)), section.classDays, daysOff);
  const suspendedUntil = new Map<string, string>();
  for (const s of suspensions) {
    if (s.until && s.until > (suspendedUntil.get(s.studentId) ?? ""))
      suspendedUntil.set(s.studentId, s.until);
  }
  const totals = { presente: 0, ausente: 0, tarde: 0, justificada: 0, sin_registro: 0 };
  const rows = roster.map((r) => {
    const status = (marks.find((m) => m.studentId === r.studentId)?.status ??
      null) as AttendanceStatus | null;
    totals[status ?? "sin_registro"]++;
    return {
      studentId: r.studentId,
      name: personName(r),
      photoVersion: photoVersionOf(r),
      status,
      suspendedUntil: suspendedUntil.get(r.studentId) ?? null,
    };
  });
  return { section, date, students: rows, totals, canEdit, dayOff, streak };
}

/** Cuántos días hacia atrás se mira para la racha de asistencia (un parcial y algo más). */
const STREAK_LOOKBACK_DAYS = 120;

/**
 * La racha de una sección: cuántos días de clase seguidos, justo antes de `date`, tienen la asistencia
 * pasada. Los fines de semana (o los días que la jornada no tiene clase) y los feriados no la cortan.
 */
export function attendanceStreak(
  date: string,
  taken: ReadonlySet<string>,
  classDays: readonly number[],
  daysOff: Pick<DayOffDto, "startsOn" | "endsOn">[],
  lookback = STREAK_LOOKBACK_DAYS,
): number {
  let streak = 0;
  for (let back = 1; back <= lookback; back++) {
    const day = addDays(date, -back);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
    if (!classDays.includes(weekday) || dayOffOn(day, daysOff)) continue;
    if (!taken.has(day)) break;
    streak++;
  }
  return streak;
}

/** Días de `from` a `to` (fechas AAAA-MM-DD); negativo si `to` ya pasó. */
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Avance de notas del parcial en estas clases: una clase está completa cuando reparte los 100 puntos
 * y todos sus alumnos tienen nota en cada actividad. Devuelve también las actividades y las notas
 * (indexadas) para quien las necesite (los alumnos en riesgo).
 */
async function gradeProgress(
  db: DbOrTx,
  schoolId: string,
  period: GradingPeriodDto | null,
  assignments: AssignmentDto[],
  roster: Awaited<ReturnType<typeof rosterOf>>,
) {
  const acts =
    period && assignments.length
      ? await db
          .select()
          .from(activities)
          .where(
            and(
              eq(activities.schoolId, schoolId),
              eq(activities.periodId, period.id),
              inArray(
                activities.assignmentId,
                assignments.map((a) => a.id),
              ),
            ),
          )
      : [];
  const marks = acts.length
    ? await db
        .select()
        .from(scores)
        .where(
          inArray(
            scores.activityId,
            acts.map((a) => a.id),
          ),
        )
    : [];
  // Con cientos de alumnos y actividades, buscar en listas se vuelve cuadrático: se indexa una vez.
  const pointsByKey = new Map(marks.map((m) => [`${m.activityId}:${m.studentId}`, m.points]));
  const scoreOf = (activityId: string, studentId: string) =>
    pointsByKey.get(`${activityId}:${studentId}`) ?? null;

  const items: GradeProgressDto[] = assignments.map((assignment) => {
    const own = acts.filter((a) => a.assignmentId === assignment.id);
    const kids = roster.filter((r) => r.sectionId === assignment.sectionId);
    const studentsComplete = kids.filter((k) => own.every((a) => scoreOf(a.id, k.studentId) !== null)).length;
    const possible = own.reduce((acc, a) => acc + a.maxPoints, 0);
    return {
      assignment,
      activities: own.length,
      possible,
      studentsComplete: own.length ? studentsComplete : 0,
      students: kids.length,
      complete: possible >= 100 && kids.length > 0 && studentsComplete === kids.length,
    };
  });
  return { acts, scoreOf, items };
}

/**
 * El cierre de notas del parcial vigente para las clases de un maestro: cuántos días faltan y
 * cuántas ya tienen las notas completas. Null si no hay parcial vigente o ya cerró.
 */
export async function teacherGradeClose(
  db: DbOrTx,
  schoolId: string,
  assignments: AssignmentDto[],
  date: string,
): Promise<TeacherTodayDto["close"]> {
  if (!assignments.length) return null;
  const year = await findCurrentYear(db, schoolId);
  if (!year) return null;
  const period = currentPeriod(await listPeriods(db, schoolId, year.id), date);
  if (!period) return null;
  const daysToClose = daysBetween(date, period.closesOn);
  if (daysToClose < 0) return null;
  const roster = await rosterOf(db, schoolId, [...new Set(assignments.map((a) => a.sectionId))]);
  const { items } = await gradeProgress(db, schoolId, period, assignments, roster);
  return { period, daysToClose, complete: items.filter((i) => i.complete).length, total: items.length };
}

/**
 * Seguimiento del centro para la dirección (y, resumido, para la departamental):
 * avance de notas del parcial vigente, asistencia y alumnos en riesgo ANTES del cierre.
 */
export async function followUp(db: DbOrTx, schoolId: string, date: string): Promise<SchoolFollowUpDto> {
  const empty: SchoolFollowUpDto = {
    date,
    period: null,
    passingGrade: DEFAULT_PASSING_GRADE,
    daysToClose: null,
    gradeProgress: { complete: 0, total: 0, items: [] },
    attendance: {
      rate7d: null,
      sectionsRecordedToday: 0,
      sections: 0,
      dayOff: null,
      todayRate: null,
      week: { days: [], sections: [] },
    },
    studentsAtRisk: [],
    plans: {
      weekStart: mondayOf(date),
      deadline: mondayOf(date),
      total: 0,
      delivered: 0,
      approved: 0,
      overdue: 0,
      dayOff: null,
    },
  };
  const year = await findCurrentYear(db, schoolId);
  if (!year) return empty;
  const [periods, passingGrade, assignments, sectionList] = await Promise.all([
    listPeriods(db, schoolId, year.id),
    passingGradeOf(db, schoolId),
    listAssignments(db, schoolId, { schoolYearId: year.id }),
    listSections(db, schoolId, year.id),
  ]);
  const period = currentPeriod(periods, date);
  const roster = await rosterOf(
    db,
    schoolId,
    sectionList.map((s) => s.id),
  );

  // ── Notas del parcial ──
  const { acts, scoreOf, items } = await gradeProgress(db, schoolId, period, assignments, roster);

  // ── Asistencia ──
  const since = addDays(date, -(RISK_RULES.attendanceWindowDays - 1));
  const records = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.schoolId, schoolId),
        gte(attendanceRecords.date, since),
        lte(attendanceRecords.date, date),
      ),
    );
  const last7 = addDays(date, -6);
  const rate7d = attendanceRate(records.filter((r) => r.date >= last7).map((r) => r.status));
  const sectionsRecordedToday = new Set(records.filter((r) => r.date === date).map((r) => r.sectionId)).size;
  const todayRate = attendanceRate(records.filter((r) => r.date === date).map((r) => r.status));
  const week = attendanceWeek(records, sectionList, date);
  const recordsByStudent = new Map<string, AttendanceStatus[]>();
  for (const r of records) {
    const list = recordsByStudent.get(r.studentId);
    if (list) list.push(r.status);
    else recordsByStudent.set(r.studentId, [r.status]);
  }

  // ── Alumnos en riesgo ──
  const studentsAtRisk: StudentRiskDto[] = [];
  for (const kid of roster) {
    const own = recordsByStudent.get(kid.studentId) ?? [];
    const rate = attendanceRate(own);
    const absences = own.filter((s) => s === "ausente").length;
    const counted = own.filter((s) => s !== "justificada").length;
    // En fin de semana (uno o dos encuentros por semana) la alerta salta desde la primera falta.
    const rules = attendanceRiskRules(sectionList.find((s) => s.id === kid.sectionId)?.classDays ?? []);
    const attendanceRisk =
      absences >= rules.maxAbsences ||
      (rate !== null && counted >= rules.minAttendanceDays && rate < rules.minAttendanceRate);

    const failing: StudentRiskDto["failing"] = [];
    for (const assignment of assignments.filter((a) => a.sectionId === kid.sectionId)) {
      const own2 = acts.filter((a) => a.assignmentId === assignment.id);
      const result = periodGrade(
        own2,
        Object.fromEntries(own2.map((a) => [a.id, scoreOf(a.id, kid.studentId)])),
      );
      if (
        result.projected !== null &&
        result.possible >= RISK_RULES.minPointsToProject &&
        result.projected < passingGrade
      ) {
        failing.push({ subjectName: assignment.subjectName, projected: result.projected });
      }
    }
    if (attendanceRisk || failing.length) {
      studentsAtRisk.push({
        studentId: kid.studentId,
        name: personName(kid),
        sectionId: kid.sectionId,
        sectionLabel: sectionList.find((s) => s.id === kid.sectionId)?.label ?? "",
        attendanceRate: rate,
        absences,
        failing,
        lastFollowUp: null,
        followUps: 0,
      });
    }
  }

  // ── Qué se ha hecho con cada alumno en riesgo ──
  if (studentsAtRisk.length) {
    const actions = await db
      .select({
        studentId: studentFollowUps.studentId,
        kind: studentFollowUps.kind,
        date: studentFollowUps.date,
      })
      .from(studentFollowUps)
      .where(
        and(
          eq(studentFollowUps.schoolId, schoolId),
          inArray(
            studentFollowUps.studentId,
            studentsAtRisk.map((s) => s.studentId),
          ),
        ),
      )
      .orderBy(desc(studentFollowUps.date), desc(studentFollowUps.createdAt));
    for (const s of studentsAtRisk) {
      const own = actions.filter((a) => a.studentId === s.studentId);
      s.followUps = own.length;
      s.lastFollowUp = own[0] ? { kind: own[0].kind, date: own[0].date } : null;
    }
  }

  return {
    date,
    period,
    passingGrade,
    daysToClose: period ? daysBetween(date, period.closesOn) : null,
    gradeProgress: { complete: items.filter((i) => i.complete).length, total: items.length, items },
    attendance: {
      rate7d,
      sectionsRecordedToday,
      sections: sectionList.length,
      dayOff: await dayOffFor(db, schoolId, date),
      todayRate,
      week,
    },
    studentsAtRisk,
    plans: await plansSummary(db, schoolId, assignments, date),
  };
}

/**
 * El mapa de calor de la semana: por sección, la asistencia de cada día de clase de lunes a `date`
 * (los días que vienen quedan vacíos). Sábado y domingo solo salen si alguna jornada tiene clases.
 */
export function attendanceWeek(
  records: Array<{ sectionId: string; date: string; status: AttendanceStatus }>,
  sectionList: Array<{ id: string; label: string; classDays: number[] }>,
  date: string,
): AttendanceWeekDto {
  const monday = mondayOf(date);
  const weekend = [6, 7].filter((d) => sectionList.some((s) => s.classDays.includes(d)));
  const weekdays = [1, 2, 3, 4, 5, ...weekend];
  const days = weekdays.map((d) => addDays(monday, d - 1));
  const sections = sectionList.map((s) => ({
    sectionId: s.id,
    label: s.label,
    rates: days.map((day) =>
      day > date
        ? null
        : attendanceRate(records.filter((r) => r.sectionId === s.id && r.date === day).map((r) => r.status)),
    ),
  }));
  return { days, sections };
}

async function plansSummary(
  db: DbOrTx,
  schoolId: string,
  assignments: AssignmentDto[],
  date: string,
): Promise<SchoolFollowUpDto["plans"]> {
  const board = await weekBoard(db, schoolId, assignments, mondayOf(date), date);
  return {
    weekStart: board.weekStart,
    deadline: board.deadline,
    total: board.rows.length,
    delivered: board.rows.filter((r) => r.submittedAt !== null).length,
    approved: board.totals.aprobada,
    overdue: board.totals.atrasadas,
    dayOff: board.dayOff,
  };
}

/**
 * Crea o actualiza una actividad de la libreta (del cuaderno o de una tarea del aula virtual). Cada
 * parcial vale 100 puntos: las actividades de una clase no pueden repartir más, y una actividad no
 * puede valer menos que una nota ya puesta. Va dentro de la transacción de quien la llama.
 */
export async function saveActivity(
  tx: DbOrTx,
  input: {
    id: string;
    schoolId: string;
    assignmentId: string;
    periodId: string;
    name: string;
    maxPoints: number;
    date: string;
    userId: string;
  },
): Promise<void> {
  const [existing] = await tx
    .select()
    .from(activities)
    .where(and(eq(activities.schoolId, input.schoolId), eq(activities.id, input.id)));
  if (existing && existing.assignmentId !== input.assignmentId)
    throw conflict("Esa actividad es de otra clase");
  const others = await tx
    .select({ id: activities.id, maxPoints: activities.maxPoints })
    .from(activities)
    .where(and(eq(activities.assignmentId, input.assignmentId), eq(activities.periodId, input.periodId)));
  const used = others.filter((a) => a.id !== input.id).reduce((acc, a) => acc + a.maxPoints, 0);
  if (used + input.maxPoints > 100) {
    throw conflict(
      `El parcial ya tiene ${used} puntos repartidos; a esta actividad le puedes dar hasta ${100 - used}`,
    );
  }
  if (existing) {
    const tooHigh = await tx
      .select({ points: scores.points })
      .from(scores)
      .where(and(eq(scores.activityId, input.id), gt(scores.points, input.maxPoints)))
      .limit(1);
    if (tooHigh.length) throw conflict("Hay notas mayores a ese valor; corrígelas antes de bajarlo");
    await tx
      .update(activities)
      .set({
        name: input.name,
        maxPoints: input.maxPoints,
        date: input.date,
        periodId: input.periodId,
        updatedAt: new Date(),
      })
      .where(eq(activities.id, input.id));
  } else {
    await tx.insert(activities).values({
      id: input.id,
      schoolId: input.schoolId,
      assignmentId: input.assignmentId,
      periodId: input.periodId,
      name: input.name,
      maxPoints: input.maxPoints,
      date: input.date,
      createdByUserId: input.userId,
    });
  }
}
