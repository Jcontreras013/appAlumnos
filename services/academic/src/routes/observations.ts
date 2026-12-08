import {
  ApiError,
  badRequest,
  forbidden,
  notFound,
  parseOrThrow,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  CONDUCT_CATEGORY_LABELS,
  CONDUCT_SEVERITY_LABELS,
  currentPeriod,
  type FamilyChildDto,
  type GradingPeriodDto,
  REPORT_AI_DRAFTS_PER_DAY,
  type ReportObservationDraftsDto,
  type ReportObservationsDto,
  reportObservationsDraftSchema,
  reportObservationsQuerySchema,
  reportObservationsSaveSchema,
} from "@escolar/shared";
import { and, count, eq, gte, inArray } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { auditEvents, reportObservations, students, teachingAssignments } from "../db/schema";
import type { AcademicDeps } from "../deps";
import { causeChain, PlanDraftError } from "../lib/ai-assistant-errors";
import { audit } from "../lib/audit";
import { listPeriods, rosterOf } from "../lib/evaluation";
import { familyChild } from "../lib/family";
import { getSection } from "../lib/queries";
import type { ReportStudentFacts } from "../lib/report-assistant";

const idParams = z.object({ id: z.uuid() });

const MESSAGES = {
  refused:
    "El asistente no pudo redactar estas observaciones. Escríbelas tú o intenta con otras indicaciones.",
  incomplete: "Los borradores salieron incompletos. Intenta de nuevo.",
} as const;

/** Quién escribe: dirección, coordinación y los maestros que dan clase en la sección. */
const WRITERS = ["admin", "coordinador", "docente"] as const;

/**
 * Observaciones de la boleta por sección y parcial: la lista para revisar, los borradores con IA
 * (no se guardan) y el guardado de lo que el maestro revisó.
 */
