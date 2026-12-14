import { createHash, randomBytes } from "node:crypto";
import { badRequest, conflict, forbidden, notFound, parseOrThrow, unauthorized } from "@escolar/service-kit";
import {
  changePasswordInputSchema,
  formatNationalId,
  type LoginResponseDto,
  type LoginResultDto,
  loginIdentifier,
  loginInputSchema,
  type MeResponseDto,
  type MfaEnabledDto,
  type MfaSetupDto,
  mfaCodeInputSchema,
  mfaLoginInputSchema,
  refreshInputSchema,
  requiresMfa,
  switchMembershipInputSchema,
  type TokenPairDto,
} from "@escolar/shared";
import { and, eq, gt, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Db, Tx } from "../db/client";
import { schools, type User, users } from "../db/schema";
import type { IdentityDeps } from "../deps";
import { type ResolvedMembership, usableMemberships } from "../lib/access";
import { audit } from "../lib/audit";
import { publicJwks } from "../lib/keys";
import { hashPassword, verifyPassword } from "../lib/passwords";
import type { TokenService } from "../lib/tokens";
import { hashRecoveryCode, newRecoveryCodes, newTotpSecret, otpauthUrl, verifyTotp } from "../lib/totp";
import { loginWhere, toSchoolDto, toUserDto } from "../lib/users";
import { auditSupportEnded } from "./support";

/** Intentos fallidos seguidos antes de bloquear la cuenta, y por cuánto tiempo. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

const INVALID_CREDENTIALS = `Usuario o contraseña incorrectos. Después de ${MAX_FAILED_LOGINS} intentos fallidos la cuenta se bloquea ${LOCK_MINUTES} minutos.`;

/** Abre una sesión con un acceso concreto y lo recuerda para el próximo inicio de sesión. */
async function openSession(
  tx: Tx,
  tokens: TokenService,
  request: FastifyRequest,
  user: User,
  chosen: ResolvedMembership,
  action: string,
  data?: Record<string, unknown>,
): Promise<LoginResponseDto> {
  const { refreshTokenId: _, ...pair } = await tokens.issuePair(tx, { user, membership: chosen.membership });
  await tx.update(users).set({ lastMembershipId: chosen.membership.id }).where(eq(users.id, user.id));
  await audit(tx, request, {
    action,
    schoolId: chosen.membership.schoolId,
    actorUserId: user.id,
    entityType: "membership",
    entityId: chosen.membership.id,
    data,
  });
  return { ...pair, user: toUserDto(user, chosen.membership) };
}

/** El desafío del segundo paso dura 5 minutos. */
const MFA_CHALLENGE_MINUTES = 5;
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Un intento fallido (contraseña o código): suma al contador y, al llegar al límite, bloquea la
 * cuenta. En SQL para que dos intentos al mismo tiempo no se salten el límite.
 */
async function registerFailure(db: Db, request: FastifyRequest, user: User, reason: string) {
  const [after] = await db
    .update(users)
    .set({
      failedLogins: sql`case when ${users.failedLogins} + 1 >= ${MAX_FAILED_LOGINS} then 0 else ${users.failedLogins} + 1 end`,
      lockedUntil: sql`case when ${users.failedLogins} + 1 >= ${MAX_FAILED_LOGINS} then now() + make_interval(mins => ${LOCK_MINUTES}) else null end`,
    })
    .where(eq(users.id, user.id))
    .returning({ lockedUntil: users.lockedUntil });
  if (after?.lockedUntil) {
    await audit(db, request, {
      action: "auth.locked",
      actorUserId: user.id,
      entityType: "user",
      entityId: user.id,
    });
  }
  await audit(db, request, {
    action: "auth.login_failed",
    actorUserId: user.id,
    entityType: "user",
    entityId: user.id,
    data: { reason },
  });
}

/**
 * La persona ya probó quién es (contraseña, o su cuenta de Google o Microsoft): entra al último centro
 * que usó o, si tiene la verificación en dos pasos, recibe el desafío para el código.
 */
