import { ApiError, badRequest, notFound, parseOrThrow, requireRole, tenantOf } from "@escolar/service-kit";
import {
  brandColorInputSchema,
  LOGO_MAX_BYTES,
  logoInputSchema,
  type PublicSchoolDto,
  type SchoolDto,
} from "@escolar/shared";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { schoolLogos, schools } from "../db/schema";
import type { IdentityDeps } from "../deps";
import { audit } from "../lib/audit";
import { detectImageType } from "../lib/logo";
import { toSchoolDto } from "../lib/users";

const idParams = z.object({ id: z.uuid() });
const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]{2,63}$/) });

/**
 * Logo y color de cada colegio. Lo sube su administrador (o el equipo de la plataforma al dar de alta el
 * colegio) y lo ve cualquier usuario del colegio: aparece en el panel y en los documentos en PDF.
 */
export async function logoRoutes(app: FastifyInstance, { db }: IdentityDeps) {
  async function saveLogo(request: FastifyRequest, schoolId: string): Promise<SchoolDto> {
    const { image } = parseOrThrow(logoInputSchema, request.body);
    const data = Buffer.from(image, "base64");
    if (data.length === 0) throw badRequest("La imagen está vacía");
    if (data.length > LOGO_MAX_BYTES) throw badRequest("El logo pesa más de 300 KB");
    const mimeType = detectImageType(data);
    if (!mimeType) throw badRequest("El logo debe ser una imagen PNG, JPG o WebP");

    return db.transaction(async (tx) => {
      const now = new Date();
      const [school] = await tx
        .update(schools)
        .set({ logoUpdatedAt: now })
        .where(eq(schools.id, schoolId))
        .returning();
      if (!school) throw notFound("Colegio no encontrado");
      await tx
        .insert(schoolLogos)
        .values({ schoolId, mimeType, data, updatedAt: now })
        .onConflictDoUpdate({ target: schoolLogos.schoolId, set: { mimeType, data, updatedAt: now } });
      await audit(tx, request, {
        action: "school.logo_updated",
        schoolId,
        actorUserId: request.auth.userId,
        entityType: "school",
        entityId: schoolId,
        data: { mimeType, bytes: data.length },
      });
      return toSchoolDto(school);
    });
  }

  app.put("/school/logo", { preHandler: [app.authenticate, requireRole("admin")] }, async (request) =>
    saveLogo(request, tenantOf(request)),
  );

  app.put(
    "/schools/:id/logo",
    { preHandler: [app.authenticate, requireRole("superadmin")] },
    async (request) => saveLogo(request, parseOrThrow(idParams, request.params).id),
  );

  app.delete(
    "/school/logo",
    { preHandler: [app.authenticate, requireRole("admin")] },
    async (request): Promise<SchoolDto> => {
      const schoolId = tenantOf(request);
      return db.transaction(async (tx) => {
        await tx.delete(schoolLogos).where(eq(schoolLogos.schoolId, schoolId));
        const [school] = await tx
          .update(schools)
          .set({ logoUpdatedAt: null })
          .where(eq(schools.id, schoolId))
          .returning();
        if (!school) throw notFound("Colegio no encontrado");
        await audit(tx, request, {
          action: "school.logo_removed",
          schoolId,
          actorUserId: request.auth.userId,
          entityType: "school",
          entityId: schoolId,
        });
        return toSchoolDto(school);
      });
    },
  );

  /** Color del colegio: CONECTA se pinta con él para todo su personal, familias y alumnos. */
  app.put(
    "/school/brand-color",
    { preHandler: [app.authenticate, requireRole("admin")] },
    async (request): Promise<SchoolDto> => {
      const schoolId = tenantOf(request);
      const { color } = parseOrThrow(brandColorInputSchema, request.body);
      return db.transaction(async (tx) => {
        const [school] = await tx
          .update(schools)
          .set({ brandColor: color })
          .where(eq(schools.id, schoolId))
          .returning();
        if (!school) throw notFound("Colegio no encontrado");
        await audit(tx, request, {
          action: "school.brand_color_updated",
          schoolId,
          actorUserId: request.auth.userId,
          entityType: "school",
          entityId: schoolId,
          data: { color },
        });
        return toSchoolDto(school);
      });
    },
  );

  /**
   * Página pública del centro (admisiones en línea): solo nombre, logo y color, y solo de centros
   * activos. Un slug que no existe y uno de un centro inactivo responden igual.
   */
  async function publicSchool(slug: string) {
    const [school] = await db
      .select()
      .from(schools)
      .where(and(eq(schools.slug, slug), eq(schools.active, true)));
    if (!school) throw notFound("Centro no encontrado");
    return school;
  }

  app.get("/public/schools/:slug", async (request, reply): Promise<PublicSchoolDto> => {
    const parsed = slugParams.safeParse(request.params);
    if (!parsed.success) throw notFound("Centro no encontrado");
    const school = await publicSchool(parsed.data.slug);
    reply.header("cache-control", "public, max-age=300");
    return {
      id: school.id,
      slug: school.slug,
      name: school.name,
      logoVersion: school.logoUpdatedAt ? school.logoUpdatedAt.getTime() : null,
      brandColor: school.brandColor,
    };
  });

  app.get("/public/schools/:slug/logo", async (request, reply) => {
    const parsed = slugParams.safeParse(request.params);
    if (!parsed.success) throw notFound("Centro no encontrado");
    const school = await publicSchool(parsed.data.slug);
    const [logo] = await db.select().from(schoolLogos).where(eq(schoolLogos.schoolId, school.id));
    if (!logo) throw new ApiError(404, "not_found", "El colegio no tiene logo");
    return reply
      .header("content-type", logo.mimeType)
      .header("cache-control", "public, max-age=86400")
      .header("x-content-type-options", "nosniff")
      .send(logo.data);
  });

  /** La imagen en sí. Cualquier usuario del colegio la puede ver (solo la de su propio colegio). */
  app.get("/school/logo", { preHandler: app.authenticate }, async (request, reply) => {
    const schoolId = tenantOf(request);
    const [logo] = await db.select().from(schoolLogos).where(eq(schoolLogos.schoolId, schoolId));
    if (!logo) throw new ApiError(404, "not_found", "El colegio no tiene logo");
    return reply
      .header("content-type", logo.mimeType)
      .header("cache-control", "private, max-age=86400")
      .header("x-content-type-options", "nosniff")
      .send(logo.data);
  });
}
