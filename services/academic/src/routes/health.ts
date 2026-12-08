import { conflict, forbidden, notFound, parseOrThrow, requireRole, tenantOf } from "@escolar/service-kit";
import {
  addDays,
  type CounselingCaseDto,
  type CounselingNoteDto,
  type CounselingStudentDto,
  counselingNoteInputSchema,
  counselingNoteUpdateSchema,
  type FamilyHealthDto,
  type HealthRecordDto,
  type HealthStudentDto,
  healthRecordInputSchema,
  isIsoDate,
  type NoticeRequest,
  type NurseVisitDto,
  nurseVisitInputSchema,
  type ReferralDto,
  type Role,
  referralInputSchema,
  referralUpdateSchema,
  searchWords,
} from "@escolar/shared";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, max, min, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import {
  type CounselingNote,
  type CounselingReferral,
  counselingNotes,
  counselingReferrals,
  enrollments,
  grades,
  guardians,
  type NurseVisit,
  nurseVisits,
  sections,
  studentGuardians,
  studentHealth,
  students,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { childrenOf, studentOf } from "../lib/family";
import { bearerOf } from "../lib/identity-client";
import { allWords, findCurrentYear, sectionLabel } from "../lib/queries";
import { teacherSectionIds } from "../lib/teacher-enrollment";

/** Ven la ficha de salud y las visitas a enfermería. */
const HEALTH_READERS = ["enfermeria", "admin", "coordinador", "secretaria", "psicologia"] as const;
/** Corrigen la ficha de salud. */
const HEALTH_WRITERS = ["enfermeria", "admin", "secretaria"] as const;
/** Anotan una visita a enfermería (en un centro sin enfermera, la oficina da los primeros auxilios). */
const VISIT_WRITERS = ["enfermeria", "admin", "coordinador", "secretaria"] as const;
/** Ven cuántas atenciones tuvo cada alumno en psicología, nunca su contenido. */
const DIRECTION = ["admin", "coordinador"] as const;
/** Piden a psicología que atienda a un alumno. */
const REFERRERS = ["admin", "coordinador", "secretaria", "docente", "enfermeria"] as const;

const idParams = z.object({ id: z.uuid() });
const searchQuery = z.object({ q: z.string().trim().max(80).default("") });
const rangeQuery = z.object({
  desde: z.string().refine(isIsoDate).optional(),
  hasta: z.string().refine(isIsoDate).optional(),
});
const referralQuery = z.object({ estado: z.enum(["abiertas", "cerradas"]).default("abiertas") });

/** Inicio del día en Honduras (UTC-6, sin horario de verano). */
const dayStart = (date: string) => new Date(`${date}T06:00:00Z`);

const studentName = sql<string>`${students.firstNames} || ' ' || ${students.lastNames}`;

/** Grado y sección de cada alumno en el año en curso (matrícula activa). */
async function sectionsOf(db: DbOrTx, schoolId: string, studentIds: string[]): Promise<Map<string, string>> {
  const year = await findCurrentYear(db, schoolId);
  if (!year || studentIds.length === 0) return new Map();
  const rows = await db
    .select({ studentId: enrollments.studentId, gradeName: grades.name, sectionName: sections.name })
    .from(enrollments)
    .innerJoin(sections, eq(sections.id, enrollments.sectionId))
    .innerJoin(grades, eq(grades.id, sections.gradeId))
    .where(
      and(
        eq(enrollments.schoolId, schoolId),
        eq(enrollments.schoolYearId, year.id),
        eq(enrollments.status, "activa"),
        inArray(enrollments.studentId, studentIds),
      ),
    );
  return new Map(rows.map((r) => [r.studentId, sectionLabel(r.gradeName, r.sectionName)]));
}

async function namesOf(db: DbOrTx, schoolId: string, studentIds: string[]): Promise<Map<string, string>> {
  if (studentIds.length === 0) return new Map();
  const rows = await db
    .select({ id: students.id, name: studentName })
    .from(students)
    .where(and(eq(students.schoolId, schoolId), inArray(students.id, studentIds)));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Nombre y sección de cada alumno, para armar las listas. */
async function labelsOf(db: DbOrTx, schoolId: string, studentIds: string[]) {
  const ids = [...new Set(studentIds)];
  const [names, labels] = await Promise.all([namesOf(db, schoolId, ids), sectionsOf(db, schoolId, ids)]);
  return {
    name: (id: string) => names.get(id) ?? "Alumno",
    section: (id: string) => labels.get(id) ?? null,
  };
}

/**
 * Alumnos con matrícula activa este año que coinciden con lo buscado. Sin búsqueda, los que tienen
 * alergias o condiciones anotadas (lo que enfermería necesita tener a la vista).
 */
async function findStudents(
  db: DbOrTx,
  schoolId: string,
  q: string,
  scope: { sectionIds?: string[] } = {},
): Promise<HealthStudentDto[]> {
  const year = await findCurrentYear(db, schoolId);
  if (!year) return [];
  if (scope.sectionIds && scope.sectionIds.length === 0) return [];
  const words = searchWords(q);
  const alert = sql<boolean>`(${studentHealth.allergies} is not null or ${studentHealth.conditions} is not null or ${students.medicalNotes} is not null)`;
  const rows = await db
    .select({
      id: students.id,
      fullName: studentName,
      gradeName: grades.name,
      sectionName: sections.name,
      alert,
    })
    .from(students)
    .innerJoin(
      enrollments,
      and(
        eq(enrollments.studentId, students.id),
        eq(enrollments.schoolYearId, year.id),
        eq(enrollments.status, "activa"),
      ),
    )
    .innerJoin(sections, eq(sections.id, enrollments.sectionId))
    .innerJoin(grades, eq(grades.id, sections.gradeId))
    .leftJoin(
      studentHealth,
      and(eq(studentHealth.schoolId, students.schoolId), eq(studentHealth.studentId, students.id)),
    )
    .where(
      and(
        eq(students.schoolId, schoolId),
        words.length ? allWords(studentName, words) : alert,
        scope.sectionIds ? inArray(enrollments.sectionId, scope.sectionIds) : undefined,
      ),
    )
    .orderBy(asc(students.lastNames), asc(students.firstNames))
    .limit(words.length ? 30 : 300);
  return rows.map((r) => ({
    id: r.id,
    fullName: r.fullName,
    sectionLabel: sectionLabel(r.gradeName, r.sectionName),
    alert: r.alert,
  }));
}

async function requireStudent(db: DbOrTx, schoolId: string, studentId: string) {
  const [row] = await db
    .select({
      id: students.id,
      name: studentName,
      medicalNotes: students.medicalNotes,
      userId: students.userId,
      selfResponsible: students.selfResponsible,
    })
    .from(students)
    .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)));
  if (!row) throw notFound("No se encontró al alumno");
  return row;
}

