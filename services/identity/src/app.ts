import { authPlugin, createAccessTokenVerifier, createService } from "@escolar/service-kit";
import rateLimit from "@fastify/rate-limit";
import type { FastifyServerOptions } from "fastify";
import type { TokenSettings } from "./config";
import { type Db, ping } from "./db/client";
import type { IdentityDeps } from "./deps";
import type { NativePushSender } from "./lib/fcm";
import { DEFAULT_FILES_DIR, type FileStore, localFileStore } from "./lib/files";
import type { SigningKeys } from "./lib/keys";
import type { OidcClient } from "./lib/oidc";
import type { PushSender } from "./lib/push";
import { TokenService } from "./lib/tokens";
import { accountRoutes } from "./routes/accounts";
import { activityRoutes } from "./routes/activity";
import { auditLogRoutes } from "./routes/audit-log";
import { authRoutes } from "./routes/auth";
import { familyRoutes } from "./routes/family";
import { logoRoutes } from "./routes/logo";
import { messageRoutes } from "./routes/messages";
import { oidcRoutes } from "./routes/oidc";
import { onboardingRoutes } from "./routes/onboarding";
import { platformRoutes } from "./routes/platform";
import { regionRoutes, transferTargetRoutes } from "./routes/regions";
import { schoolRoutes } from "./routes/schools";
import { supportRoutes } from "./routes/support";
import { userRoutes } from "./routes/users";

export interface BuildAppOptions {
  db: Db;
  keys: SigningKeys;
  settings: TokenSettings & {
    loginRateLimitPerMinute: number;
    /** Exigir verificación en dos pasos a los cargos regionales y de la plataforma (por defecto, sí). */
    requireMfa?: boolean;
  };
  logger?: FastifyServerOptions["logger"];
  /** Avisos al celular de los mensajes (sin llaves VAPID no hay avisos, pero los mensajes funcionan). */
  push?: PushSender | null;
  /** Avisos a la app de Android por Firebase (sin la cuenta de Firebase, la app no avisa). */
  nativePush?: NativePushSender | null;
  /** Fotos, videos y documentos de los mensajes (por defecto, una carpeta local). */
  files?: FileStore;
  /** Entrar con Google o Microsoft (sin él, solo con usuario y contraseña). */
  oidc?: OidcClient | null;
  /** Llave entre servicios (INTERNAL_API_KEY); sin ella, las rutas internas no existen. */
  internalApiKey?: string | null;
  now?: () => Date;
}

export async function buildApp({
  db,
  keys,
  settings,
  logger,
  push = null,
  nativePush = null,
  files,
  oidc = null,
  internalApiKey = null,
  now,
}: BuildAppOptions) {
  const app = await createService({ name: "identity", logger, readiness: () => ping(db) });

  await app.register(rateLimit, { global: false });
  await app.register(authPlugin, {
    verifier: await createAccessTokenVerifier({ publicKey: keys.publicKey }),
  });

  const deps: IdentityDeps = {
    db,
    keys,
    settings,
    tokens: new TokenService(db, keys, settings),
    push,
    nativePush,
    files: files ?? localFileStore(DEFAULT_FILES_DIR),
    oidc,
    internalApiKey,
    now: now ?? (() => new Date()),
  };
  await app.register(async (scope) => {
    await authRoutes(scope, deps);
    await oidcRoutes(scope, deps);
    await schoolRoutes(scope, deps);
    await userRoutes(scope, deps);
    await logoRoutes(scope, deps);
    await regionRoutes(scope, deps);
    await transferTargetRoutes(scope, deps);
    await familyRoutes(scope, deps);
    await onboardingRoutes(scope, deps);
    await accountRoutes(scope, deps);
    await activityRoutes(scope, deps);
    await auditLogRoutes(scope, deps);
    await messageRoutes(scope, deps);
    await supportRoutes(scope, deps);
    await platformRoutes(scope, deps);
  });

  return app;
}