export async function observationRoutes(app: FastifyInstance, { db, today, reportAssistant }: AcademicDeps) {
  const readers = { preHandler: [app.authenticate, requireRole(...WRITERS, "secretaria")] };
  const writers = { preHandler: [app.authenticate, requireRole(...WRITERS)] };

  /** La sección, sus parciales y si quien pide puede escribir (el maestro, solo si da clase ahí). */
  async function sectionContext(request: FastifyRequest, sectionId: string) {
    const schoolId = tenantOf(request);
    const section = await getSection(db, schoolId, sectionId);
    let canEdit = request.auth.role === "admin" || request.auth.role === "coordinador";
    if (request.auth.role === "docente") {
      const [teaches] = await db
        .select({ id: teachingAssignments.id })
        .from(teachingAssignments)
        .where(
          and(
            eq(teachingAssignments.schoolId, schoolId),
            eq(teachingAssignments.sectionId, sectionId),
            eq(teachingAssignments.teacherUserId, request.auth.userId),
          ),
        )
        .limit(1);
      // Lo de una sección ajena se responde igual que si no existiera.
      if (!teaches) throw notFound("Sección no encontrada");
      canEdit = true;
    }
    const periods = await listPeriods(db, schoolId, section.schoolYearId);
    return { schoolId, section, periods, canEdit };
  }

  function periodOrThrow(periods: GradingPeriodDto[], periodId: string) {
    const period = periods.find((p) => p.id === periodId);
    if (!period) throw badRequest("Ese parcial no es del año de la sección");
    return period;
  }

  async function usedToday(userId: string): Promise<number> {
    const [row] = await db
      .select({ n: count() })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.actorUserId, userId),
          eq(auditEvents.action, "report.ai_observations"),
          gte(auditEvents.createdAt, new Date(`${today()}T06:00:00Z`)),
        ),
      );
    return row?.n ?? 0;
  }

  async function saved(schoolId: string, periodId: string, studentIds: string[]) {
    if (studentIds.length === 0) return [];
    return db
      .select()
      .from(reportObservations)
      .where(
        and(
          eq(reportObservations.schoolId, schoolId),
          eq(reportObservations.periodId, periodId),
          inArray(reportObservations.studentId, studentIds),
        ),
      );
  }

  app.get("/sections/:id/observations", readers, async (request): Promise<ReportObservationsDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const query = parseOrThrow(reportObservationsQuerySchema, request.query);
    const { schoolId, section, periods, canEdit } = await sectionContext(request, id);
    const period = query.periodId ? periodOrThrow(periods, query.periodId) : currentPeriod(periods, today());
    if (!period) throw badRequest("El año lectivo todavía no tiene parciales");
    const roster = await rosterOf(db, schoolId, [id]);
    const rows = await saved(
      schoolId,
      period.id,
      roster.map((s) => s.studentId),
    );
    return {
      section: { id: section.id, label: section.label },
      periods,
      periodId: period.id,
      canEdit,
      assistant: {
        enabled: reportAssistant !== null && canEdit,
        draftsLeftToday: Math.max(0, REPORT_AI_DRAFTS_PER_DAY - (await usedToday(request.auth.userId))),
      },
      students: roster.map((s) => {
        const row = rows.find((r) => r.studentId === s.studentId);
        return {
          studentId: s.studentId,
          name: `${s.lastNames}, ${s.firstNames}`,
          text: row?.text ?? null,
          authorName: row?.authorName ?? null,
          updatedAt: row?.updatedAt.toISOString() ?? null,
        };
      }),
    };
  });

  /**
   * Borradores con IA para los alumnos pedidos (o los que aún no tienen observación). No guarda nada:
   * llenan el formulario y el maestro revisa antes de guardar.
   */
  app.post(
    "/sections/:id/observations/draft",
    writers,
    async (request): Promise<ReportObservationDraftsDto> => {
      const { id } = parseOrThrow(idParams, request.params);
      const input = parseOrThrow(reportObservationsDraftSchema, request.body);
      const { schoolId, section, periods, canEdit } = await sectionContext(request, id);
      if (!canEdit) throw forbidden();
      if (!reportAssistant)
        throw new ApiError(
          503,
          "assistant_disabled",
          "El asistente con IA no está activado en esta instalación.",
        );
      const period = periodOrThrow(periods, input.periodId);
      const used = await usedToday(request.auth.userId);
      if (used >= REPORT_AI_DRAFTS_PER_DAY)
        throw new ApiError(
          429,
          "assistant_daily_limit",
          `Ya usaste los ${REPORT_AI_DRAFTS_PER_DAY} pedidos de borradores de hoy. Mañana puedes pedir más.`,
        );

      const roster = await rosterOf(db, schoolId, [id]);
      let targets = roster.map((s) => s.studentId);
      if (input.studentIds) {
        const wanted = new Set(input.studentIds);
        targets = targets.filter((studentId) => wanted.has(studentId));
      } else {
        const done = new Set((await saved(schoolId, period.id, targets)).map((r) => r.studentId));
        targets = targets.filter((studentId) => !done.has(studentId));
      }
      if (targets.length === 0)
        throw badRequest("Todos tienen observación en este parcial. Elige a quién redactarle de nuevo.");

      const previous = [...periods].reverse().find((p) => p.number < period.number) ?? null;
      const children: FamilyChildDto[] = [];
      for (const studentId of targets) children.push(await familyChild(db, schoolId, studentId, today()));
      // Cada alumno va con una clave; el nombre se queda aquí.
      const keyOf = new Map(targets.map((studentId, i) => [`a${i + 1}`, studentId]));
      const facts = children.map((child, i) => factsOf(child, `a${i + 1}`, period.id, previous?.id ?? null));
      const sexes = await sexOf(schoolId, targets);

      let drafts: Array<{ id: string; text: string }>;
      try {
        drafts = await reportAssistant.observations({
          sectionLabel: section.label,
          periodName: period.name,
          passingGrade: (children[0] as FamilyChildDto).passingGrade,
          notes: input.notes,
          students: facts.map((f, i) => ({ ...f, sex: sexes.get(targets[i] as string) ?? null })),
        });
      } catch (err) {
        if (err instanceof PlanDraftError) {
          request.log.warn(
            { reason: err.reason, detail: causeChain(err.cause) },
            "El asistente de observaciones falló",
          );
          const status = err.reason === "refused" ? 422 : err.reason === "incomplete" ? 502 : 503;
          const message = err.reason === "unavailable" ? err.message : MESSAGES[err.reason];
          throw new ApiError(status, `assistant_${err.reason}`, message);
        }
        throw err;
      }
      await audit(db, request, {
        action: "report.ai_observations",
        entityType: "section",
        entityId: id,
        data: { periodId: period.id, students: targets.length, drafted: drafts.length },
      });
      return {
        drafts: drafts.flatMap((d) => {
          const studentId = keyOf.get(d.id);
          const child = children[targets.indexOf(studentId ?? "")];
          return studentId && child ? [{ studentId, text: d.text, facts: factsLine(child, period.id) }] : [];
        }),
        draftsLeftToday: Math.max(0, REPORT_AI_DRAFTS_PER_DAY - used - 1),
      };
    },
  );

  /** Guarda lo que el maestro revisó (texto vacío = quitar la observación de la boleta). */
  app.put("/sections/:id/observations", writers, async (request) => {
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(reportObservationsSaveSchema, request.body);
    const { schoolId, periods, canEdit } = await sectionContext(request, id);
    if (!canEdit) throw forbidden();
    const period = periodOrThrow(periods, input.periodId);
    const roster = new Set((await rosterOf(db, schoolId, [id])).map((s) => s.studentId));
    if (input.items.some((item) => !roster.has(item.studentId)))
      throw badRequest("Hay alumnos que no están matriculados en esta sección");

    const keep = input.items.filter((item) => item.text.length > 0);
    const remove = input.items.filter((item) => item.text.length === 0).map((item) => item.studentId);
    const now = new Date();
    await db.transaction(async (tx) => {
      for (const item of keep) {
        await tx
          .insert(reportObservations)
          .values({
            schoolId,
            studentId: item.studentId,
            periodId: period.id,
            text: item.text,
            authorUserId: request.auth.userId,
            authorName: request.auth.name,
          })
          .onConflictDoUpdate({
            target: [reportObservations.studentId, reportObservations.periodId],
            set: {
              text: item.text,
              authorUserId: request.auth.userId,
              authorName: request.auth.name,
              updatedAt: now,
            },
          });
      }
      if (remove.length)
        await tx
          .delete(reportObservations)
          .where(
            and(
              eq(reportObservations.schoolId, schoolId),
              eq(reportObservations.periodId, period.id),
              inArray(reportObservations.studentId, remove),
            ),
          );
      await audit(tx, request, {
        action: "report.observations_saved",
        entityType: "section",
        entityId: id,
        data: { periodId: period.id, saved: keep.length, removed: remove.length },
      });
    });
    return { saved: keep.length, removed: remove.length };
  });

  async function sexOf(schoolId: string, studentIds: string[]) {
    const rows = await db
      .select({ id: students.id, sex: students.sex })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), inArray(students.id, studentIds)));
    return new Map(rows.map((r) => [r.id, r.sex]));
  }
}

