import { requireRole, tenantOf } from "@escolar/service-kit";
import type { TeacherTodayDto } from "@escolar/shared";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  attendanceRecords,
  classQuizzes,
  classTasks,
  quizAttempts,
  scheduleBlocks,
  scheduleSlots,
  sections,
  taskSubmissions,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { dayOffFor } from "../lib/calendar";
import { teacherClasses, teacherGradeClose } from "../lib/evaluation";

/** 1 = lunes … 7 = domingo. */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/**
 * El inicio del maestro: qué clases tiene hoy (según el horario y los días de su jornada), en qué
 * secciones falta pasar asistencia, qué tareas y exámenes esperan su nota y cómo van sus notas para el
 * cierre del parcial.
 */
export async function teacherTodayRoutes(app: FastifyInstance, { db, today }: AcademicDeps) {
  const staff = {
    preHandler: [app.authenticate, requireRole("docente", "coordinador", "admin")],
  };

  app.get("/teacher/today", staff, async (request): Promise<TeacherTodayDto> => {
    const schoolId = tenantOf(request);
    const date = today();
    const weekday = weekdayOf(date);
    const mine = await teacherClasses(db, schoolId, request.auth.userId, date);
    const ids = mine.map((c) => c.assignment.id);
    const [dayOff, slots, taken, grading, reviewing, close] = await Promise.all([
      dayOffFor(db, schoolId, date),
      ids.length
        ? db
            .select({
              assignmentId: scheduleSlots.assignmentId,
              weekday: scheduleSlots.weekday,
              startsAt: scheduleBlocks.startsAt,
              endsAt: scheduleBlocks.endsAt,
            })
            .from(scheduleSlots)
            .innerJoin(sections, eq(sections.id, scheduleSlots.sectionId))
            .leftJoin(
              scheduleBlocks,
              and(
                eq(scheduleBlocks.schoolId, scheduleSlots.schoolId),
                eq(scheduleBlocks.number, scheduleSlots.block),
                sql`${scheduleBlocks.shiftId} is not distinct from ${sections.shiftId}`,
              ),
            )
            .where(and(eq(scheduleSlots.schoolId, schoolId), inArray(scheduleSlots.assignmentId, ids)))
        : [],
      ids.length
        ? db
            .selectDistinct({ sectionId: attendanceRecords.sectionId })
            .from(attendanceRecords)
            .where(
              and(
                eq(attendanceRecords.schoolId, schoolId),
                eq(attendanceRecords.date, date),
                inArray(
                  attendanceRecords.sectionId,
                  mine.map((c) => c.assignment.sectionId),
                ),
              ),
            )
        : [],
      ids.length
        ? db
            .select({
              taskId: classTasks.id,
              assignmentId: classTasks.assignmentId,
              title: classTasks.title,
              pending: sql<number>`count(*)::int`,
            })
            .from(taskSubmissions)
            .innerJoin(classTasks, eq(classTasks.id, taskSubmissions.taskId))
            .where(
              and(
                inArray(classTasks.assignmentId, ids),
                isNotNull(classTasks.activityId),
                isNotNull(taskSubmissions.submittedAt),
                isNull(taskSubmissions.gradedAt),
              ),
            )
            .groupBy(classTasks.id, classTasks.assignmentId, classTasks.title)
        : [],
      // Exámenes entregados con respuestas abiertas que el maestro todavía no revisa.
      ids.length
        ? db
            .select({
              quizId: classQuizzes.id,
              assignmentId: classQuizzes.assignmentId,
              title: classQuizzes.title,
              pending: sql<number>`count(*)::int`,
            })
            .from(quizAttempts)
            .innerJoin(classQuizzes, eq(classQuizzes.id, quizAttempts.quizId))
            .where(
              and(
                inArray(classQuizzes.assignmentId, ids),
                isNotNull(quizAttempts.submittedAt),
                isNull(quizAttempts.gradedAt),
              ),
            )
            .groupBy(classQuizzes.id, classQuizzes.assignmentId, classQuizzes.title)
        : [],
      // El cierre, solo de las clases que da como titular: las que cubre de paso las cierra el titular.
      teacherGradeClose(
        db,
        schoolId,
        mine.filter((c) => !c.substituting).map((c) => c.assignment),
        date,
      ),
    ]);
    const takenSet = new Set(taken.map((t) => t.sectionId));
    const classes: TeacherTodayDto["classes"] = [];
    for (const c of mine) {
      const a = c.assignment;
      if (!a.classDays.includes(weekday)) continue;
      const own = slots.filter((s) => s.assignmentId === a.id);
      const todays = own.filter((s) => s.weekday === weekday);
      // Con horario armado, solo las horas de hoy; sin horario, la clase sale sin hora.
      if (own.length && !todays.length) continue;
      const times = todays
        .map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt }))
        .sort((x, y) => (x.startsAt ?? "").localeCompare(y.startsAt ?? ""));
      for (const t of times.length ? [times[0]] : [{ startsAt: null, endsAt: null }]) {
        classes.push({
          assignmentId: a.id,
          subjectName: a.subjectName,
          sectionId: a.sectionId,
          sectionLabel: a.sectionLabel,
          startsAt: t?.startsAt ?? null,
          endsAt: times.at(-1)?.endsAt ?? t?.endsAt ?? null,
          substituting: c.substituting,
          attendanceTaken: takenSet.has(a.sectionId),
        });
      }
    }
    classes.sort((x, y) => (x.startsAt ?? "99").localeCompare(y.startsAt ?? "99"));
    const labelOf = new Map(
      mine.map((c) => [c.assignment.id, `${c.assignment.subjectName} · ${c.assignment.sectionLabel}`]),
    );
    const toGrade: TeacherTodayDto["toGrade"] = [
      ...grading.map((g) => ({ kind: "tarea" as const, id: g.taskId, ...g })),
      ...reviewing.map((q) => ({ kind: "examen" as const, id: q.quizId, ...q })),
    ]
      .map(({ kind, id, assignmentId, title, pending }) => ({
        kind,
        id,
        assignmentId,
        title,
        pending,
        label: labelOf.get(assignmentId) ?? "",
      }))
      .sort((x, y) => y.pending - x.pending);
    return {
      date,
      dayOff,
      classes,
      toGrade: toGrade.slice(0, 8),
      toGradeTotal: toGrade.reduce((sum, t) => sum + t.pending, 0),
      close,
    };
  });
}
