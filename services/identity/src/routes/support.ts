import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  parseOrThrow,
  requireRole,
  unauthorized,
} from "@escolar/service-kit";
import {
  endSupportInputSchema,
  type LoginResponseDto,
  SUPPORT_SESSION_MINUTES,
  startSupportInputSchema,
} from "@escolar/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { DbOrTx } from "../db/client";
import { schools, users } from "../db/schema";
import type { IdentityDeps } from "../deps";
import { usableMemberships } from "../lib/access";
import { audit } from "../lib/audit";
import { toUserDto } from "../lib/users";

/** Cómo terminó el modo soporte, tal como se lee en la bitácora del centro. */
export const SUPPORT_END = {
  manual: "Salió del modo soporte",
  expired: "Terminó el tiempo del modo soporte",
  idle: "Se cerró por inactividad",
  logout: "Cerró sesión",
  switch: "Cambió de centro o de cargo",
} as const;

/**
 * Anota en la bitácora del centro que el modo soporte terminó, con el nombre de quien estaba.
 * Sirve también cuando la petición ya no trae su sesión (al cerrar sesión o al vencer).
 */
export async function auditSupportEnded(
  db: DbOrTx,
  request: FastifyRequest,
  input: { userId: string; schoolId: string; how: keyof typeof SUPPORT_END },
): Promise<void> {
  const [user] = await db.select({ name: users.name }).from(users).where(eq(users.id, input.userId));
  await audit(db, request, {
    action: "support.ended",
    schoolId: input.schoolId,
    actorUserId: input.userId,
    entityType: "school",
    entityId: input.schoolId,
    data: { how: SUPPORT_END[input.how], support: true, supportBy: user?.name ?? "" },
  });
}

/**
 * Modo soporte: el equipo de la plataforma entra a un centro con los permisos de la dirección, por
 * tiempo limitado y siempre con un motivo, para ayudar a dejarlo listo (estructura, cargas de alumnos
 * y personal, pagos, facturación). No se le crea un acceso en el centro: no aparece en su personal ni
 * recibe sus avisos. Todo lo que hace queda en la bitácora del centro, marcado como soporte.
 */
export async function supportRoutes(app: FastifyInstance, { db, tokens, settings }: IdentityDeps) {
  /** La persona y su acceso de plataforma, si siguen activos. */
  async function platformAccess(userId: string) {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user?.active) throw unauthorized();
    const platform = (await usableMemberships(db, user.id)).find((o) => o.membership.role === "superadmin");
    if (!platform) throw forbidden();
    return { user, platform: platform.membership };
  }

  app.post(
    "/support/sessions",
    { preHandler: [app.authenticate, requireRole("superadmin")] },
    async (request): Promise<LoginResponseDto> => {
      const input = parseOrThrow(startSupportInputSchema, request.body);
      const { user, platform } = await platformAccess(request.auth.userId);
      if (settings.requireMfa !== false && !user.totpEnabledAt) {
        throw forbidden(
          "Para entrar en modo soporte activa primero la verificación en dos pasos en Mi cuenta",
        );
      }
      const [school] = await db.select().from(schools).where(eq(schools.id, input.schoolId));
      if (!school) throw notFound("No existe ese centro");
      if (!school.active)
        throw conflict("El centro está desactivado: actívalo antes de entrar en modo soporte");

      // La sesión de plataforma se cierra: en esta pestaña se trabaja dentro del centro.
      if (input.refreshToken) await tokens.revokeFamilyOf(input.refreshToken);
      const until = new Date(Date.now() + SUPPORT_SESSION_MINUTES * 60_000);
      return db.transaction(async (tx) => {
        const { refreshTokenId: _, ...pair } = await tokens.issuePair(tx, {
          user,
          membership: platform,
          support: { schoolId: school.id, until },
        });
        await audit(tx, request, {
          action: "support.started",
          schoolId: school.id,
          actorUserId: user.id,
          entityType: "school",
          entityId: school.id,
          data: { reason: input.reason, until: until.toISOString(), support: true, supportBy: user.name },
        });
        return { ...pair, user: toUserDto(user, { ...platform, role: "admin", schoolId: school.id }) };
      });
    },
  );

  /** Salir del modo soporte: la sesión vuelve a ser de plataforma (lista de centros). */
  app.post("/support/end", { preHandler: app.authenticate }, async (request): Promise<LoginResponseDto> => {
    const input = parseOrThrow(endSupportInputSchema, request.body ?? {});
    const schoolId = request.auth.supportUntil ? request.auth.schoolId : null;
    if (!schoolId) throw badRequest("Esta sesión no está en modo soporte");
    const { user, platform } = await platformAccess(request.auth.userId);
    if (input.refreshToken) await tokens.revokeFamilyOf(input.refreshToken);
    return db.transaction(async (tx) => {
      await auditSupportEnded(tx, request, { userId: user.id, schoolId, how: "manual" });
      const { refreshTokenId: _, ...pair } = await tokens.issuePair(tx, { user, membership: platform });
      return { ...pair, user: toUserDto(user, platform) };
    });
  });
}
