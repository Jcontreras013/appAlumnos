import type { TokenSettings } from "./config";
import type { Db } from "./db/client";
import type { NativePushSender } from "./lib/fcm";
import type { FileStore } from "./lib/files";
import type { SigningKeys } from "./lib/keys";
import type { OidcClient } from "./lib/oidc";
import type { PushSender } from "./lib/push";
import type { TokenService } from "./lib/tokens";

export interface IdentityDeps {
  db: Db;
  keys: SigningKeys;
  tokens: TokenService;
  settings: TokenSettings & {
    loginRateLimitPerMinute: number;
    /** Exigir verificación en dos pasos a los cargos regionales y de la plataforma (por defecto, sí). */
    requireMfa?: boolean;
  };
  /** Avisos al celular; null si la instalación no tiene llaves VAPID. */
  push: PushSender | null;
  /** Avisos a la app de Android (Firebase); null si la instalación no tiene la cuenta de Firebase. */
  nativePush: NativePushSender | null;
  /** Dónde se guardan las fotos, videos y documentos de los mensajes. */
  files: FileStore;
  /** Entrar con Google o Microsoft; null si la instalación no configuró ninguno. */
  oidc: OidcClient | null;
  /** Llave entre servicios (recordatorios de pago de academic); null = rutas internas apagadas. */
  internalApiKey: string | null;
  /** Reloj (las pruebas lo fijan para revisar el horario de atención). */
  now: () => Date;
}