/** Nota del parcial (o su proyección, si aún no termina). */
function gradeIn(subject: FamilyChildDto["subjects"][number], periodId: string) {
  const g = subject.grades[periodId];
  if (g?.grade !== null && g?.grade !== undefined) return { grade: g.grade, projected: false };
  if (g?.projected !== null && g?.projected !== undefined) return { grade: g.projected, projected: true };
  return { grade: null, projected: false };
}

/** Lo que va al asistente de un alumno: notas, asistencia y conducta, sin nombre ni descripciones. */
export function factsOf(
  child: FamilyChildDto,
  key: string,
  periodId: string,
  previousId: string | null,
): Omit<ReportStudentFacts, "sex"> {
  return {
    id: key,
    subjects: child.subjects.map((s) => {
      const now = gradeIn(s, periodId);
      const before = previousId ? s.grades[previousId]?.grade : null;
      return { name: s.subjectName, grade: now.grade, projected: now.projected, previous: before ?? null };
    }),
    generalAverage: child.generalAverage,
    attendanceRate: child.attendance.yearRate,
    absences30d: child.attendance.absences30d,
    tardies30d: child.attendance.tardies30d,
    conduct: child.conduct.map((c) => ({
      severity: CONDUCT_SEVERITY_LABELS[c.severity],
      category: CONDUCT_CATEGORY_LABELS[c.category],
    })),
  };
}

/** Los datos en una línea, para que el maestro los vea junto al borrador. */
export function factsLine(child: FamilyChildDto, periodId: string): string {
  const failing = child.subjects
    .filter((s) => {
      const { grade } = gradeIn(s, periodId);
      return grade !== null && grade < child.passingGrade;
    })
    .map((s) => s.subjectName);
  const parts = [
    child.generalAverage === null ? null : `Promedio ${child.generalAverage}`,
    failing.length ? `Bajo la nota mínima: ${failing.join(", ")}` : "Sin materias bajo la nota mínima",
    child.attendance.yearRate === null ? null : `Asistencia ${Math.round(child.attendance.yearRate * 100)} %`,
    child.conduct.length === 0
      ? null
      : `${child.conduct.length} ${child.conduct.length === 1 ? "medida" : "medidas"} de conducta`,
  ];
  return parts.filter(Boolean).join(" · ");
}
