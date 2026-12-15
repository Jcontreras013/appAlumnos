import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  ApiError,
  badRequest,
  conflict,
  contentDispositionFor,
  isUniqueViolation,
  notFound,
  parseOrThrow,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  ADMISSION_CODE_ALPHABET,
  ADMISSION_DOC_KINDS,
  ADMISSION_DOC_MAX_BYTES,
  ADMISSION_MAX_DOCS,
  ADMISSION_STATUS_FAMILY,
  ADMISSION_STATUSES,
  type AdmissionCreatedDto,
  type AdmissionDetailDto,
  type AdmissionDocumentDto,
  type AdmissionInboxDto,
  type AdmissionListItemDto,
  type AdmissionPublicStatusDto,
  type AdmissionSettingsDto,
  type AdmissionStatus,
  admissionApplicationInputSchema,
  admissionEnrollSchema,
  admissionLookupSchema,
  admissionSettingsInputSchema,
  admissionStatusInputSchema,
  classFileTypeOf,
  type PublicAdmissionDto,
} from "@escolar/shared";
import { and, asc, count, desc, eq, gte, inArray, like, ne, type SQL, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  type AdmissionApplication,
  admissionApplications,
  admissionDocuments,
  admissionSettings,
  auditEvents,
  grades,
  schoolYears,
  sections,
  studentGuardians,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { enrollStudent } from "../lib/enroll";
import { photoFromStoredFile, putPhotoFile, setStudentPhoto } from "../lib/student-photos";
import { findOrCreateGuardian, insertStudent } from "../lib/students";
import { storeUpload } from "../lib/uploads";

const schoolParams = z.object({ schoolId: z.uuid() });
const codeParams = schoolParams.extend({ code: z.string().regex(/^[A-Z0-9]{8}$/) });
const idParams = z.object({ id: z.uuid() });
const docParams = idParams.extend({ docId: z.uuid() });
const kindQuery = z.object({ kind: z.enum(ADMISSION_DOC_KINDS).default("otro") });

/** Para subir documentos: 2 horas desde que se envió o se consultó la solicitud. */
const UPLOAD_TOKEN_MS = 2 * 60 * 60 * 1000;
/** Envíos desde la misma conexión por hora, y del centro entero por día (frena a los robots). */
const MAX_PER_SOURCE_HOUR = 5;
const MAX_PER_SCHOOL_DAY = 300;
/** Intentos fallidos de fecha con un mismo código antes de bloquearlo 30 minutos. */
const MAX_FAILED_LOOKUPS = 5;
const LOOKUP_LOCK_MS = 30 * 60 * 1000;

/** Estados en que la familia todavía puede agregar documentos. */
const OPEN_STATUSES: AdmissionStatus[] = ["recibida", "en_revision", "aceptada", "en_espera"];
const DOC_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function newCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += ADMISSION_CODE_ALPHABET[randomInt(ADMISSION_CODE_ALPHABET.length)];
  return code;
}

function newUploadToken(now: Date) {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    values: {
      uploadTokenHash: sha256(token),
      uploadTokenExpiresAt: new Date(now.getTime() + UPLOAD_TOKEN_MS),
    },
  };
}

