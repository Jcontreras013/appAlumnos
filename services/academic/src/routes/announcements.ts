import {
  badRequest,
  conflict,
  contentDispositionFor,
  forbidden,
  notFound,
  parseOrThrow,
  parseRange,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  ANNOUNCEMENT_FILES_MAX,
  type AnnouncementAcksDto,
  type AnnouncementDto,
  type AnnouncementFileDto,
  addDays,
  announcementAnswerSchema,
  announcementInputSchema,
  CLASS_FILE_MAX_BYTES,
  isIsoDate,
  MAX_NOTICE_TARGETS,
} from "@escolar/shared";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import {
  type Announcement,
  announcementAcks,
  announcementFiles,
  announcements,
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
import { storeUpload } from "../lib/uploads";

const idParams = z.object({ id: z.uuid() });
/** Si no se dice hasta cuándo, el aviso se muestra 30 días. */
const DEFAULT_DAYS = 30;

/**
 * Las cuentas de familia que deben ver un aviso: los encargados con acceso al portal de los alumnos
 * matriculados este año (en la sección del aviso, o en todo el centro). Una cuenta con varios hijos
 * aparece una vez, con todos sus hijos.
 */
async function familiesOf(
  db: DbOrTx,
  schoolId: string,
  sectionId: string | null,
  studentId: string | null = null,
) {
  const year = await findCurrentYear(db, schoolId);
  if (!year) return new Map<string, { name: string; students: string[] }>();
  const rows = await db
    .select({
      userId: guardians.userId,
      name: guardians.fullName,
      first: students.firstNames,
      last: students.lastNames,
    })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .innerJoin(studentGuardians, eq(studentGuardians.studentId, enrollments.studentId))
    .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
    .where(
      and(
        eq(enrollments.schoolId, schoolId),
        eq(enrollments.schoolYearId, year.id),
        eq(enrollments.status, "activa"),
        sectionId ? eq(enrollments.sectionId, sectionId) : undefined,
        studentId ? eq(enrollments.studentId, studentId) : undefined,
        isNotNull(guardians.userId),
      ),
    );
  const families = new Map<string, { name: string; students: string[] }>();
  for (const r of rows) {
    if (!r.userId) continue;
    const family = families.get(r.userId) ?? { name: r.name, students: [] };
    const student = `${r.first} ${r.last}`;
    if (!family.students.includes(student)) family.students.push(student);
    families.set(r.userId, family);
  }
  return families;
}

/**
 * Avisos del centro: reuniones, suspensión de clases, entrega de boletas… La dirección, coordinación
 * y secretaría los publican para el personal o las familias; el maestro, para las familias de una de
 * sus secciones o de uno de sus alumnos (un aviso personal o una cita). Un aviso puede pedir que cada
 * familia responda: «Enterado», autorizo / no autorizo, o asistiré / no podré.
 */
export async function announcementRoutes(app: FastifyInstance, { db, today, identity, files }: AcademicDeps) {
  const office = ["admin", "coordinador", "secretaria"] as const;
  const staff = {
    preHandler: [app.authenticate, requireRole(...office, "docente")],
  };
  const family = { preHandler: [app.authenticate, requireRole("padre")] };
  const isOffice = (request: FastifyRequest) => (office as readonly string[]).includes(request.auth.role);

  /** Secciones donde da clases el maestro. */
  async function teacherSections(schoolId: string, userId: string) {
    const rows = await db
      .selectDistinct({ sectionId: teachingAssignments.sectionId })
      .from(teachingAssignments)
      .where(and(eq(teachingAssignments.schoolId, schoolId), eq(teachingAssignments.teacherUserId, userId)));
    return rows.map((r) => r.sectionId);
  }

  async function list(
    schoolId: string,
    where: ReturnType<typeof and>,
    request: FastifyRequest,
    viewer: "personal" | "familia",
  ) {
    const rows = await db
      .select({
        a: announcements,
        sectionName: sections.name,
        gradeName: grades.name,
        studentFirst: students.firstNames,
        studentLast: students.lastNames,
      })
      .from(announcements)
      .leftJoin(sections, eq(sections.id, announcements.sectionId))
      .leftJoin(grades, eq(grades.id, sections.gradeId))
      .leftJoin(students, eq(students.id, announcements.studentId))
      .where(and(eq(announcements.schoolId, schoolId), where))
      .orderBy(desc(announcements.createdAt))
      .limit(100);
    const withAck = rows.filter((r) => r.a.requiresAck).map((r) => r.a.id);
    const me = request.auth.userId;
    // Familia: cuáles ya respondió y qué. Personal: cuántas familias respondieron cada uno (y sí o no).
    const myAcks = new Map<string, boolean | null>();
    const ackCounts = new Map<string, { acked: number; yes: number; no: number }>();
    if (withAck.length && viewer === "familia") {
      const mine = await db
        .select({ id: announcementAcks.announcementId, answer: announcementAcks.answer })
        .from(announcementAcks)
        .where(and(inArray(announcementAcks.announcementId, withAck), eq(announcementAcks.userId, me)));
      for (const m of mine) myAcks.set(m.id, m.answer);
    }
    const expected = new Map<string, Set<string>>();
    if (withAck.length && viewer === "personal") {
      const acks = await db
        .select({
          id: announcementAcks.announcementId,
          userId: announcementAcks.userId,
          answer: announcementAcks.answer,
        })
        .from(announcementAcks)
        .where(inArray(announcementAcks.announcementId, withAck));
      const byScope = new Map<string, Set<string>>();
      for (const { a } of rows) {
        if (!a.requiresAck || !canSeeAcks(request, a)) continue;
        const scope = `${a.sectionId ?? ""}|${a.studentId ?? ""}`;
        if (!byScope.has(scope)) {
          byScope.set(scope, new Set((await familiesOf(db, schoolId, a.sectionId, a.studentId)).keys()));
        }
        expected.set(a.id, byScope.get(scope) ?? new Set());
      }
      for (const ack of acks) {
        if (!expected.get(ack.id)?.has(ack.userId)) continue;
        const c = ackCounts.get(ack.id) ?? { acked: 0, yes: 0, no: 0 };
        c.acked++;
        if (ack.answer === true) c.yes++;
        if (ack.answer === false) c.no++;
        ackCounts.set(ack.id, c);
      }
    }
    const filesOf = new Map<string, AnnouncementFileDto[]>();
    if (rows.length) {
      const attached = await db
        .select()
        .from(announcementFiles)
        .where(
          inArray(
            announcementFiles.announcementId,
            rows.map((r) => r.a.id),
          ),
        )
        .orderBy(asc(announcementFiles.createdAt));
      for (const f of attached) {
        const list = filesOf.get(f.announcementId) ?? [];
        list.push({ id: f.id, name: f.fileName, contentType: f.contentType, size: f.sizeBytes });
        filesOf.set(f.announcementId, list);
      }
    }
    return rows.map(({ a, sectionName, gradeName, studentFirst, studentLast }) =>
      toDto(request, a, sectionName, gradeName, {
        files: filesOf.get(a.id) ?? [],
        studentName: studentFirst ? `${studentFirst} ${studentLast}` : null,
        acked: viewer === "familia" && a.requiresAck ? myAcks.has(a.id) : null,
        answer: viewer === "familia" ? (myAcks.get(a.id) ?? null) : null,
        ackStats: expected.has(a.id)
          ? {
              expected: expected.get(a.id)?.size ?? 0,
              ...(ackCounts.get(a.id) ?? { acked: 0, yes: 0, no: 0 }),
            }
          : null,
      }),
    );
  }

  const canManage = (request: FastifyRequest, a: Announcement) =>
    request.auth.role === "admin" || a.authorUserId === request.auth.userId;
  const canSeeAcks = (request: FastifyRequest, a: Announcement) => isOffice(request) || canManage(request, a);

  const toDto = (
    request: FastifyRequest,
    a: Announcement,
    sectionName: string | null,
    gradeName: string | null,
    extra: Pick<AnnouncementDto, "acked" | "answer" | "ackStats" | "files" | "studentName">,
  ): AnnouncementDto => ({
    id: a.id,
    title: a.title,
    body: a.body,
    audience: a.audience,
    sectionId: a.sectionId,
    sectionLabel: sectionName && gradeName ? sectionLabel(gradeName, sectionName) : null,
    authorName: a.authorName,
    createdAt: a.createdAt.toISOString(),
    expiresOn: a.expiresOn,
    canDelete: canManage(request, a),
    requiresAck: a.requiresAck,
    responseKind: a.responseKind,
    ...extra,
  });

  /**
   * Personal: los vigentes para el personal. La oficina ve también los vencidos del último mes; el
   * maestro, además, los que él publicó para las familias.
   */
  app.get("/announcements", staff, async (request): Promise<AnnouncementDto[]> => {
    const schoolId = tenantOf(request);
    const monthAgo = addDays(today(), -30);
    return list(
      schoolId,
      isOffice(request)
        ? gte(announcements.expiresOn, monthAgo)
        : or(
            and(
              gte(announcements.expiresOn, today()),
              inArray(announcements.audience, ["todos", "personal"]),
            ),
            and(eq(announcements.authorUserId, request.auth.userId), gte(announcements.expiresOn, monthAgo)),
          ),
      request,
      "personal",
    );
  });

  /** Los hijos de la familia y sus secciones de este año. */
  async function familyScope(schoolId: string, userId: string) {
    const kids = await childrenOf(db, schoolId, userId);
    const year = await findCurrentYear(db, schoolId);
    if (!kids.length || !year) return { kids, sectionIds: [] as string[] };
    const rows = await db
      .select({ sectionId: enrollments.sectionId })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.schoolId, schoolId),
          eq(enrollments.schoolYearId, year.id),
          eq(enrollments.status, "activa"),
          inArray(enrollments.studentId, kids),
        ),
      );
    return { kids, sectionIds: rows.map((e) => e.sectionId) };
  }

  const visibleToFamily = ({ kids, sectionIds }: { kids: string[]; sectionIds: string[] }) =>
    and(
      gte(announcements.expiresOn, today()),
      inArray(announcements.audience, ["todos", "familias"]),
      sectionIds.length
        ? or(isNull(announcements.sectionId), inArray(announcements.sectionId, sectionIds))
        : isNull(announcements.sectionId),
      // Los avisos para un solo alumno, solo a su familia.
      kids.length
        ? or(isNull(announcements.studentId), inArray(announcements.studentId, kids))
        : isNull(announcements.studentId),
    );

  /** Lo mismo que muestran las listas: si quien pide puede ver este aviso. */
  async function canSeeAnnouncement(request: FastifyRequest, a: Announcement) {
    const now = today();
    if (request.auth.role === "padre") {
      const { kids, sectionIds } = await familyScope(a.schoolId, request.auth.userId);
      return (
        a.expiresOn >= now &&
        a.audience !== "personal" &&
        (a.sectionId === null || sectionIds.includes(a.sectionId)) &&
        (a.studentId === null || kids.includes(a.studentId))
      );
    }
    if (isOffice(request) || a.authorUserId === request.auth.userId) return true;
    return a.expiresOn >= now && a.audience !== "familias";
  }

  /** Familias: los vigentes para familias, del centro o de la sección de alguno de sus hijos. */
  app.get("/family/announcements", family, async (request): Promise<AnnouncementDto[]> => {
    const schoolId = tenantOf(request);
    const scope = await familyScope(schoolId, request.auth.userId);
    return list(schoolId, visibleToFamily(scope), request, "familia");
  });

  /**
   * La familia responde: «Enterado» (tocarlo dos veces no hace nada) o, en una autorización o
   * asistencia, sí o no con una nota. Mientras el aviso esté vigente puede cambiar su respuesta.
   */
  app.post("/family/announcements/:id/ack", family, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(announcementAnswerSchema, request.body ?? {});
    const scope = await familyScope(schoolId, request.auth.userId);
    const [row] = await db
      .select({
        id: announcements.id,
        requiresAck: announcements.requiresAck,
        responseKind: announcements.responseKind,
      })
      .from(announcements)
      .where(and(eq(announcements.schoolId, schoolId), eq(announcements.id, id), visibleToFamily(scope)));
    if (!row) throw notFound("Aviso no encontrado");
    if (!row.requiresAck) throw badRequest("Este aviso no pide confirmación");
    const values = { schoolId, announcementId: id, userId: request.auth.userId };
    if (row.responseKind === "enterado") {
      await db.insert(announcementAcks).values(values).onConflictDoNothing();
      return reply.status(204).send();
    }
    if (input.answer === undefined) throw badRequest("Elige tu respuesta");
    const answer = { answer: input.answer, note: input.note ?? null, ackedAt: new Date() };
    await db
      .insert(announcementAcks)
      .values({ ...values, ...answer })
      .onConflictDoUpdate({
        target: [announcementAcks.announcementId, announcementAcks.userId],
        set: answer,
      });
    return reply.status(204).send();
  });

  /** Quién confirmó y quién falta (quien lo publicó, la dirección, la coordinación y la secretaría). */
  app.get("/announcements/:id/acks", staff, async (request): Promise<AnnouncementAcksDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .select()
      .from(announcements)
      .where(and(eq(announcements.schoolId, schoolId), eq(announcements.id, id)));
    if (!row || !canSeeAcks(request, row)) throw notFound("Aviso no encontrado");
    const families = await familiesOf(db, schoolId, row.sectionId, row.studentId);
    const acks = await db.select().from(announcementAcks).where(eq(announcementAcks.announcementId, id));
    const ackOf = new Map(acks.map((a) => [a.userId, a]));
    const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "es");
    const result: AnnouncementAcksDto = { acked: [], pending: [] };
    for (const [userId, f] of families) {
      const ack = ackOf.get(userId);
      if (ack) result.acked.push({ ...f, at: ack.ackedAt.toISOString(), answer: ack.answer, note: ack.note });
      else result.pending.push(f);
    }
    result.acked.sort(byName);
    result.pending.sort(byName);
    return result;
  });

  app.post("/announcements", staff, async (request, reply) => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(announcementInputSchema, request.body);
    const expiresOn = input.expiresOn ?? addDays(today(), DEFAULT_DAYS);
    if (!isIsoDate(expiresOn) || expiresOn < today()) {
      throw badRequest("La fecha de vencimiento ya pasó", {
        fields: [{ path: "expiresOn", message: "Debe ser hoy o después" }],
      });
    }
    // Aviso para la familia de un alumno: va a su sección de este año y solo a las familias.
    if (input.studentId) {
      const year = await findCurrentYear(db, schoolId);
      const [enrolled] = year
        ? await db
            .select({ sectionId: enrollments.sectionId })
            .from(enrollments)
            .where(
              and(
                eq(enrollments.schoolId, schoolId),
                eq(enrollments.schoolYearId, year.id),
                eq(enrollments.studentId, input.studentId),
                eq(enrollments.status, "activa"),
              ),
            )
        : [];
      if (!enrolled) throw notFound("El alumno no tiene matrícula vigente");
      input.sectionId = enrolled.sectionId;
      input.audience = "familias";
    }
    if (!isOffice(request)) {
      // El maestro escribe a las familias de una de sus secciones (o de uno de sus alumnos).
      if (input.audience !== "familias") throw forbidden("Los maestros publican avisos para las familias");
      if (!input.sectionId) {
        throw badRequest("Elige la sección", {
          fields: [{ path: "sectionId", message: "Elige la sección" }],
        });
      }
      const mine = await teacherSections(schoolId, request.auth.userId);
      if (!mine.includes(input.sectionId))
        throw forbidden("Solo puedes avisar a las familias de tus secciones");
    }
    if (input.sectionId) {
      const [section] = await db
        .select({ id: sections.id })
        .from(sections)
        .where(and(eq(sections.schoolId, schoolId), eq(sections.id, input.sectionId)));
      if (!section) throw notFound("Sección no encontrada");
    }
    if (input.requiresAck && input.audience === "personal") {
      throw badRequest("«Enterado» es para las familias", {
        fields: [{ path: "requiresAck", message: "Solo los avisos para las familias piden confirmación" }],
      });
    }
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(announcements)
        .values({
          schoolId,
          title: input.title,
          body: input.body,
          audience: input.audience,
          sectionId: input.sectionId ?? null,
          expiresOn,
          requiresAck: input.requiresAck,
          responseKind: input.requiresAck ? input.responseKind : "enterado",
          studentId: input.studentId ?? null,
          authorUserId: request.auth.userId,
          authorName: request.auth.name,
        })
        .returning();
      if (!row) throw new Error("No se publicó el aviso");
      await audit(tx, request, {
        action: "announcement.published",
        entityType: "announcement",
        entityId: row.id,
        data: {
          title: row.title,
          audience: row.audience,
          requiresAck: row.requiresAck,
          responseKind: row.responseKind,
          studentId: row.studentId,
        },
      });
      return row;
    });
    // A las familias les llega un aviso al teléfono (identity respeta el horario de atención).
    if (created.audience !== "personal") {
      const families = [...(await familiesOf(db, schoolId, created.sectionId, created.studentId)).keys()];
      if (families.length > 0) {
        void identity
          .notify(bearerOf(request), { kind: "aviso", userIds: families.slice(0, MAX_NOTICE_TARGETS) })
          .catch(() => undefined);
      }
    }
    const [dto] = (await list(schoolId, eq(announcements.id, created.id), request, "personal")) as [
      AnnouncementDto,
    ];
    return reply.status(201).send(dto);
  });

  app.delete("/announcements/:id", staff, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .select()
      .from(announcements)
      .where(and(eq(announcements.schoolId, schoolId), eq(announcements.id, id)));
    if (!row) throw notFound("Aviso no encontrado");
    if (!canManage(request, row)) throw forbidden("Solo quien lo publicó o la dirección lo puede quitar");
    const stored = await db
      .select({ key: announcementFiles.storageKey })
      .from(announcementFiles)
      .where(eq(announcementFiles.announcementId, id));
    await db.transaction(async (tx) => {
      await tx.delete(announcements).where(eq(announcements.id, id));
      await audit(tx, request, {
        action: "announcement.removed",
        entityType: "announcement",
        entityId: id,
        data: { title: row.title },
      });
    });
    await Promise.all(stored.map((f) => files.delete(f.key).catch(() => {})));
    return reply.status(204).send();
  });

  /**
   * Un archivo del aviso: lo ve quien ve el aviso. Las familias, mientras esté vigente y sea para
   * ellas; el personal, como en la lista de avisos.
   */
  app.get(
    "/announcement-files/:id/file",
    { preHandler: [app.authenticate, requireRole(...office, "docente", "padre")] },
    async (request, reply) => {
      const schoolId = tenantOf(request);
      const { id } = parseOrThrow(idParams, request.params);
      const [found] = await db
        .select({ file: announcementFiles, a: announcements })
        .from(announcementFiles)
        .innerJoin(announcements, eq(announcements.id, announcementFiles.announcementId))
        .where(and(eq(announcementFiles.schoolId, schoolId), eq(announcementFiles.id, id)));
      if (!found) throw notFound("Archivo no encontrado");
      const { file, a } = found;
      if (!(await canSeeAnnouncement(request, a))) throw notFound("Archivo no encontrado");
      const range = parseRange(request.headers.range, file.sizeBytes);
      if (range === "invalid") {
        return reply.status(416).header("content-range", `bytes */${file.sizeBytes}`).send();
      }
      const stream = await files.get(file.storageKey, range ?? undefined);
      const inline = file.contentType === "application/pdf" || file.contentType.startsWith("image/");
      reply
        .header("content-type", file.contentType)
        .header("content-disposition", contentDispositionFor(inline, file.fileName))
        .header("accept-ranges", "bytes")
        .header("cache-control", "private, max-age=86400, immutable")
        .header("x-content-type-options", "nosniff")
        .header("content-security-policy", "default-src 'none'; sandbox");
      if (range) {
        reply
          .status(206)
          .header("content-range", `bytes ${range.start}-${range.end}/${file.sizeBytes}`)
          .header("content-length", String(range.end - range.start + 1));
      } else {
        reply.header("content-length", String(file.sizeBytes));
      }
      return reply.send(stream);
    },
  );

  /** Quitar un archivo del aviso: quien lo publicó o la dirección. */
  app.delete("/announcement-files/:id", staff, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [found] = await db
      .select({ file: announcementFiles, a: announcements })
      .from(announcementFiles)
      .innerJoin(announcements, eq(announcements.id, announcementFiles.announcementId))
      .where(and(eq(announcementFiles.schoolId, schoolId), eq(announcementFiles.id, id)));
    if (!found || !canManage(request, found.a)) throw notFound("Archivo no encontrado");
    await db.delete(announcementFiles).where(eq(announcementFiles.id, id));
    await files.delete(found.file.storageKey).catch(() => {});
    return reply.status(204).send();
  });

  /** Subir una foto o un archivo al aviso (quien lo publicó o la dirección), sin pasarlo por memoria. */
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", (_request, payload, done) => done(null, payload));
    scope.post("/announcements/:id/files", staff, async (request, reply) => {
      const schoolId = tenantOf(request);
      const rejectBody = (err: unknown) => {
        request.raw.resume();
        throw err;
      };
      const { id } = parseOrThrow(idParams, request.params);
      const [row] = await db
        .select()
        .from(announcements)
        .where(and(eq(announcements.schoolId, schoolId), eq(announcements.id, id)));
      if (!row || !canManage(request, row)) return rejectBody(notFound("Aviso no encontrado"));
      const [already] = await db
        .select({ n: count() })
        .from(announcementFiles)
        .where(eq(announcementFiles.announcementId, id));
      if ((already?.n ?? 0) >= ANNOUNCEMENT_FILES_MAX) {
        return rejectBody(conflict(`Un aviso lleva hasta ${ANNOUNCEMENT_FILES_MAX} fotos o archivos`));
      }
      const stored = await storeUpload(request, files, {
        folder: `avisos/${schoolId}`,
        max: CLASS_FILE_MAX_BYTES,
      });
      try {
        const [file] = await db
          .insert(announcementFiles)
          .values({
            schoolId,
            announcementId: id,
            fileName: stored.fileName,
            contentType: stored.contentType,
            sizeBytes: stored.size,
            storageKey: stored.key,
          })
          .returning();
        return reply.status(201).send({ id: file?.id, name: stored.fileName });
      } catch (err) {
        await files.delete(stored.key).catch(() => {});
        throw err;
      }
    });
  });

  /** Familia: avisos que piden «Enterado» y todavía no confirmó (para el número del menú). */
  app.get("/family/announcements/pending", family, async (request): Promise<{ count: number }> => {
    const schoolId = tenantOf(request);
    const scope = await familyScope(schoolId, request.auth.userId);
    const [row] = await db
      .select({ n: count() })
      .from(announcements)
      .leftJoin(
        announcementAcks,
        and(
          eq(announcementAcks.announcementId, announcements.id),
          eq(announcementAcks.userId, request.auth.userId),
        ),
      )
      .where(
        and(
          eq(announcements.schoolId, schoolId),
          eq(announcements.requiresAck, true),
          isNull(announcementAcks.userId),
          visibleToFamily(scope),
        ),
      );
    return { count: row?.n ?? 0 };
  });
}
