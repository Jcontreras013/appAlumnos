import { conflict, notFound, parseOrThrow, unauthorized } from "@escolar/service-kit";
import {
  type LinkedAccountDto,
  type LoginResultDto,
  OIDC_PROVIDER_LABELS,
  type OidcProvider,
  type OidcProvidersDto,
  oidcCallbackInputSchema,
  oidcProviderSchema,
} from "@escolar/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { type User, userIdentities, users } from "../db/schema";
import type { IdentityDeps } from "../deps";
import { audit } from "../lib/audit";
import { type ExternalIdentity, identityFromClaims } from "../lib/oidc";
import { completeLogin, LOCK_MINUTES } from "./auth";

const providerParams = z.object({ provider: oidcProviderSchema });

const notLinked = (provider: OidcProvider) => {
  const label = OIDC_PROVIDER_LABELS[provider];
  return `Esta cuenta de ${label} no está conectada a CONECTA. Entra con tu usuario y contraseña y conéctala en «Mi cuenta» → «Entrar con ${label}».`;
};

/** Entrar con Google o Microsoft, y conectar o quitar esas cuentas desde «Mi cuenta». */
export async function oidcRoutes(app: FastifyInstance, { db, tokens, settings, oidc, now }: IdentityDeps) {
  /** Qué botones mostrar en la pantalla de entrada (ninguno si la instalación no los configuró). */
  app.get("/auth/oidc/providers", async (_request, reply): Promise<OidcProvidersDto> => {
    reply.header("cache-control", "public, max-age=300");
    return { providers: oidc?.providers() ?? [] };
  });

  /** El regreso de Google o Microsoft: qué cuenta es (o 401 si no se pudo comprobar). */
  async function verify(request: FastifyRequest, provider: OidcProvider): Promise<ExternalIdentity> {
    if (!oidc?.providers().some((p) => p.id === provider)) {
      throw notFound(`Entrar con ${OIDC_PROVIDER_LABELS[provider]} no está activado`);
    }
    const input = parseOrThrow(oidcCallbackInputSchema, request.body);
    try {
      const claims = await oidc.exchange(provider, input);
      return identityFromClaims(provider, claims, input.nonce);
    } catch (err) {
      request.log.warn({ err, provider }, "No se pudo comprobar la cuenta externa");
      throw unauthorized(
        `No se pudo comprobar tu cuenta de ${OIDC_PROVIDER_LABELS[provider]}. Vuelve a intentarlo.`,
      );
    }
  }

  async function linkedAccounts(userId: string): Promise<LinkedAccountDto[]> {
    const rows = await db
      .select()
      .from(userIdentities)
      .where(eq(userIdentities.userId, userId))
      .orderBy(asc(userIdentities.provider));
    return rows.map((r) => ({
      provider: r.provider as OidcProvider,
      email: r.email,
      linkedAt: r.createdAt.toISOString(),
      lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
    }));
  }

  app.post(
    "/auth/oidc/:provider/login",
    { config: { rateLimit: { max: settings.loginRateLimitPerMinute, timeWindow: "1 minute" } } },
    async (request): Promise<LoginResultDto> => {
      const { provider } = parseOrThrow(providerParams, request.params);
      const who = await verify(request, provider);

      // 1) La cuenta ya conectada; 2) si el proveedor responde por el correo, la cuenta con ese correo
      // (y queda conectada para la próxima vez).
      const [link] = await db
        .select()
        .from(userIdentities)
        .where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, who.subject)))
        .limit(1);
      let user: User | undefined;
      if (link) {
        [user] = await db.select().from(users).where(eq(users.id, link.userId)).limit(1);
      } else if (who.email && who.emailAuthoritative) {
        [user] = await db
          .select()
          .from(users)
          .where(and(eq(users.email, who.email), isNull(users.deletedAt)))
          .limit(1);
        if (user?.active) {
          // Si ya tenía otra cuenta del mismo proveedor conectada, esa se queda; igual entra.
          const [added] = await db
            .insert(userIdentities)
            .values({ userId: user.id, provider, subject: who.subject, email: who.email })
            .onConflictDoNothing()
            .returning({ id: userIdentities.id });
          if (added) {
            await audit(db, request, {
              action: "auth.oidc_linked",
              actorUserId: user.id,
              entityType: "user",
              entityId: user.id,
              data: { provider, automatic: true },
            });
          }
        }
      }

      if (!user?.active || user.deletedAt) {
        if (user) {
          await audit(db, request, {
            action: "auth.login_failed",
            actorUserId: user.id,
            entityType: "user",
            entityId: user.id,
            data: { reason: "inactive", via: provider },
          });
        }
        throw unauthorized(notLinked(provider));
      }
      if (user.lockedUntil && user.lockedUntil > now()) {
        throw unauthorized(
          `La cuenta está bloqueada ${LOCK_MINUTES} minutos por intentos fallidos. Vuelve a intentarlo después.`,
        );
      }
      await db
        .update(userIdentities)
        .set({ lastUsedAt: now(), ...(who.email ? { email: who.email } : {}) })
        .where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, who.subject)));
      return completeLogin(db, tokens, request, user, provider);
    },
  );

  /** Conectar la cuenta de Google o Microsoft con la que se acaba de entrar en su página. */
  app.post(
    "/auth/oidc/:provider/link",
    { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request): Promise<LinkedAccountDto[]> => {
      const { provider } = parseOrThrow(providerParams, request.params);
      const userId = request.auth.userId;
      const who = await verify(request, provider);
      const label = OIDC_PROVIDER_LABELS[provider];
      const [taken] = await db
        .select()
        .from(userIdentities)
        .where(and(eq(userIdentities.provider, provider), eq(userIdentities.subject, who.subject)))
        .limit(1);
      if (taken && taken.userId !== userId) {
        throw conflict(`Esa cuenta de ${label} ya está conectada a otra persona en CONECTA.`);
      }
      if (!taken) {
        const [mine] = await db
          .select({ id: userIdentities.id })
          .from(userIdentities)
          .where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, provider)))
          .limit(1);
        if (mine) {
          throw conflict(`Ya tienes una cuenta de ${label} conectada. Quítala primero para conectar otra.`);
        }
        await db.transaction(async (tx) => {
          await tx
            .insert(userIdentities)
            .values({ userId, provider, subject: who.subject, email: who.email });
          await audit(tx, request, {
            action: "auth.oidc_linked",
            actorUserId: userId,
            entityType: "user",
            entityId: userId,
            data: { provider },
          });
        });
      }
      return linkedAccounts(userId);
    },
  );

  app.get(
    "/auth/linked-accounts",
    { preHandler: app.authenticate },
    async (request): Promise<LinkedAccountDto[]> => linkedAccounts(request.auth.userId),
  );

  app.delete(
    "/auth/linked-accounts/:provider",
    { preHandler: app.authenticate },
    async (request): Promise<LinkedAccountDto[]> => {
      const { provider } = parseOrThrow(providerParams, request.params);
      const userId = request.auth.userId;
      await db.transaction(async (tx) => {
        const removed = await tx
          .delete(userIdentities)
          .where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, provider)))
          .returning({ id: userIdentities.id });
        if (removed.length > 0) {
          await audit(tx, request, {
            action: "auth.oidc_unlinked",
            actorUserId: userId,
            entityType: "user",
            entityId: userId,
            data: { provider },
          });
        }
      });
      return linkedAccounts(userId);
    },
  );
}