function tokenMatches(app: AdmissionApplication, token: string, now: Date): boolean {
  if (!app.uploadTokenHash || !app.uploadTokenExpiresAt || app.uploadTokenExpiresAt <= now) return false;
  const a = Buffer.from(sha256(token), "hex");
  const b = Buffer.from(app.uploadTokenHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** La IP de la familia la manda la web (el servicio solo ve la del servidor web). Se guarda su hash. */
function sourceOf(request: FastifyRequest, schoolId: string): string | null {
  const ip = String(request.headers["x-client-ip"] ?? "").trim();
  return ip ? sha256(`${schoolId}:${ip}`) : null;
}

/** Las acciones de una familia sin cuenta quedan en la bitácora sin autor. */
async function publicAudit(
  db: AcademicDeps["db"],
  request: FastifyRequest,
  schoolId: string,
  event: { action: string; entityId: string; data?: Record<string, unknown> },
) {
  await db.insert(auditEvents).values({
    schoolId,
    actorUserId: null,
    action: event.action,
    entityType: "admission",
    entityId: event.entityId,
    data: event.data ?? null,
    requestId: request.id,
  });
}

const studentName = (a: AdmissionApplication) => `${a.firstNames} ${a.lastNames}`;

/** Admisiones en línea: la solicitud pública de una familia nueva y la bandeja de la secretaría. */
export async function admissionRoutes(app: FastifyInstance, { db, files, today }: AcademicDeps) {
  const office = { preHandler: [app.authenticate, requireRole("admin", "secretaria")] };

  async function openSettings(schoolId: string) {
    const [settings] = await db
      .select()
      .from(admissionSettings)
      .where(eq(admissionSettings.schoolId, schoolId));
    return settings?.enabled && settings.schoolYearId ? settings : null;
  }

  async function gradeNames(schoolId: string, ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await db
      .select({ id: grades.id, name: grades.name })
      .from(grades)
      .where(and(eq(grades.schoolId, schoolId), inArray(grades.id, ids)));
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  async function findByCode(schoolId: string, code: string) {
    const [row] = await db
      .select()
      .from(admissionApplications)
      .where(and(eq(admissionApplications.schoolId, schoolId), eq(admissionApplications.code, code)));
    return row ?? null;
  }

  // ───────────────────────── Página pública (sin cuenta) ─────────────────────────

  app.get("/public/admissions/:schoolId", async (request): Promise<PublicAdmissionDto> => {
    const { schoolId } = parseOrThrow(schoolParams, request.params);
    const settings = await openSettings(schoolId);
    if (!settings?.schoolYearId) {
      return { open: false, schoolYearName: null, grades: [], intro: null, requirements: null };
    }
    const [year] = await db
      .select({ name: schoolYears.name })
      .from(schoolYears)
      .where(and(eq(schoolYears.schoolId, schoolId), eq(schoolYears.id, settings.schoolYearId)));
    const rows =
      settings.gradeIds.length === 0
        ? []
        : await db
            .select({ id: grades.id, name: grades.name })
            .from(grades)
            .where(and(eq(grades.schoolId, schoolId), inArray(grades.id, settings.gradeIds)))
            .orderBy(asc(grades.sortOrder), asc(grades.name));
    return {
      open: Boolean(year) && rows.length > 0,
      schoolYearName: year?.name ?? null,
      grades: rows,
      intro: settings.intro,
      requirements: settings.requirements,
    };
  });

  app.post("/public/admissions/:schoolId/applications", async (request, reply) => {
    const { schoolId } = parseOrThrow(schoolParams, request.params);
    const input = parseOrThrow(admissionApplicationInputSchema, request.body);
    const settings = await openSettings(schoolId);
    if (!settings?.schoolYearId) throw conflict("Este centro no está recibiendo solicitudes en este momento");
    if (!settings.gradeIds.includes(input.gradeId)) {
      throw badRequest("Este centro no recibe solicitudes para ese grado", {
        fields: [{ path: "gradeId", message: "Elige uno de los grados de la lista" }],
      });
    }
    const now = new Date();
    const source = sourceOf(request, schoolId);
    if (source) {
      const [recent] = await db
        .select({ n: count() })
        .from(admissionApplications)
        .where(
          and(
            eq(admissionApplications.schoolId, schoolId),
            eq(admissionApplications.sourceHash, source),
            gte(admissionApplications.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
          ),
        );
      if ((recent?.n ?? 0) >= MAX_PER_SOURCE_HOUR) {
        throw new ApiError(
          429,
          "too_many",
          "Ya se enviaron varias solicitudes desde aquí. Intenta en una hora.",
        );
      }
    }
    const [lastDay] = await db
      .select({ n: count() })
      .from(admissionApplications)
      .where(
        and(
          eq(admissionApplications.schoolId, schoolId),
          gte(admissionApplications.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)),
        ),
      );
    if ((lastDay?.n ?? 0) >= MAX_PER_SCHOOL_DAY) {
      throw new ApiError(429, "too_many", "El centro recibió muchas solicitudes hoy. Intenta mañana.");
    }
    // La misma solicitud enviada dos veces (doble clic, o la familia no vio el código).
    const [duplicate] = await db
      .select({ id: admissionApplications.id })
      .from(admissionApplications)
      .where(
        and(
          eq(admissionApplications.schoolId, schoolId),
          eq(admissionApplications.schoolYearId, settings.schoolYearId),
          eq(admissionApplications.birthDate, input.birthDate),
          sql`lower(${admissionApplications.firstNames}) = lower(${input.firstNames})`,
          sql`lower(${admissionApplications.lastNames}) = lower(${input.lastNames})`,
          ne(admissionApplications.status, "rechazada"),
        ),
      );
    if (duplicate) {
      throw conflict(
        "El centro ya recibió una solicitud para este alumno. Consulta cómo va con tu código, o llama al centro si no lo tienes.",
      );
    }
    const upload = newUploadToken(now);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      try {
        const created = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(admissionApplications)
            .values({
              schoolId,
              code,
              schoolYearId: settings.schoolYearId as string,
              gradeId: input.gradeId,
              firstNames: input.firstNames,
              lastNames: input.lastNames,
              birthDate: input.birthDate,
              sex: input.sex,
              nationalId: input.nationalId ?? null,
              previousSchool: input.previousSchool ?? null,
              medicalNotes: input.medicalNotes ?? null,
              notes: input.notes ?? null,
              guardianName: input.guardian.fullName,
              guardianNationalId: input.guardian.nationalId ?? null,
              guardianPhone: input.guardian.phone,
              guardianEmail: input.guardian.email ?? null,
              guardianRelationship: input.guardian.relationship,
              sourceHash: source,
              ...upload.values,
            })
            .returning();
          if (!row) throw new Error("No se guardó la solicitud");
          await publicAudit(tx, request, schoolId, {
            action: "admission.submitted",
            entityId: row.id,
            data: { gradeId: input.gradeId },
          });
          return row;
        });
        const result: AdmissionCreatedDto = { code: created.code, uploadToken: upload.token };
        return reply.status(201).send(result);
      } catch (err) {
        if (isUniqueViolation(err, "admission_applications_code_unique")) continue;
        throw err;
      }
    }
    throw new Error("No se pudo generar un código único");
  });

  /** La familia ve cómo va con el código y la fecha de nacimiento (las dos). */
  app.post("/public/admissions/:schoolId/lookup", async (request) => {
    const { schoolId } = parseOrThrow(schoolParams, request.params);
    const input = parseOrThrow(admissionLookupSchema, request.body);
    const missing = notFound("No encontramos una solicitud con ese código y esa fecha de nacimiento");
    const row = await findByCode(schoolId, input.code);
    if (!row) throw missing;
    const now = new Date();
    if (row.lookupLockedUntil && row.lookupLockedUntil > now) {
      throw new ApiError(429, "too_many", "Demasiados intentos con este código. Intenta en 30 minutos.");
    }
    if (row.birthDate !== input.birthDate) {
      const failed = row.failedLookups + 1;
      await db
        .update(admissionApplications)
        .set(
          failed >= MAX_FAILED_LOOKUPS
            ? { failedLookups: 0, lookupLockedUntil: new Date(now.getTime() + LOOKUP_LOCK_MS) }
            : { failedLookups: failed },
        )
        .where(eq(admissionApplications.id, row.id));
      throw missing;
    }
    const canUpload = OPEN_STATUSES.includes(row.status);
    const upload = canUpload ? newUploadToken(now) : null;
    await db
      .update(admissionApplications)
      .set({ failedLookups: 0, lookupLockedUntil: null, ...(upload?.values ?? {}) })
      .where(eq(admissionApplications.id, row.id));
    const [grade] = await db.select({ name: grades.name }).from(grades).where(eq(grades.id, row.gradeId));
    const docs = await db
      .select({
        id: admissionDocuments.id,
        kind: admissionDocuments.kind,
        fileName: admissionDocuments.fileName,
      })
      .from(admissionDocuments)
      .where(eq(admissionDocuments.applicationId, row.id))
      .orderBy(asc(admissionDocuments.createdAt));
    const status: AdmissionPublicStatusDto & { uploadToken: string | null } = {
      code: row.code,
      studentName: studentName(row),
      gradeName: grade?.name ?? "",
      status: row.status,
      statusText: ADMISSION_STATUS_FAMILY[row.status],
      message: row.familyMessage,
      submittedAt: row.createdAt.toISOString(),
      documents: docs,
      uploadToken: upload?.token ?? null,
    };
    return status;
  });

  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", (_request, payload, done) => done(null, payload));

    /** Subir un documento: solo con el permiso que recibió quien envió o consultó la solicitud. */
    scope.post("/public/admissions/:schoolId/applications/:code/documents", async (request, reply) => {
      const fail = (err: Error) => {
        request.raw.resume();
        return err;
      };
      const params = codeParams.safeParse(request.params);
      if (!params.success) throw fail(notFound("Solicitud no encontrada"));
      const { schoolId, code } = params.data;
      const { kind } = parseOrThrow(kindQuery, request.query);
      const row = await findByCode(schoolId, code);
      const token = String(request.headers["x-admission-token"] ?? "");
      if (!row || !token || !tokenMatches(row, token, new Date())) {
        throw fail(
          new ApiError(
            403,
            "forbidden",
            "El permiso para subir documentos venció. Consulta tu solicitud otra vez.",
          ),
        );
      }
      if (!OPEN_STATUSES.includes(row.status)) throw fail(conflict("Esta solicitud ya no recibe documentos"));
      let rawName = "";
      try {
        rawName = decodeURIComponent(String(request.headers["x-file-name"] ?? ""));
      } catch {
        throw fail(badRequest("Nombre de archivo inválido"));
      }
      const declared =
        String(request.headers["content-type"] ?? "")
          .split(";")[0]
          ?.trim() ?? "";
      const type = classFileTypeOf(rawName, declared);
      if (!type || !DOC_TYPES.has(type)) {
        throw fail(new ApiError(415, "unsupported_media", "Sube una foto (JPG o PNG) o un PDF."));
      }
      const [docs] = await db
        .select({ n: count() })
        .from(admissionDocuments)
        .where(eq(admissionDocuments.applicationId, row.id));
      if ((docs?.n ?? 0) >= ADMISSION_MAX_DOCS) {
        throw fail(conflict(`Ya subiste ${ADMISSION_MAX_DOCS} documentos: es el máximo.`));
      }
      const stored = await storeUpload(request, files, {
        folder: `admisiones/${schoolId}/${row.id}`,
        max: ADMISSION_DOC_MAX_BYTES,
      });
      let docId: string;
      try {
        docId = await db.transaction(async (tx) => {
          const [doc] = await tx
            .insert(admissionDocuments)
            .values({
              schoolId,
              applicationId: row.id,
              kind,
              fileName: stored.fileName,
              contentType: stored.contentType,
              sizeBytes: stored.size,
              storageKey: stored.key,
            })
            .returning({ id: admissionDocuments.id });
          if (!doc) throw new Error("No se guardó el documento");
          await publicAudit(tx, request, schoolId, {
            action: "admission.document_added",
            entityId: row.id,
            data: { kind },
          });
          return doc.id;
        });
      } catch (err) {
        await files.delete(stored.key).catch(() => {});
        throw err;
      }
      return reply.status(201).send({ id: docId, kind, fileName: stored.fileName });
    });
  });

  // ───────────────────────── Dirección y secretaría ─────────────────────────

  app.get("/admissions/settings", office, async (request): Promise<AdmissionSettingsDto> => {
    const schoolId = tenantOf(request);
    const [s] = await db.select().from(admissionSettings).where(eq(admissionSettings.schoolId, schoolId));
    return {
      enabled: s?.enabled ?? false,
      schoolYearId: s?.schoolYearId ?? null,
      gradeIds: s?.gradeIds ?? [],
      intro: s?.intro ?? null,
      requirements: s?.requirements ?? null,
    };
  });

  app.put("/admissions/settings", office, async (request): Promise<AdmissionSettingsDto> => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(admissionSettingsInputSchema, request.body);
    const [year] = await db
      .select({ id: schoolYears.id })
      .from(schoolYears)
      .where(and(eq(schoolYears.schoolId, schoolId), eq(schoolYears.id, input.schoolYearId)));
    if (!year) throw badRequest("Año escolar no encontrado");
    const gradeIds = [...new Set(input.gradeIds)];
    if ((await gradeNames(schoolId, gradeIds)).size !== gradeIds.length)
      throw badRequest("Grado no encontrado");
    const values = {
      enabled: input.enabled,
      schoolYearId: input.schoolYearId,
      gradeIds,
      intro: input.intro ?? null,
      requirements: input.requirements ?? null,
      updatedByUserId: request.auth.userId,
      updatedAt: new Date(),
    };
    await db.transaction(async (tx) => {
      await tx
        .insert(admissionSettings)
        .values({ schoolId, ...values })
        .onConflictDoUpdate({ target: admissionSettings.schoolId, set: values });
      await audit(tx, request, {
        action: "admission.settings_updated",
        entityType: "school",
        entityId: schoolId,
        data: { enabled: input.enabled, schoolYearId: input.schoolYearId, grades: gradeIds.length },
      });
    });
    return { ...values, intro: values.intro, requirements: values.requirements };
  });

  async function listItems(schoolId: string, where?: SQL): Promise<AdmissionListItemDto[]> {
    const docCounts = db
      .select({ applicationId: admissionDocuments.applicationId, n: count().as("n") })
      .from(admissionDocuments)
      .where(eq(admissionDocuments.schoolId, schoolId))
      .groupBy(admissionDocuments.applicationId)
      .as("doc_counts");
    const rows = await db
      .select({ app: admissionApplications, gradeName: grades.name, docs: docCounts.n })
      .from(admissionApplications)
      .innerJoin(grades, eq(grades.id, admissionApplications.gradeId))
      .leftJoin(docCounts, eq(docCounts.applicationId, admissionApplications.id))
      .where(and(eq(admissionApplications.schoolId, schoolId), where))
      .orderBy(desc(admissionApplications.createdAt))
      .limit(1000);
    return rows.map(({ app: a, gradeName, docs }) => ({
      id: a.id,
      code: a.code,
      studentName: studentName(a),
      gradeId: a.gradeId,
      gradeName,
      guardianName: a.guardianName,
      guardianPhone: a.guardianPhone,
      status: a.status,
      documents: Number(docs ?? 0),
      submittedAt: a.createdAt.toISOString(),
    }));
  }

  app.get("/admissions", office, async (request): Promise<AdmissionInboxDto> => {
    const schoolId = tenantOf(request);
    const items = await listItems(schoolId);
    const counts = Object.fromEntries(ADMISSION_STATUSES.map((s) => [s, 0])) as Record<
      AdmissionStatus,
      number
    >;
    for (const item of items) counts[item.status] += 1;
    return { items, counts };
  });

  /** Solicitudes nuevas que nadie ha abierto (número en el menú). */
  app.get("/admissions/pending", office, async (request) => {
    const [row] = await db
      .select({ n: count() })
      .from(admissionApplications)
      .where(
        and(
          eq(admissionApplications.schoolId, tenantOf(request)),
          eq(admissionApplications.status, "recibida"),
        ),
      );
    return { count: row?.n ?? 0 };
  });

  async function getDetail(schoolId: string, id: string): Promise<AdmissionDetailDto> {
    const [item] = await listItems(schoolId, eq(admissionApplications.id, id));
    const [a] = await db
      .select()
      .from(admissionApplications)
      .where(and(eq(admissionApplications.schoolId, schoolId), eq(admissionApplications.id, id)));
    if (!item || !a) throw notFound("Solicitud no encontrada");
    const docs = await db
      .select()
      .from(admissionDocuments)
      .where(eq(admissionDocuments.applicationId, id))
      .orderBy(asc(admissionDocuments.createdAt));
    const documentList: AdmissionDocumentDto[] = docs.map((d) => ({
      id: d.id,
      kind: d.kind,
      fileName: d.fileName,
      contentType: d.contentType,
      size: d.sizeBytes,
      createdAt: d.createdAt.toISOString(),
    }));
    return {
      ...item,
      firstNames: a.firstNames,
      lastNames: a.lastNames,
      birthDate: a.birthDate,
      sex: a.sex,
      nationalId: a.nationalId,
      previousSchool: a.previousSchool,
      medicalNotes: a.medicalNotes,
      notes: a.notes,
      guardianNationalId: a.guardianNationalId,
      guardianEmail: a.guardianEmail,
      guardianRelationship: a.guardianRelationship,
      schoolYearId: a.schoolYearId,
      familyMessage: a.familyMessage,
      staffNotes: a.staffNotes,
      decidedByName: a.decidedByName,
      decidedAt: a.decidedAt?.toISOString() ?? null,
      studentId: a.studentId,
      documentList,
    };
  }

  app.get("/admissions/:id", office, async (request): Promise<AdmissionDetailDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    return getDetail(tenantOf(request), id);
  });

  app.get("/admissions/:id/documents/:docId", office, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id, docId } = parseOrThrow(docParams, request.params);
    const [doc] = await db
      .select()
      .from(admissionDocuments)
      .where(
        and(
          eq(admissionDocuments.schoolId, schoolId),
          eq(admissionDocuments.applicationId, id),
          eq(admissionDocuments.id, docId),
        ),
      );
    if (!doc) throw notFound("Documento no encontrado");
    const stream = await files.get(doc.storageKey);
    return reply
      .header("content-type", doc.contentType)
      .header("content-disposition", contentDispositionFor(true, doc.fileName))
      .header("content-length", String(doc.sizeBytes))
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "default-src 'none'; sandbox")
      .send(stream);
  });

  async function loadForUpdate(request: FastifyRequest, id: string) {
    const schoolId = tenantOf(request);
    const [row] = await db
      .select()
      .from(admissionApplications)
      .where(and(eq(admissionApplications.schoolId, schoolId), eq(admissionApplications.id, id)));
    if (!row) throw notFound("Solicitud no encontrada");
    if (row.status === "matriculada") throw conflict("Esta solicitud ya está matriculada");
    return row;
  }

  app.post("/admissions/:id/status", office, async (request): Promise<AdmissionDetailDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(admissionStatusInputSchema, request.body);
    const row = await loadForUpdate(request, id);
    const decided = input.status !== "en_revision";
    await db.transaction(async (tx) => {
      await tx
        .update(admissionApplications)
        .set({
          status: input.status,
          familyMessage: input.familyMessage ?? null,
          staffNotes: input.staffNotes ?? null,
          ...(decided
            ? {
                decidedByUserId: request.auth.userId,
                decidedByName: request.auth.name,
                decidedAt: new Date(),
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(admissionApplications.id, row.id));
      await audit(tx, request, {
        action: "admission.status_changed",
        entityType: "admission",
        entityId: row.id,
        data: { from: row.status, to: input.status },
      });
    });
    return getDetail(row.schoolId, row.id);
  });

  /** Matricular: crea al alumno y a su responsable (o lo reutiliza si ya es de la familia) y lo inscribe. */
  app.post("/admissions/:id/enroll", office, async (request): Promise<AdmissionDetailDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const { sectionId } = parseOrThrow(admissionEnrollSchema, request.body);
    const row = await loadForUpdate(request, id);
    if (row.status !== "aceptada") throw conflict("Primero marca la solicitud como aceptada");
    const [section] = await db
      .select({ schoolYearId: sections.schoolYearId })
      .from(sections)
      .where(and(eq(sections.schoolId, row.schoolId), eq(sections.id, sectionId)));
    if (!section) throw notFound("Sección no encontrada");
    if (section.schoolYearId !== row.schoolYearId) {
      throw badRequest("Elige una sección del año escolar de la solicitud");
    }
    // La foto que mandó la familia (la última, si es una imagen) pasa a ser la foto del alumno.
    const [photoDoc] = await db
      .select({ storageKey: admissionDocuments.storageKey })
      .from(admissionDocuments)
      .where(
        and(
          eq(admissionDocuments.applicationId, row.id),
          eq(admissionDocuments.kind, "foto"),
          like(admissionDocuments.contentType, "image/%"),
        ),
      )
      .orderBy(desc(admissionDocuments.createdAt))
      .limit(1);
    const photo = photoDoc ? await photoFromStoredFile(files, photoDoc.storageKey) : null;
    const photoKey = photo ? await putPhotoFile(files, row.schoolId, photo) : null;
    await db
      .transaction(async (tx) => {
        const student = await insertStudent(tx, row.schoolId, {
          firstNames: row.firstNames,
          lastNames: row.lastNames,
          nationalId: row.nationalId ?? undefined,
          birthDate: row.birthDate,
          sex: row.sex,
          medicalNotes: row.medicalNotes ?? undefined,
          notes: row.notes ?? undefined,
          previousSchool: row.previousSchool ?? undefined,
          selfResponsible: false,
        });
        const { guardian, reused } = await findOrCreateGuardian(tx, row.schoolId, {
          fullName: row.guardianName,
          nationalId: row.guardianNationalId ?? undefined,
          phone: row.guardianPhone,
          email: row.guardianEmail ?? undefined,
        });
        await tx.insert(studentGuardians).values({
          schoolId: row.schoolId,
          studentId: student.id,
          guardianId: guardian.id,
          relationship: row.guardianRelationship,
          isPrimary: true,
        });
        await enrollStudent(tx, { schoolId: row.schoolId, studentId: student.id, sectionId, today: today() });
        if (photoKey) await setStudentPhoto(tx, row.schoolId, student.id, photoKey);
        const [updated] = await tx
          .update(admissionApplications)
          .set({ status: "matriculada", studentId: student.id, updatedAt: new Date() })
          .where(and(eq(admissionApplications.id, row.id), eq(admissionApplications.status, "aceptada")))
          .returning({ id: admissionApplications.id });
        if (!updated) throw conflict("La solicitud cambió mientras tanto: recarga la página");
        await audit(tx, request, {
          action: "student.created",
          entityType: "student",
          entityId: student.id,
          data: { enrolled: true, fromAdmission: row.id, guardiansReused: reused ? [guardian.fullName] : [] },
        });
        await audit(tx, request, {
          action: "admission.enrolled",
          entityType: "admission",
          entityId: row.id,
          data: { studentId: student.id, sectionId },
        });
      })
      .catch(async (err) => {
        if (photoKey) await files.delete(photoKey).catch(() => {});
        throw err;
      });
    return getDetail(row.schoolId, row.id);
  });
}