/** Las cuentas que reciben el aviso de enfermería: sus responsables y, si responde por sí mismo, el alumno. */
async function familyUsersOf(db: DbOrTx, schoolId: string, studentId: string): Promise<string[]> {
  const [rows, student] = await Promise.all([
    db
      .select({ userId: guardians.userId })
      .from(studentGuardians)
      .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
      .where(and(eq(studentGuardians.schoolId, schoolId), eq(studentGuardians.studentId, studentId))),
    requireStudent(db, schoolId, studentId),
  ]);
  const ids = rows.map((r) => r.userId);
  if (student.selfResponsible) ids.push(student.userId);
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

const toVisitDto = (
  v: NurseVisit,
  label: { name: (id: string) => string; section: (id: string) => string | null },
): NurseVisitDto => ({
  id: v.id,
  studentId: v.studentId,
  studentName: label.name(v.studentId),
  sectionLabel: label.section(v.studentId),
  occurredAt: v.occurredAt.toISOString(),
  reason: v.reason,
  care: v.care,
  medication: v.medication,
  temperature: v.temperature,
  outcome: v.outcome,
  byName: v.byName,
  familyNotified: v.familyNotified,
});

const toNoteDto = (n: CounselingNote, userId: string): CounselingNoteDto => ({
  id: n.id,
  studentId: n.studentId,
  sessionDate: n.sessionDate,
  kind: n.kind,
  summary: n.summary,
  agreements: n.agreements,
  followUpOn: n.followUpOn,
  byName: n.byName,
  mine: n.byUserId === userId,
  createdAt: n.createdAt.toISOString(),
  updatedAt: n.updatedAt.toISOString(),
});

async function toReferralDtos(
  db: DbOrTx,
  schoolId: string,
  rows: CounselingReferral[],
): Promise<ReferralDto[]> {
  const label = await labelsOf(
    db,
    schoolId,
    rows.map((r) => r.studentId),
  );
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    studentName: label.name(r.studentId),
    sectionLabel: label.section(r.studentId),
    reason: r.reason,
    byName: r.byName,
    createdAt: r.createdAt.toISOString(),
    status: r.status,
    response: r.response,
    attendedByName: r.attendedByName,
    attendedAt: r.attendedAt?.toISOString() ?? null,
  }));
}