export async function completeLogin(
  db: Db,
  tokens: TokenService,
  request: FastifyRequest,
  user: User,
  via?: string,
): Promise<LoginResultDto> {
  const options = await usableMemberships(db, user.id);
  if (options.length === 0) {
    throw forbidden("Tu cuenta no tiene acceso activo a ningún centro. Comunícate con la dirección.");
  }

  // Con verificación en dos pasos: todavía no hay sesión, solo un desafío para el código.
  if (user.totpEnabledAt && user.totpSecret) {
    const challenge = randomBytes(32).toString("base64url");
    await db
      .update(users)
      .set({
        failedLogins: 0,
        lockedUntil: null,
        mfaChallengeHash: sha256(challenge),
        mfaChallengeExpiresAt: new Date(Date.now() + MFA_CHALLENGE_MINUTES * 60_000),
      })
      .where(eq(users.id, user.id));
    return { mfaRequired: true, challenge };
  }

  await db
    .update(users)
    .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() })
    .where(eq(users.id, user.id));
  // Se entra directo al último centro usado; desde el panel se puede cambiar.
  const chosen = options.find((o) => o.membership.id === user.lastMembershipId) ?? options[0];
  if (!chosen) throw forbidden();
  return db.transaction((tx) =>
    openSession(tx, tokens, request, user, chosen, "auth.login", via ? { via } : undefined),
  );
}

/** Con qué entra la persona (para la app de autenticación). */
const loginOf = (user: User) => user.email ?? (user.nationalId ? formatNationalId(user.nationalId) : user.id);

