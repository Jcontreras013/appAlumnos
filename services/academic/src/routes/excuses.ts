import {
  ApiError,
  badRequest,
  conflict,
  contentDispositionFor,
  notFound,
  parseOrThrow,
  parseRange,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  type AbsenceExcuseDto,
  EXCUSE_FILE_MAX_BYTES,
  excuseDatesProblem,
  excuseInputSchema,
  excuseReviewSchema,
  type NoticeRequest,
} from "@escolar/shared";
import { and, desc, eq, gte, inArray, lte, ne, type SQL, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import {
  type AbsenceExcuse,
  absenceExcuses,
  attendanceRecords,
  enrollments,
  grades,
  guardians,
  sections,
  studentGuardians,
  students,
  teachingAssignments,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { childrenOf } from "../lib/family";
import { bearerOf } from "../lib/identity-client";
import { findCurrentYear, sectionLabel } from "../lib/queries";
import { teacherSectionIds } from "../lib/teacher-enrollment";
import { storeUpload } from "../lib/uploads";

const idParams = z.object({ id: z.uuid() });
const listQuery = z.object({ estado: z.enum(["pendientes", "revisadas"]).default("pendientes") });

const OFFICE = ["admin", "coordinador", "secretaria"];

/** Las cuentas de familia de un alumno (para avisarles que ya se revisó). */
async function familyUsersOf(db: DbOrTx, schoolId: string, studentId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: guardians.userId })
    .from(studentGuardians)
    .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
    .where(and(eq(studentGuardians.schoolId, schoolId), eq(studentGuardians.studentId, studentId)));
  return [...new Set(rows.map((r) => r.userId).filter((id): id is string => Boolean(id)))];
}

/** Arma lo que se muestra: nombre del alumno, su sección y los días con falta en ese rango. */
async function toDtos(db: DbOrTx, schoolId: string, rows: AbsenceExcuse[]): Promise<AbsenceExcuseDto[]> {
  if (rows.length === 0) return [];
  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const sectionIds = [...new Set(rows.map((r) => r.sectionId).filter((id): id is string => Boolean(id)))];
  const [people, labels, days] = await Promise.all([
    db
      .select({ id: students.id, firstNames: students.firstNames, lastNames: students.lastNames })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), inArray(students.id, studentIds))),
    sectionIds.length
      ? db
          .select({ id: sections.id, name: sections.name, gradeName: grades.name })
          .from(sections)
          .innerJoin(grades, eq(grades.id, sections.gradeId))
          .where(inArray(sections.id, sectionIds))
      : [],
    db
      .select({ studentId: attendanceRecords.studentId, date: attendanceRecords.date })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.schoolId, schoolId),
          inArray(attendanceRecords.studentId, studentIds),
          inArray(attendanceRecords.status, ["ausente", "justificada"]),
          gte(attendanceRecords.date, rows.map((r) => r.fromDate).sort()[0] ?? ""),
          lte(
            attendanceRecords.date,
            rows
              .map((r) => r.toDate)
              .sort()
              .at(-1) ?? "",
          ),
        ),
      ),
  ]);
  const nameOf = new Map(people.map((p) => [p.id, `${p.firstNames} ${p.lastNames}`]));
  const labelOf = new Map(labels.map((l) => [l.id, sectionLabel(l.gradeName, l.name)]));
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    studentName: nameOf.get(r.studentId) ?? "Alumno",
    sectionLabel: r.sectionId ? (labelOf.get(r.sectionId) ?? null) : null,
    fromDate: r.fromDate,
    toDate: r.toDate,
    reason: r.reason,
    status: r.status,
    submittedByName: r.submittedByName,
    createdAt: r.createdAt.toISOString(),
    reviewedByName: r.reviewedByName,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    reviewNote: r.reviewNote,
    file:
      r.fileKey && r.fileName && r.fileContentType
        ? { name: r.fileName, contentType: r.fileContentType, size: r.fileSize ?? 0 }
        : null,
    absentDays: [
      ...new Set(
        days
          .filter((d) => d.studentId === r.studentId && d.date >= r.fromDate && d.date <= r.toDate)
          .map((d) => d.date),
      ),
    ].sort(),
  }));
}

