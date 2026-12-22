import { notFound, parseOrThrow, requireRole, tenantOf } from "@escolar/service-kit";
import type { StudentCardDto, StudentPhotoMatchDto } from "@escolar/shared";
import { personName } from "@escolar/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { enrollments, grades, sections, students } from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { childrenOf, studentOf } from "../lib/family";
import { findCurrentYear, sectionLabel } from "../lib/queries";
import {
  photoVersionOf,
  preparePhoto,
  putPhotoFile,
  readPhotoBody,
  setStudentPhoto,
} from "../lib/student-photos";

const idParams = z.object({ id: z.uuid() });
const matchBody = z.object({
  nationalIds: z.array(z.string().trim().max(40)).min(1).max(3000),
});

/** Quienes trabajan en el centro ven las fotos de todos sus alumnos. */
const STAFF = new Set(["admin", "secretaria", "coordinador", "docente", "enfermeria", "psicologia"]);

/**
 * Fotos de los alumnos. Las suben y quitan la secretaría y la dirección; las ven el personal del
 * centro, la familia de cada alumno y el propio alumno. Nunca hay enlace público: cada foto se entrega
 * después de revisar quién la pide.
 */
export async function studentPhotoRoutes(app: FastifyInstance, { db, files }: AcademicDeps) {
  const office = { preHandler: [app.authenticate, requireRole("admin", "secretaria")] };

  const studentRow = async (schoolId: string, id: string) => {
    const [row] = await db
      .select({
        id: students.id,
        firstNames: students.firstNames,
        lastNames: students.lastNames,
        photoKey: students.photoKey,
      })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.id, id)));
    if (!row) throw notFound("Alumno no encontrado");
    return row;
  };

  /** ¿Puede quien pide ver la foto de este alumno? (Si no, se responde como si no existiera.) */
  const canSee = async (request: FastifyRequest, schoolId: string, studentId: string) => {
    const { role, userId } = request.auth;
    if (STAFF.has(role)) return true;
    if (role === "padre") return (await childrenOf(db, schoolId, userId)).includes(studentId);
    if (role === "estudiante") return (await studentOf(db, schoolId, userId)) === studentId;
    return false;
  };

  /** El alumno con cuenta: su nombre y su foto, para el encabezado de su aula (sin calcular sus notas). */
  app.get(
    "/student/me/card",
    { preHandler: [app.authenticate, requireRole("estudiante")] },
    async (request): Promise<StudentCardDto> => {
      const schoolId = tenantOf(request);
      const id = await studentOf(db, schoolId, request.auth.userId);
      if (!id) throw notFound("Tu cuenta no está ligada a un alumno del centro");
      const [row] = await db
        .select({
          firstNames: students.firstNames,
          lastNames: students.lastNames,
          photoKey: students.photoKey,
          photoUpdatedAt: students.photoUpdatedAt,
        })
        .from(students)
        .where(and(eq(students.schoolId, schoolId), eq(students.id, id)));
      if (!row) throw notFound("Alumno no encontrado");
      return {
        studentId: id,
        name: `${row.firstNames} ${row.lastNames}`,
        photoVersion: photoVersionOf(row),
      };
    },
  );

  app.get("/students/:id/photo", { preHandler: app.authenticate }, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    if (!(await canSee(request, schoolId, id))) throw notFound("Foto no encontrada");
    const row = await studentRow(schoolId, id);
    if (!row.photoKey) throw notFound("El alumno no tiene foto");
    const stream = await files.get(row.photoKey);
    // La dirección lleva la versión (?v=): si la foto cambia, cambia la dirección. Por eso se puede
    // guardar en el navegador mucho tiempo, pero solo en el de quien la pidió (private).
    return reply
      .header("content-type", "image/jpeg")
      .header("cache-control", "private, max-age=2592000, immutable")
      .header("x-content-type-options", "nosniff")
      .send(stream);
  });

  /** Subir o cambiar la foto: JPG, PNG o WebP de hasta 10 MB; se guarda cuadrada y liviana. */
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", (_request, payload, done) => done(null, payload));

    scope.put("/students/:id/photo", office, async (request, reply) => {
      const schoolId = tenantOf(request);
      const { id } = parseOrThrow(idParams, request.params);
      const student = await studentRow(schoolId, id).catch((err) => {
        request.raw.resume();
        throw err;
      });
      const photo = await preparePhoto(
        await readPhotoBody(request.body, Number(request.headers["content-length"])).catch((err) => {
          request.raw.resume();
          throw err;
        }),
      );
      const key = await putPhotoFile(files, schoolId, photo);
      let previous: string | null;
      try {
        previous = await db.transaction(async (tx) => {
          const before = await setStudentPhoto(tx, schoolId, id, key);
          await audit(tx, request, {
            action: "student.photo_updated",
            entityType: "student",
            entityId: id,
            data: { name: `${student.firstNames} ${student.lastNames}`, bytes: photo.length },
          });
          return before;
        });
      } catch (err) {
        await files.delete(key).catch(() => {});
        throw err;
      }
      if (previous) await files.delete(previous).catch(() => {});
      const [updated] = await db
        .select({ photoUpdatedAt: students.photoUpdatedAt })
        .from(students)
        .where(eq(students.id, id));
      return reply.status(201).send({ photoVersion: updated?.photoUpdatedAt?.getTime() ?? null });
    });
  });

  app.delete("/students/:id/photo", office, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const student = await studentRow(schoolId, id);
    if (!student.photoKey) return reply.status(204).send();
    await db.transaction(async (tx) => {
      await tx
        .update(students)
        .set({ photoKey: null, photoUpdatedAt: null })
        .where(and(eq(students.schoolId, schoolId), eq(students.id, id)));
      await audit(tx, request, {
        action: "student.photo_removed",
        entityType: "student",
        entityId: id,
        data: { name: `${student.firstNames} ${student.lastNames}` },
      });
    });
    await files.delete(student.photoKey).catch(() => {});
    return reply.status(204).send();
  });

  /**
   * Para subir muchas fotos de una vez: cada archivo se llama con la identidad del alumno
   * (0801201105555.jpg). La página manda las identidades y recibe a quién corresponde cada una.
   */
  app.post("/students/photo-matches", office, async (request): Promise<StudentPhotoMatchDto[]> => {
    const schoolId = tenantOf(request);
    const { nationalIds } = parseOrThrow(matchBody, request.body);
    const wanted = [...new Set(nationalIds.map((n) => n.replace(/\D/g, "")).filter((n) => n.length === 13))];
    if (!wanted.length) return [];
    const year = await findCurrentYear(db, schoolId);
    const rows = await db
      .select({
        id: students.id,
        nationalId: students.nationalId,
        firstNames: students.firstNames,
        lastNames: students.lastNames,
        photoKey: students.photoKey,
        gradeName: grades.name,
        sectionName: sections.name,
      })
      .from(students)
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.studentId, students.id),
          eq(enrollments.status, "activa"),
          year ? eq(enrollments.schoolYearId, year.id) : undefined,
        ),
      )
      .leftJoin(sections, eq(sections.id, enrollments.sectionId))
      .leftJoin(grades, eq(grades.id, sections.gradeId))
      .where(and(eq(students.schoolId, schoolId), inArray(students.nationalId, wanted)));
    return rows.map((r) => ({
      nationalId: r.nationalId ?? "",
      studentId: r.id,
      name: personName(r),
      sectionLabel: r.gradeName && r.sectionName ? sectionLabel(r.gradeName, r.sectionName) : null,
      hasPhoto: Boolean(r.photoKey),
    }));
  });
}
