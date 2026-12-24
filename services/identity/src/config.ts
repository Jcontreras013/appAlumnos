import { databaseUrlFromEnv, intEnv, internalKeyFromEnv, optionalEnv, pemEnv } from "@escolar/service-kit";
import { type FcmServiceAccount, parseServiceAccount } from "./lib/fcm";

export interface TokenSettings {
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  /**
   * Ventana en la que un refresh token recién rotado todavía se acepta. Cubre el caso normal de
   * varias peticiones paralelas del navegador refrescando a la vez; fuera de esta ventana, reusar
   * un token rotado se trata como robo y se revoca toda la sesión.
   */
  refreshReuseGraceSeconds: number;
  /**
   * Inactividad máxima del personal: si su sesión no se renovó en este tiempo (pestaña cerrada,
   * computadora apagada), hay que volver a entrar. 0 = sin límite. Las familias y los alumnos no
   * tienen este límite (usan la app en su propio teléfono).
   */
  idleTimeoutSeconds: number;
}

export interface IdentityConfig extends TokenSettings {
  port: number;
  databaseUrl: string;
  runMigrationsOnStart: boolean;
  loginRateLimitPerMinute: number;
  /** REQUIRE_MFA=false solo en demos: la verificación en dos pasos queda opcional para todos. */
  requireMfa: boolean;
  jwtKeyId: string;
  jwtPrivateKeyPem: string;
  jwtPublicKeyPem: string;
  /** Llaves de los avisos al celular (Web Push). Sin ellas los mensajes funcionan, sin avisos. */
  vapid: { publicKey: string; privateKey: string; subject: string } | null;
  /** Cuenta de servicio de Firebase (avisos a la app de Android); null sin FCM_SERVICE_ACCOUNT. */
  fcm: FcmServiceAccount | null;
  /**
   * Fotos, videos y documentos de los mensajes: FILES_BUCKET (S3, en AWS) o FILES_DIR (una carpeta,
   * en la demo). Sin ninguna, la carpeta `.adjuntos` junto al servicio.
   */
  files: { kind: "s3"; bucket: string } | { kind: "local"; dir: string | null };
  /**
   * Llave entre servicios (INTERNAL_API_KEY): academic la usa para los recordatorios de pago y para las
   * cuentas que entregan los maestros.
   */
  internalApiKey: string | null;
}

export const DEFAULT_TOKEN_SETTINGS: TokenSettings = {
  accessTokenTtlSeconds: 15 * 60,
  refreshTokenTtlSeconds: 30 * 24 * 60 * 60,
  refreshReuseGraceSeconds: 30,
  idleTimeoutSeconds: 30 * 60,
};

export function loadConfig(): IdentityConfig {
  return {
    port: intEnv("PORT", 3001),
    databaseUrl: databaseUrlFromEnv(),
    runMigrationsOnStart: optionalEnv("RUN_MIGRATIONS", "true") === "true",
    loginRateLimitPerMinute: intEnv("LOGIN_RATE_LIMIT_PER_MINUTE", 10),
    requireMfa: optionalEnv("REQUIRE_MFA", "true") !== "false",
    accessTokenTtlSeconds: intEnv("ACCESS_TOKEN_TTL_SECONDS", DEFAULT_TOKEN_SETTINGS.accessTokenTtlSeconds),
    refreshTokenTtlSeconds: intEnv(
      "REFRESH_TOKEN_TTL_SECONDS",
      DEFAULT_TOKEN_SETTINGS.refreshTokenTtlSeconds,
    ),
    refreshReuseGraceSeconds: intEnv(
      "REFRESH_REUSE_GRACE_SECONDS",
      DEFAULT_TOKEN_SETTINGS.refreshReuseGraceSeconds,
    ),
    idleTimeoutSeconds: intEnv("SESSION_IDLE_MINUTES", DEFAULT_TOKEN_SETTINGS.idleTimeoutSeconds / 60) * 60,
    jwtKeyId: optionalEnv("JWT_KEY_ID", "identity-1"),
    jwtPrivateKeyPem: pemEnv("JWT_PRIVATE_KEY"),
    jwtPublicKeyPem: pemEnv("JWT_PUBLIC_KEY"),
    vapid: vapidFromEnv(),
    fcm: process.env.FCM_SERVICE_ACCOUNT?.trim()
      ? parseServiceAccount(process.env.FCM_SERVICE_ACCOUNT)
      : null,
    files: process.env.FILES_BUCKET?.trim()
      ? { kind: "s3", bucket: process.env.FILES_BUCKET.trim() }
      : { kind: "local", dir: process.env.FILES_DIR?.trim() || null },
    internalApiKey: internalKeyFromEnv(),
  };
}

function vapidFromEnv(): IdentityConfig["vapid"] {
  const publicKey = optionalEnv("VAPID_PUBLIC_KEY", "");
  const privateKey = optionalEnv("VAPID_PRIVATE_KEY", "");
  const subject = optionalEnv("VAPID_SUBJECT", "");
  if (!publicKey && !privateKey) return null;
  if (!publicKey || !privateKey || !/^(mailto:|https:\/\/)/.test(subject)) {
    throw new Error(
      "Avisos al celular: faltan VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT (mailto:… o https://…). Genéralas con `pnpm push:keys`.",
    );
  }
  return { publicKey, privateKey, subject };
}
