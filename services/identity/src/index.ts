import { buildApp } from "./app";
import { loadConfig } from "./config";
import { createDb, runMigrations } from "./db/client";
import { fcmSender } from "./lib/fcm";
import { DEFAULT_FILES_DIR, localFileStore, s3FileStore } from "./lib/files";
import { loadSigningKeys } from "./lib/keys";
import { sendPendingNotices } from "./lib/messages";
import { sendWeeklyDigests } from "./lib/notices";
import { createOidcClient, oidcProvidersFromEnv } from "./lib/oidc";
import { webPushSender } from "./lib/push";
import { assignMissingStaffUsernames } from "./lib/usernames";

const config = loadConfig();

if (config.runMigrationsOnStart) {
  await runMigrations(config.databaseUrl);
}

const { db, pool } = createDb(config.databaseUrl);
// El personal que ya tenía cuenta recibe su usuario automático (una sola vez).
const named = await assignMissingStaffUsernames(db).catch((err) => {
  console.error("No se pudieron asignar los usuarios del personal", err);
  return 0;
});
if (named) console.log(`Usuarios asignados al personal: ${named}`);
const keys = await loadSigningKeys({
  keyId: config.jwtKeyId,
  privateKeyPem: config.jwtPrivateKeyPem,
  publicKeyPem: config.jwtPublicKeyPem,
});
const push = config.vapid ? webPushSender(config.vapid) : null;
const nativePush = config.fcm ? fcmSender(config.fcm) : null;
const files =
  config.files.kind === "s3"
    ? s3FileStore(config.files.bucket)
    : localFileStore(config.files.dir ?? DEFAULT_FILES_DIR);
// Entrar con Google o Microsoft: solo los que tengan GOOGLE_CLIENT_ID/SECRET o MICROSOFT_CLIENT_ID/SECRET.
const oidc = createOidcClient(oidcProvidersFromEnv());
const app = await buildApp({
  db,
  keys,
  settings: config,
  push,
  nativePush,
  files,
  oidc,
  internalApiKey: config.internalApiKey,
});
app.log.info({ providers: oidc?.providers().map((p) => p.id) ?? [] }, "Entrar con Google o Microsoft");
app.log.info(
  config.files.kind === "s3"
    ? { bucket: config.files.bucket }
    : { dir: config.files.dir ?? DEFAULT_FILES_DIR },
  "Adjuntos de los mensajes",
);

// Avisos de los mensajes que llegaron fuera del horario de atención: se revisa cada 5 minutos y se
// manda al empezar la jornada.
const notices =
  push || nativePush
    ? setInterval(
        () => {
          sendPendingNotices(db, { web: push, native: nativePush }, new Date()).catch((err) =>
            app.log.error({ err }, "No se enviaron los avisos pendientes de mensajes"),
          );
          // Los viernes en la tarde: el resumen de la semana a las familias.
          sendWeeklyDigests(db, { web: push, native: nativePush }, new Date()).catch((err) =>
            app.log.error({ err }, "No se envió el resumen semanal"),
          );
        },
        5 * 60 * 1000,
      )
    : null;

// Apagado ordenado: ECS manda SIGTERM antes de matar la tarea en cada despliegue.
let closing = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    if (notices) clearInterval(notices);
    app.log.info({ signal }, "Cerrando el servicio");
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.port, host: "0.0.0.0" });