/**
 * Justificación de ausencias desde la familia. La familia manda el motivo (y la foto de la constancia);
 * le avisa a los maestros de la sección. El maestro de esa sección o la oficina la acepta o no, y al
 * aceptarla las faltas de esos días pasan a «justificada».
 */
export async function excuseRoutes(app: FastifyInstance, { db, identity, today, files }: AcademicDeps) {
  const family = { preHandler: [app.authenticate, requireRole("padre")] };
  const staff = {
    preHandler: [app.authenticate, requireRole("admin", "coordinador", "secretaria", "docente")],
  };
  const notify = (request: FastifyRequest, notice: NoticeRequest) =>
    void identity.notify(bearerOf(request), notice).catch(() => undefined);

  /** Al maestro, solo las de las secciones donde da clase. */
  async function staffScope(request: FastifyRequest): Promise<SQL | undefined> {
    if (OFFICE.includes(request.auth.role)) return undefined;
    const mine = await teacherSectionIds(db, tenantOf(request), request.auth.userId);
    return mine.length ? inArray(absenceExcuses.sectionId, mine) : sql`false`;
  }

  async function loadForStaff(request: FastifyRequest, id: string): Promise<AbsenceExcuse> {
    const [row] = await db
      .select()
      .from(absenceExcuses)
      .where(
        and(
          eq(absenceExcuses.schoolId, tenantOf(request)),
          eq(absenceExcuses.id, id),
          await staffScope(request),
        ),
      );
    if (!row) throw notFound("Justificación no encontrada");
    return row;
  }

  async function loadForFamily(request: FastifyRequest, id: string): Promise<AbsenceExcuse> {
    const schoolId = tenantOf(request);
    const [row] = await db
      .select()
      .from(absenceExcuses)
      .where(and(eq(absenceExcuses.schoolId, schoolId), eq(absenceExcuses.id, id)));
    const mine = row ? await childrenOf(db, schoolId, request.auth.userId) : [];
    if (!row || !mine.includes(row.studentId)) throw notFound("Justificación no encontrada");
    return row;
  }

  // ── Familia ──
  app.get("/family/children/:id/excuses", family, async (request): Promise<AbsenceExcuseDto[]> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    if (!(await childrenOf(db, schoolId, request.auth.userId)).includes(id))
      throw notFound("Alumno no encontrado");
    const rows = await db
      .select()
      .from(absenceExcuses)
      .where(and(eq(absenceExcuses.schoolId, schoolId), eq(absenceExcuses.studentId, id)))
      .orderBy(desc(absenceExcuses.createdAt))
      .limit(30);
    return toDtos(db, schoolId, rows);
  });

  app.post("/family/children/:id/excuses", family, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id: studentId } = parseOrThrow(idParams, request.params);
    if (!(await childrenOf(db, schoolId, request.auth.userId)).includes(studentId))
      throw notFound("Alumno no encontrado");
    const input = parseOrThrow(excuseInputSchema, request.body);
    const problem = excuseDatesProblem(input, today());
    if (problem) throw badRequest(problem);
    const [overlap] = await db
      .select({ id: absenceExcuses.id })
      .from(absenceExcuses)
      .where(
        and(
          eq(absenceExcuses.schoolId, schoolId),
          eq(absenceExcuses.studentId, studentId),
          ne(absenceExcuses.status, "rechazada"),
          lte(absenceExcuses.fromDate, input.toDate),
          gte(absenceExcuses.toDate, input.fromDate),
        ),
      );
    if (overlap) throw conflict("Ya enviaste una justificación para esos días");
    const year = await findCurrentYear(db, schoolId);
    const [enrollment] = year
      ? await db
          .select({ sectionId: enrollments.sectionId })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.studentId, studentId),
              eq(enrollments.schoolYearId, year.id),
              eq(enrollments.status, "activa"),
            ),
          )
      : [];
    const [row] = await db
      .insert(absenceExcuses)
      .values({
        schoolId,
        studentId,
        sectionId: enrollment?.sectionId ?? null,
        fromDate: input.fromDate,
        toDate: input.toDate,
        reason: input.reason,
        submittedByUserId: request.auth.userId,
        submittedByName: request.auth.name,
      })
      .returning();
    if (!row) throw new Error("No se guardó la justificación");
    // A los maestros de la sección; si no tiene, a la dirección.
    const teachers = enrollment
      ? await db
          .selectDistinct({ userId: teachingAssignments.teacherUserId })
          .from(teachingAssignments)
          .where(
            and(
              eq(teachingAssignments.schoolId, schoolId),
              eq(teachingAssignments.sectionId, enrollment.sectionId),
            ),
          )
      : [];
    notify(request, {
      kind: "justificacion_nueva",
      userIds: teachers.map((t) => t.userId),
      direction: teachers.length === 0,
    });
    const [dto] = await toDtos(db, schoolId, [row]);
    return reply.status(201).send(dto);
  });

  /** La familia la retira mientras nadie la ha revisado. */
  app.delete("/family/excuses/:id", family, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const row = await loadForFamily(request, id);
    if (row.status !== "pendiente") throw conflict("Ya la revisaron: no se puede retirar");
    await db.delete(absenceExcuses).where(eq(absenceExcuses.id, id));
    if (row.fileKey) await files.delete(row.fileKey).catch(() => {});
    return reply.status(204).send();
  });

  /** Foto o PDF de la constancia (uno por justificación), sin pasarlo por memoria. */
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", (_request, payload, done) => done(null, payload));
    scope.post("/family/excuses/:id/file", family, async (request, reply) => {
      const rejectBody = (err: unknown) => {
        request.raw.resume();
        throw err;
      };
      const { id } = parseOrThrow(idParams, request.params);
      const row = await loadForFamily(request, id).catch(rejectBody);
      if (row.status !== "pendiente") return rejectBody(conflict("Ya la revisaron"));
      const stored = await storeUpload(request, files, {
        folder: `justificaciones/${row.schoolId}`,
        max: EXCUSE_FILE_MAX_BYTES,
      });
      if (!(stored.contentType.startsWith("image/") || stored.contentType === "application/pdf")) {
        await files.delete(stored.key).catch(() => {});
        throw new ApiError(415, "unsupported_media", "Sube una foto o un PDF de la constancia.");
      }
      try {
        await db
          .update(absenceExcuses)
          .set({
            fileName: stored.fileName,
            fileContentType: stored.contentType,
            fileSize: stored.size,
            fileKey: stored.key,
          })
          .where(eq(absenceExcuses.id, id));
      } catch (err) {
        await files.delete(stored.key).catch(() => {});
        throw err;
      }
      if (row.fileKey) await files.delete(row.fileKey).catch(() => {});
      return reply.status(201).send({ name: stored.fileName });
    });
  });

  /** La constancia: la ven quien revisa y la familia del alumno. */
  app.get(
    "/excuses/:id/file",
    { preHandler: [app.authenticate, requireRole("admin", "coordinador", "secretaria", "docente", "padre")] },
    async (request, reply) => {
      const { id } = parseOrThrow(idParams, request.params);
      const row =
        request.auth.role === "padre" ? await loadForFamily(request, id) : await loadForStaff(request, id);
      if (!row.fileKey || !row.fileContentType || !row.fileName) throw notFound("No tiene constancia");
      const size = row.fileSize ?? 0;
      const range = parseRange(request.headers.range, size);
      if (range === "invalid") return reply.status(416).header("content-range", `bytes */${size}`).send();
      const stream = await files.get(row.fileKey, range ?? undefined);
      reply
        .header("content-type", row.fileContentType)
        .header("content-disposition", contentDispositionFor(true, row.fileName))
        .header("accept-ranges", "bytes")
        .header("cache-control", "private, max-age=3600")
        .header("x-content-type-options", "nosniff")
        .header("content-security-policy", "default-src 'none'; sandbox");
      if (range) {
        reply
          .status(206)
          .header("content-range", `bytes ${range.start}-${range.end}/${size}`)
          .header("content-length", String(range.end - range.start + 1));
      } else {
        reply.header("content-length", String(size));
      }
      return reply.send(stream);
    },
  );

  // ── Maestros y oficina ──
  app.get("/excuses", staff, async (request): Promise<AbsenceExcuseDto[]> => {
    const schoolId = tenantOf(request);
    const { estado } = parseOrThrow(listQuery, request.query);
    const rows = await db
      .select()
      .from(absenceExcuses)
      .where(
        and(
          eq(absenceExcuses.schoolId, schoolId),
          estado === "pendientes"
            ? eq(absenceExcuses.status, "pendiente")
            : ne(absenceExcuses.status, "pendiente"),
          await staffScope(request),
        ),
      )
      .orderBy(estado === "pendientes" ? absenceExcuses.createdAt : desc(absenceExcuses.reviewedAt))
      .limit(estado === "pendientes" ? 200 : 50);
    return toDtos(db, schoolId, rows);
  });

  app.get("/excuses/pending", staff, async (request): Promise<{ count: number }> => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(absenceExcuses)
      .where(
        and(
          eq(absenceExcuses.schoolId, tenantOf(request)),
          eq(absenceExcuses.status, "pendiente"),
          await staffScope(request),
        ),
      );
    return { count: row?.count ?? 0 };
  });

  app.post("/excuses/:id/review", staff, async (request): Promise<AbsenceExcuseDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(excuseReviewSchema, request.body);
    const row = await loadForStaff(request, id);
    if (row.status !== "pendiente") throw conflict("Esta justificación ya se revisó");
    const updated = await db.transaction(async (tx) => {
      const [saved] = await tx
        .update(absenceExcuses)
        .set({
          status: input.accept ? "aceptada" : "rechazada",
          reviewedByUserId: request.auth.userId,
          reviewedByName: request.auth.name,
          reviewedAt: new Date(),
          reviewNote: input.note || null,
        })
        .where(and(eq(absenceExcuses.id, id), eq(absenceExcuses.status, "pendiente")))
        .returning();
      if (!saved) throw conflict("Esta justificación ya se revisó");
      let justified = 0;
      if (input.accept) {
        const changed = await tx
          .update(attendanceRecords)
          .set({ status: "justificada", recordedByUserId: request.auth.userId, updatedAt: new Date() })
          .where(
            and(
              eq(attendanceRecords.schoolId, schoolId),
              eq(attendanceRecords.studentId, row.studentId),
              eq(attendanceRecords.status, "ausente"),
              gte(attendanceRecords.date, row.fromDate),
              lte(attendanceRecords.date, row.toDate),
            ),
          )
          .returning({ date: attendanceRecords.date });
        justified = changed.length;
      }
      await audit(tx, request, {
        action: input.accept ? "excuse.accepted" : "excuse.rejected",
        entityType: "student",
        entityId: row.studentId,
        data: { excuseId: id, fromDate: row.fromDate, toDate: row.toDate, justified },
      });
      return saved;
    });
    notify(request, {
      kind: "justificacion_revisada",
      userIds: await familyUsersOf(db, schoolId, row.studentId),
    });
    const [dto] = await toDtos(db, schoolId, [updated]);
    if (!dto) throw new Error("No se encontró la justificación");
    return dto;
  });
}

/**
 * Al pasar lista: quien tiene una justificación aceptada para ese día queda como «justificada» aunque
 * el maestro lo marque ausente (la familia avisó antes).
 */
export async function excusedOn(
  db: DbOrTx,
  schoolId: string,
  date: string,
  studentIds: string[],
): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set();
  const rows = await db
    .select({ studentId: absenceExcuses.studentId })
    .from(absenceExcuses)
    .where(
      and(
        eq(absenceExcuses.schoolId, schoolId),
        eq(absenceExcuses.status, "aceptada"),
        lte(absenceExcuses.fromDate, date),
        gte(absenceExcuses.toDate, date),
        inArray(absenceExcuses.studentId, studentIds),
      ),
    );
  return new Set(rows.map((r) => r.studentId));
}