export async function authRoutes(app: FastifyInstance, { db, keys, tokens, settings }: IdentityDeps) {
  const jwks = await publicJwks(keys);
  app.get("/.well-known/jwks.json", async (_request, reply) => {
    reply.header("cache-control", "public, max-age=300");
    return jwks;
  });

  app.post(
    "/auth/login",
    { config: { rateLimit: { max: settings.loginRateLimitPerMinute, timeWindow: "1 minute" } } },
    async (request): Promise<LoginResultDto> => {
      const input = parseOrThrow(loginInputSchema, request.body);
      const id = loginIdentifier(input.email);
      const [user] = await db.select().from(users).where(loginWhere(id)).limit(1);
      // Cuenta bloqueada por intentos fallidos: ni se mira la contraseña (pero se tarda lo mismo).
      const locked = Boolean(user?.lockedUntil && user.lockedUntil > new Date());
      const passwordOk = locked
        ? await verifyPassword(null, input.password)
        : await verifyPassword(user?.passwordHash ?? null, input.password);

      // El mismo mensaje para "no existe", "contraseña incorrecta", "bloqueada" y "desactivado":
      // la pantalla de login no debe servir para averiguar qué correos o identidades están registrados.
      if (!user || !passwordOk || !user.active) {
        if (user) {
          if (!locked && !passwordOk) {
            await registerFailure(db, request, user, "bad_password");
          } else {
            await audit(db, request, {
              action: "auth.login_failed",
              actorUserId: user.id,
              entityType: "user",
              entityId: user.id,
              data: { reason: locked ? "locked" : "inactive" },
            });
          }
        } else {
          // Solo el inicio de lo que escribió: puede ser la identidad o el correo de una persona real.
          request.log.warn(
            { login: `${input.email.slice(0, 4)}…` },
            "Intento de login con un usuario no registrado",
          );
        }
        throw unauthorized(INVALID_CREDENTIALS);
      }

      return completeLogin(db, tokens, request, user);
    },
  );

  /**
   * Segundo paso: el código de 6 dígitos de la app o un código de recuperación. Los fallos cuentan
   * para el mismo bloqueo que la contraseña (5 intentos, 15 minutos).
   */
  app.post(
    "/auth/login/mfa",
    { config: { rateLimit: { max: settings.loginRateLimitPerMinute, timeWindow: "1 minute" } } },
    async (request): Promise<LoginResponseDto> => {
      const input = parseOrThrow(mfaLoginInputSchema, request.body);
      const [user] = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.mfaChallengeHash, sha256(input.challenge)),
            gt(users.mfaChallengeExpiresAt, new Date()),
          ),
        )
        .limit(1);
      if (!user?.totpSecret || !user.active) {
        throw unauthorized("La verificación venció. Vuelve a escribir tu usuario y contraseña.");
      }
      if (user.lockedUntil && user.lockedUntil > new Date()) throw unauthorized(INVALID_CREDENTIALS);

      const step = verifyTotp(user.totpSecret, input.code, new Date(), user.totpLastStep);
      const recoveryHash = step === null ? hashRecoveryCode(input.code) : null;
      const usedRecovery = recoveryHash !== null && user.recoveryCodeHashes.includes(recoveryHash);
      if (step === null && !usedRecovery) {
        await registerFailure(db, request, user, "bad_mfa_code");
        throw unauthorized(
          "Código incorrecto. Revisa que sea el de esta cuenta y que la hora del teléfono esté bien.",
        );
      }

      const options = await usableMemberships(db, user.id);
      const chosen = options.find((o) => o.membership.id === user.lastMembershipId) ?? options[0];
      if (!chosen)
        throw forbidden("Tu cuenta no tiene acceso activo a ningún centro. Comunícate con la dirección.");
      return db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            failedLogins: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
            mfaChallengeHash: null,
            mfaChallengeExpiresAt: null,
            ...(step !== null ? { totpLastStep: step } : {}),
            ...(usedRecovery
              ? { recoveryCodeHashes: user.recoveryCodeHashes.filter((h) => h !== recoveryHash) }
              : {}),
          })
          .where(eq(users.id, user.id));
        if (usedRecovery) {
          await audit(tx, request, {
            action: "auth.mfa_recovery_used",
            actorUserId: user.id,
            entityType: "user",
            entityId: user.id,
            data: { left: user.recoveryCodeHashes.length - 1 },
          });
        }
        return openSession(tx, tokens, request, user, chosen, "auth.login");
      });
    },
  );

  /** Empezar a configurar la verificación en dos pasos: clave nueva y enlace para el código QR. */
  app.post("/auth/mfa/setup", { preHandler: app.authenticate }, async (request): Promise<MfaSetupDto> => {
    const [user] = await db.select().from(users).where(eq(users.id, request.auth.userId));
    if (!user?.active) throw unauthorized();
    if (user.totpEnabledAt) throw conflict("Ya tienes activada la verificación en dos pasos");
    const secret = newTotpSecret();
    await db.update(users).set({ totpPendingSecret: secret }).where(eq(users.id, user.id));
    return { secret, otpauthUrl: otpauthUrl(secret, loginOf(user)) };
  });

  /** Activarla con el primer código que muestra la app: así se comprueba que quedó bien configurada. */
  app.post("/auth/mfa/enable", { preHandler: app.authenticate }, async (request): Promise<MfaEnabledDto> => {
    const { code } = parseOrThrow(mfaCodeInputSchema, request.body);
    const [user] = await db.select().from(users).where(eq(users.id, request.auth.userId));
    if (!user?.active) throw unauthorized();
    if (user.totpEnabledAt) throw conflict("Ya tienes activada la verificación en dos pasos");
    if (!user.totpPendingSecret) throw badRequest("Primero escanea el código QR");
    const step = verifyTotp(user.totpPendingSecret, code, new Date());
    if (step === null) {
      throw badRequest(
        "El código no coincide. Revisa que la hora del teléfono esté en automático e intenta de nuevo.",
      );
    }
    const recoveryCodes = newRecoveryCodes();
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          totpSecret: user.totpPendingSecret,
          totpPendingSecret: null,
          totpEnabledAt: new Date(),
          totpLastStep: step,
          recoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
        })
        .where(eq(users.id, user.id));
      await audit(tx, request, {
        action: "auth.mfa_enabled",
        actorUserId: user.id,
        entityType: "user",
        entityId: user.id,
      });
    });
    return { recoveryCodes };
  });

  /** Cambiar la contraseña propia (obligatorio la primera vez si el centro entregó una temporal). */
  app.post(
    "/auth/password",
    { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const input = parseOrThrow(changePasswordInputSchema, request.body);
      const [user] = await db.select().from(users).where(eq(users.id, request.auth.userId));
      if (!user?.active) throw unauthorized();
      if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
        throw forbidden("La contraseña actual no es correcta");
      }
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            passwordHash: await hashPassword(input.newPassword),
            mustChangePassword: false,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
        await audit(tx, request, {
          action: "auth.password_changed",
          actorUserId: user.id,
          entityType: "user",
          entityId: user.id,
        });
      });
      return reply.status(204).send();
    },
  );

  /** Cambiar de centro (o de rol) sin volver a escribir la contraseña. */
  app.post("/auth/switch", { preHandler: app.authenticate }, async (request): Promise<LoginResponseDto> => {
    const input = parseOrThrow(switchMembershipInputSchema, request.body);
    const [user] = await db.select().from(users).where(eq(users.id, request.auth.userId));
    if (!user?.active) throw unauthorized();
    const target = (await usableMemberships(db, user.id)).find((o) => o.membership.id === input.membershipId);
    if (!target) throw notFound("No tienes ese acceso o está desactivado");
    const revoked = input.refreshToken ? await tokens.revokeFamilyOf(input.refreshToken) : null;
    return db.transaction(async (tx) => {
      if (revoked?.supportSchoolId) {
        await auditSupportEnded(tx, request, {
          userId: user.id,
          schoolId: revoked.supportSchoolId,
          how: "switch",
        });
      }
      return openSession(tx, tokens, request, user, target, "auth.switch");
    });
  });

  app.post(
    "/auth/refresh",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (request): Promise<TokenPairDto> => {
      const { refreshToken } = parseOrThrow(refreshInputSchema, request.body);
      const result = await tokens.rotate(refreshToken);

      if (result.kind === "reuse_detected") {
        request.log.warn({ userId: result.userId }, "Reuso de refresh token: sesión revocada");
        await audit(db, request, {
          action: "auth.refresh_reuse_detected",
          schoolId: result.schoolId,
          actorUserId: result.userId,
          entityType: "session",
          entityId: result.familyId,
        });
        throw unauthorized();
      }
      if (result.kind === "idle") {
        await audit(db, request, {
          action: "auth.session_idle",
          schoolId: result.schoolId,
          actorUserId: result.userId,
        });
        if (result.supportSchoolId) {
          await auditSupportEnded(db, request, {
            userId: result.userId,
            schoolId: result.supportSchoolId,
            how: "idle",
          });
        }
        throw unauthorized("La sesión se cerró por inactividad. Vuelve a entrar.");
      }
      if (result.kind === "invalid") throw unauthorized();
      if (result.supportEnded) {
        await auditSupportEnded(db, request, {
          userId: result.user.id,
          schoolId: result.supportEnded,
          how: "expired",
        });
      }
      return result.pair;
    },
  );

  app.post("/auth/logout", async (request, reply) => {
    const parsed = refreshInputSchema.safeParse(request.body);
    if (parsed.success) {
      const revoked = await tokens.revokeFamilyOf(parsed.data.refreshToken);
      if (revoked) {
        await audit(db, request, { action: "auth.logout", actorUserId: revoked.userId });
        if (revoked.supportSchoolId) {
          await auditSupportEnded(db, request, {
            userId: revoked.userId,
            schoolId: revoked.supportSchoolId,
            how: "logout",
          });
        }
      }
    }
    // Siempre 204: cerrar sesión es idempotente y no revela si el token existía.
    return reply.status(204).send();
  });

  app.get("/me", { preHandler: app.authenticate }, async (request): Promise<MeResponseDto> => {
    const [user] = await db.select().from(users).where(eq(users.id, request.auth.userId));
    if (!user?.active) throw unauthorized();
    const options = await usableMemberships(db, user.id);
    const enabled = Boolean(user.totpEnabledAt);
    const mfa = {
      enabled,
      setupRequired:
        settings.requireMfa !== false && !enabled && requiresMfa(options.map((o) => o.membership.role)),
      recoveryCodesLeft: user.recoveryCodeHashes.length,
    };
    const { role, schoolId, districtId, departmentId, supportUntil } = request.auth;

    // Modo soporte: la persona es de la plataforma y trabaja en el centro como la dirección.
    if (supportUntil && schoolId) {
      const platform = options.find((o) => o.membership.role === "superadmin");
      const [school] = await db.select().from(schools).where(eq(schools.id, schoolId));
      if (!platform || !school?.active) throw unauthorized("El modo soporte ya no está disponible");
      const membership = { ...platform.membership, role: "admin" as const, schoolId };
      return {
        user: toUserDto(user, membership),
        school: toSchoolDto(school),
        current: {
          ...platform.dto,
          role: "admin",
          scopeType: "centro",
          scopeId: school.id,
          scopeName: school.name,
          schoolLogoVersion: school.logoUpdatedAt ? school.logoUpdatedAt.getTime() : null,
        },
        memberships: options.map((o) => o.dto),
        mfa,
        support: { until: new Date(supportUntil * 1000).toISOString() },
      };
    }

    // El acceso de esta sesión es el que coincide con el token (rol + ámbito).
    const current = options.find(
      (o) =>
        o.membership.role === role &&
        o.membership.schoolId === schoolId &&
        o.membership.districtId === districtId &&
        o.membership.departmentId === departmentId,
    );
    if (!current) throw unauthorized("Ese acceso ya no está activo");
    const [school] = schoolId ? await db.select().from(schools).where(eq(schools.id, schoolId)) : [];
    return {
      user: toUserDto(user, current.membership),
      school: school ? toSchoolDto(school) : null,
      current: current.dto,
      memberships: options.map((o) => o.dto),
      mfa,
      support: null,
    };
  });
}