/**
 * Enfermería y psicología del centro.
 *
 * Enfermería lleva la ficha de salud de cada alumno y anota cada visita; la familia la ve en CONECTA y
 * recibe aviso en el teléfono. Psicología escribe notas confidenciales de cada atención: solo las lee el
 * personal de psicología (la dirección ve cuántas y cuándo, no qué dicen). Los maestros y la oficina le
 * derivan alumnos con un motivo y ven solo cómo va su derivación.
 */
export async function healthRoutes(app: FastifyInstance, { db, identity, today }: AcademicDeps) {
  const only = (...roles: readonly Role[]) => ({ preHandler: [app.authenticate, requireRole(...roles)] });
  const notify = (request: FastifyRequest, notice: NoticeRequest) =>
    identity
      .notify(bearerOf(request), notice)
      .then(() => true)
      .catch(() => false);

  // ───────────────────────────── Enfermería ─────────────────────────────

  app.get("/health/students", only(...HEALTH_READERS), async (request): Promise<HealthStudentDto[]> => {
    const { q } = parseOrThrow(searchQuery, request.query);
    return findStudents(db, tenantOf(request), q);
  });

  app.get("/health/students/:id", only(...HEALTH_READERS), async (request): Promise<HealthRecordDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const student = await requireStudent(db, schoolId, id);
    const [[record], family, labels] = await Promise.all([
      db
        .select()
        .from(studentHealth)
        .where(and(eq(studentHealth.schoolId, schoolId), eq(studentHealth.studentId, id))),
      db
        .select({
          name: guardians.fullName,
          relationship: studentGuardians.relationship,
          phone: guardians.phone,
          isPrimary: studentGuardians.isPrimary,
        })
        .from(studentGuardians)
        .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
        .where(and(eq(studentGuardians.schoolId, schoolId), eq(studentGuardians.studentId, id)))
        .orderBy(desc(studentGuardians.isPrimary), asc(guardians.fullName)),
      sectionsOf(db, schoolId, [id]),
    ]);
    return {
      studentId: id,
      studentName: student.name,
      sectionLabel: labels.get(id) ?? null,
      bloodType: (record?.bloodType as HealthRecordDto["bloodType"]) ?? null,
      allergies: record?.allergies ?? null,
      conditions: record?.conditions ?? null,
      medications: record?.medications ?? null,
      emergencyName: record?.emergencyName ?? null,
      emergencyPhone: record?.emergencyPhone ?? null,
      insurance: record?.insurance ?? null,
      doctor: record?.doctor ?? null,
      notes: record?.notes ?? null,
      enrollmentNotes: student.medicalNotes,
      updatedByName: record?.updatedByName ?? null,
      updatedAt: record?.updatedAt.toISOString() ?? null,
      guardians: family,
    };
  });

  app.put("/health/students/:id", only(...HEALTH_WRITERS), async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(healthRecordInputSchema, request.body);
    await requireStudent(db, schoolId, id);
    const values = {
      bloodType: input.bloodType ?? null,
      allergies: input.allergies ?? null,
      conditions: input.conditions ?? null,
      medications: input.medications ?? null,
      emergencyName: input.emergencyName ?? null,
      emergencyPhone: input.emergencyPhone ?? null,
      insurance: input.insurance ?? null,
      doctor: input.doctor ?? null,
      notes: input.notes ?? null,
      updatedByUserId: request.auth.userId,
      updatedByName: request.auth.name,
      updatedAt: new Date(),
    };
    await db.transaction(async (tx) => {
      await tx
        .insert(studentHealth)
        .values({ schoolId, studentId: id, ...values })
        .onConflictDoUpdate({ target: [studentHealth.schoolId, studentHealth.studentId], set: values });
      // Sin el contenido: la bitácora la ve la dirección.
      await audit(tx, request, { action: "health.updated", entityType: "student", entityId: id });
    });
    return reply.status(204).send();
  });

  app.get(
    "/health/students/:id/visits",
    only(...HEALTH_READERS),
    async (request): Promise<NurseVisitDto[]> => {
      const schoolId = tenantOf(request);
      const { id } = parseOrThrow(idParams, request.params);
      await requireStudent(db, schoolId, id);
      const rows = await db
        .select()
        .from(nurseVisits)
        .where(and(eq(nurseVisits.schoolId, schoolId), eq(nurseVisits.studentId, id)))
        .orderBy(desc(nurseVisits.occurredAt))
        .limit(200);
      const label = await labelsOf(db, schoolId, [id]);
      return rows.map((v) => toVisitDto(v, label));
    },
  );

  app.get("/nurse-visits", only(...HEALTH_READERS), async (request): Promise<NurseVisitDto[]> => {
    const schoolId = tenantOf(request);
    const range = parseOrThrow(rangeQuery, request.query);
    const until = range.hasta ?? today();
    const from = range.desde ?? addDays(until, -6);
    const rows = await db
      .select()
      .from(nurseVisits)
      .where(
        and(
          eq(nurseVisits.schoolId, schoolId),
          gte(nurseVisits.occurredAt, dayStart(from)),
          lt(nurseVisits.occurredAt, dayStart(addDays(until, 1))),
        ),
      )
      .orderBy(desc(nurseVisits.occurredAt))
      .limit(500);
    const label = await labelsOf(
      db,
      schoolId,
      rows.map((v) => v.studentId),
    );
    return rows.map((v) => toVisitDto(v, label));
  });

  app.post("/nurse-visits", only(...VISIT_WRITERS), async (request, reply) => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(nurseVisitInputSchema, request.body);
    await requireStudent(db, schoolId, input.studentId);
    const visit = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(nurseVisits)
        .values({
          schoolId,
          studentId: input.studentId,
          reason: input.reason,
          care: input.care ?? null,
          medication: input.medication ?? null,
          temperature: input.temperature ?? null,
          outcome: input.outcome,
          byUserId: request.auth.userId,
          byName: request.auth.name,
        })
        .returning();
      if (!row) throw new Error("No se guardó la visita");
      await audit(tx, request, {
        action: "nurse_visit.created",
        entityType: "student",
        entityId: input.studentId,
        data: { visitId: row.id, outcome: row.outcome },
      });
      return row;
    });
    let familyNotified = false;
    if (input.notifyFamily) {
      const userIds = await familyUsersOf(db, schoolId, input.studentId);
      if (userIds.length > 0) {
        familyNotified = await notify(request, { kind: "enfermeria_visita", userIds });
        if (familyNotified) {
          await db.update(nurseVisits).set({ familyNotified }).where(eq(nurseVisits.id, visit.id));
        }
      }
    }
    const label = await labelsOf(db, schoolId, [visit.studentId]);
    return reply.status(201).send(toVisitDto({ ...visit, familyNotified }, label));
  });

  /** La familia (o el alumno que responde por sí mismo) ve lo esencial de la ficha y las visitas. */
  app.get(
    "/family/children/:id/health",
    only("padre", "estudiante"),
    async (request): Promise<FamilyHealthDto> => {
      const schoolId = tenantOf(request);
      const { id } = parseOrThrow(idParams, request.params);
      const mine =
        request.auth.role === "padre"
          ? (await childrenOf(db, schoolId, request.auth.userId)).includes(id)
          : (await studentOf(db, schoolId, request.auth.userId)) === id;
      if (!mine) throw notFound("No se encontró al alumno");
      const [[record], visits] = await Promise.all([
        db
          .select()
          .from(studentHealth)
          .where(and(eq(studentHealth.schoolId, schoolId), eq(studentHealth.studentId, id))),
        db
          .select()
          .from(nurseVisits)
          .where(
            and(
              eq(nurseVisits.schoolId, schoolId),
              eq(nurseVisits.studentId, id),
              gte(nurseVisits.occurredAt, dayStart(addDays(today(), -365))),
            ),
          )
          .orderBy(desc(nurseVisits.occurredAt))
          .limit(50),
      ]);
      return {
        bloodType: (record?.bloodType as FamilyHealthDto["bloodType"]) ?? null,
        allergies: record?.allergies ?? null,
        conditions: record?.conditions ?? null,
        medications: record?.medications ?? null,
        visits: visits.map((v) => ({
          id: v.id,
          occurredAt: v.occurredAt.toISOString(),
          reason: v.reason,
          care: v.care,
          medication: v.medication,
          temperature: v.temperature,
          outcome: v.outcome,
          byName: v.byName,
        })),
      };
    },
  );

  // ───────────────────────────── Psicología ─────────────────────────────

  /** Alumnos atendidos: cuántas veces y cuándo. Sin el contenido, por eso la dirección también lo ve. */
  app.get(
    "/counseling/cases",
    only("psicologia", ...DIRECTION),
    async (request): Promise<CounselingCaseDto[]> => {
      const schoolId = tenantOf(request);
      const now = today();
      const rows = await db
        .select({
          studentId: counselingNotes.studentId,
          sessions: count(),
          lastSession: max(counselingNotes.sessionDate),
          nextFollowUp: min(
            sql<string>`case when ${counselingNotes.followUpOn} >= ${now} then ${counselingNotes.followUpOn} end`,
          ),
        })
        .from(counselingNotes)
        .where(eq(counselingNotes.schoolId, schoolId))
        .groupBy(counselingNotes.studentId)
        .orderBy(desc(max(counselingNotes.sessionDate)))
        .limit(500);
      const label = await labelsOf(
        db,
        schoolId,
        rows.map((r) => r.studentId),
      );
      return rows.map((r) => ({
        studentId: r.studentId,
        studentName: label.name(r.studentId),
        sectionLabel: label.section(r.studentId),
        sessions: r.sessions,
        lastSession: r.lastSession ?? "",
        nextFollowUp: r.nextFollowUp ?? null,
      }));
    },
  );

  /** El expediente de un alumno: solo psicología. Cada lectura queda en la bitácora. */
  app.get("/counseling/students/:id", only("psicologia"), async (request): Promise<CounselingStudentDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const student = await requireStudent(db, schoolId, id);
    const [notes, referrals, labels] = await Promise.all([
      db
        .select()
        .from(counselingNotes)
        .where(and(eq(counselingNotes.schoolId, schoolId), eq(counselingNotes.studentId, id)))
        .orderBy(desc(counselingNotes.sessionDate), desc(counselingNotes.createdAt)),
      db
        .select()
        .from(counselingReferrals)
        .where(and(eq(counselingReferrals.schoolId, schoolId), eq(counselingReferrals.studentId, id)))
        .orderBy(desc(counselingReferrals.createdAt)),
      sectionsOf(db, schoolId, [id]),
    ]);
    await audit(db, request, { action: "counseling.viewed", entityType: "student", entityId: id });
    return {
      studentId: id,
      studentName: student.name,
      sectionLabel: labels.get(id) ?? null,
      notes: notes.map((n) => toNoteDto(n, request.auth.userId)),
      referrals: await toReferralDtos(db, schoolId, referrals),
    };
  });

  app.post("/counseling/notes", only("psicologia"), async (request, reply) => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(counselingNoteInputSchema, request.body);
    await requireStudent(db, schoolId, input.studentId);
    const note = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(counselingNotes)
        .values({
          schoolId,
          studentId: input.studentId,
          sessionDate: input.sessionDate,
          kind: input.kind,
          summary: input.summary,
          agreements: input.agreements ?? null,
          followUpOn: input.followUpOn ?? null,
          byUserId: request.auth.userId,
          byName: request.auth.name,
        })
        .returning();
      if (!row) throw new Error("No se guardó la nota");
      await audit(tx, request, {
        action: "counseling_note.created",
        entityType: "student",
        entityId: input.studentId,
        data: { noteId: row.id },
      });
      return row;
    });
    return reply.status(201).send(toNoteDto(note, request.auth.userId));
  });

  app.put("/counseling/notes/:id", only("psicologia"), async (request): Promise<CounselingNoteDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(counselingNoteUpdateSchema, request.body);
    return db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(counselingNotes)
        .where(and(eq(counselingNotes.schoolId, schoolId), eq(counselingNotes.id, id)))
        .for("update");
      if (!current) throw notFound("No se encontró la nota");
      if (current.byUserId !== request.auth.userId) throw forbidden("Solo quien escribió la nota la corrige");
      const [row] = await tx
        .update(counselingNotes)
        .set({
          sessionDate: input.sessionDate,
          kind: input.kind,
          summary: input.summary,
          agreements: input.agreements ?? null,
          followUpOn: input.followUpOn ?? null,
          updatedAt: new Date(),
        })
        .where(eq(counselingNotes.id, id))
        .returning();
      if (!row) throw notFound("No se encontró la nota");
      await audit(tx, request, {
        action: "counseling_note.updated",
        entityType: "student",
        entityId: row.studentId,
        data: { noteId: row.id },
      });
      return toNoteDto(row, request.auth.userId);
    });
  });

  // ───────────────────────────── Derivaciones ─────────────────────────────

  /** Psicología y la dirección ven todas; quien deriva, solo las suyas. */
  app.get(
    "/counseling/referrals",
    only("psicologia", ...REFERRERS),
    async (request): Promise<ReferralDto[]> => {
      const schoolId = tenantOf(request);
      const { estado } = parseOrThrow(referralQuery, request.query);
      const seesAll = ["psicologia", ...DIRECTION].includes(request.auth.role);
      const rows = await db
        .select()
        .from(counselingReferrals)
        .where(
          and(
            eq(counselingReferrals.schoolId, schoolId),
            estado === "abiertas"
              ? inArray(counselingReferrals.status, ["pendiente", "en_atencion"])
              : eq(counselingReferrals.status, "cerrada"),
            seesAll ? undefined : eq(counselingReferrals.byUserId, request.auth.userId),
          ),
        )
        .orderBy(
          estado === "abiertas" ? asc(counselingReferrals.createdAt) : desc(counselingReferrals.updatedAt),
        )
        .limit(300);
      return toReferralDtos(db, schoolId, rows);
    },
  );

  /** A quién puede derivar: el maestro, solo a los alumnos de sus secciones. */
  app.get(
    "/counseling/referral-students",
    only(...REFERRERS),
    async (request): Promise<HealthStudentDto[]> => {
      const schoolId = tenantOf(request);
      const { q } = parseOrThrow(searchQuery, request.query);
      if (searchWords(q).length === 0) return [];
      const sectionIds =
        request.auth.role === "docente"
          ? await teacherSectionIds(db, schoolId, request.auth.userId)
          : undefined;
      // A quien deriva no le toca ver las alertas de salud.
      return (await findStudents(db, schoolId, q, { sectionIds })).map((s) => ({ ...s, alert: false }));
    },
  );

  app.post("/counseling/referrals", only(...REFERRERS), async (request, reply) => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(referralInputSchema, request.body);
    await requireStudent(db, schoolId, input.studentId);
    if (request.auth.role === "docente") {
      const sectionIds = await teacherSectionIds(db, schoolId, request.auth.userId);
      const year = await findCurrentYear(db, schoolId);
      const [enrolled] =
        year && sectionIds.length
          ? await db
              .select({ id: enrollments.id })
              .from(enrollments)
              .where(
                and(
                  eq(enrollments.schoolId, schoolId),
                  eq(enrollments.schoolYearId, year.id),
                  eq(enrollments.studentId, input.studentId),
                  eq(enrollments.status, "activa"),
                  inArray(enrollments.sectionId, sectionIds),
                ),
              )
          : [];
      if (!enrolled) throw forbidden("Solo puedes derivar a alumnos de tus secciones");
    }
    const referral = await db.transaction(async (tx) => {
      const [open] = await tx
        .select({ id: counselingReferrals.id })
        .from(counselingReferrals)
        .where(
          and(
            eq(counselingReferrals.schoolId, schoolId),
            eq(counselingReferrals.studentId, input.studentId),
            eq(counselingReferrals.byUserId, request.auth.userId),
            inArray(counselingReferrals.status, ["pendiente", "en_atencion"]),
          ),
        );
      if (open) throw conflict("Ya derivaste a este alumno y psicología aún no cierra el caso");
      const [row] = await tx
        .insert(counselingReferrals)
        .values({
          schoolId,
          studentId: input.studentId,
          reason: input.reason,
          byUserId: request.auth.userId,
          byName: request.auth.name,
        })
        .returning();
      if (!row) throw new Error("No se guardó la derivación");
      await audit(tx, request, {
        action: "counseling_referral.created",
        entityType: "student",
        entityId: input.studentId,
        data: { referralId: row.id },
      });
      return row;
    });
    void notify(request, { kind: "derivacion_nueva", psychology: true });
    const [dto] = await toReferralDtos(db, schoolId, [referral]);
    return reply.status(201).send(dto);
  });

  app.put("/counseling/referrals/:id", only("psicologia"), async (request): Promise<ReferralDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(referralUpdateSchema, request.body);
    const row = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(counselingReferrals)
        .where(and(eq(counselingReferrals.schoolId, schoolId), eq(counselingReferrals.id, id)))
        .for("update");
      if (!current) throw notFound("No se encontró la derivación");
      const attending = input.status !== "pendiente";
      const [updated] = await tx
        .update(counselingReferrals)
        .set({
          status: input.status,
          response: input.response ?? null,
          attendedByUserId: attending ? request.auth.userId : null,
          attendedByName: attending ? request.auth.name : null,
          attendedAt: attending ? (current.attendedAt ?? new Date()) : null,
          updatedAt: new Date(),
        })
        .where(eq(counselingReferrals.id, id))
        .returning();
      if (!updated) throw notFound("No se encontró la derivación");
      await audit(tx, request, {
        action: "counseling_referral.updated",
        entityType: "student",
        entityId: updated.studentId,
        data: { referralId: id, status: input.status },
      });
      return updated;
    });
    const [dto] = await toReferralDtos(db, schoolId, [row]);
    if (!dto) throw notFound("No se encontró la derivación");
    return dto;
  });

  /** Lo que psicología tiene pendiente: derivaciones abiertas y seguimientos de los próximos días. */
  app.get("/counseling/summary", only("psicologia"), async (request) => {
    const schoolId = tenantOf(request);
    const now = today();
    const [[open], [followUps]] = await Promise.all([
      db
        .select({ n: count() })
        .from(counselingReferrals)
        .where(and(eq(counselingReferrals.schoolId, schoolId), eq(counselingReferrals.status, "pendiente"))),
      db
        .select({ n: count() })
        .from(counselingNotes)
        .where(
          and(
            eq(counselingNotes.schoolId, schoolId),
            isNotNull(counselingNotes.followUpOn),
            gte(counselingNotes.followUpOn, now),
            lt(counselingNotes.followUpOn, addDays(now, 8)),
          ),
        ),
    ]);
    return { pendingReferrals: open?.n ?? 0, followUpsThisWeek: followUps?.n ?? 0 };
  });
}
