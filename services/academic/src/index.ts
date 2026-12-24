import { defaultFilesDir, localFileStore, s3FileStore } from "@escolar/service-kit";
import { isPaymentReminderTime, todayInHonduras } from "@escolar/shared";
import { buildApp } from "./app";
import type { PlanAssistantConfig } from "./config";
import { loadConfig } from "./config";
import { createDb, runMigrations } from "./db/client";
import { claudeJsonModel, geminiJsonModel, groqJsonModel, type JsonModel } from "./lib/ai-models";
import { type ForumAssistant, jsonForumAssistant } from "./lib/forum-assistant";
import { httpIdentityClient } from "./lib/identity-client";
import { httpInternalNotifier, runPaymentReminders } from "./lib/payment-reminders";
import { causeChain, claudePlanDrafter, fallbackPlanDrafter, type PlanDrafter } from "./lib/plan-assistant";
import { geminiPlanDrafter } from "./lib/plan-assistant-gemini";
import { groqPlanDrafter } from "./lib/plan-assistant-groq";
import { jsonQuizAssistant, type QuizAssistant } from "./lib/quiz-assistant";
import { jsonReportAssistant, type ReportAssistant } from "./lib/report-assistant";

const config = loadConfig();

if (config.runMigrationsOnStart) {
  await runMigrations(config.databaseUrl);
}

const { db, pool } = createDb(config.databaseUrl);
const assistant = config.planAssistant;
const drafterFor = (settings: PlanAssistantConfig): PlanDrafter =>
  settings.provider === "gemini"
    ? geminiPlanDrafter({ apiKey: settings.apiKey, model: settings.model })
    : settings.provider === "groq"
      ? groqPlanDrafter({ apiKey: settings.apiKey, model: settings.model })
      : claudePlanDrafter();
const planDrafter: PlanDrafter | null = !assistant
  ? null
  : fallbackPlanDrafter(
      [assistant, ...config.planAssistantBackups].map((s) => ({ name: s.provider, drafter: drafterFor(s) })),
      {
        onFallback: (from, to, err) =>
          app.log.warn(
            { from, to, detail: causeChain(err instanceof Error ? (err.cause ?? err) : err) },
            "El asistente principal falló; se usa el de respaldo",
          ),
      },
    );
// El de exámenes usa los mismos proveedores, en el mismo orden.
const modelFor = (settings: PlanAssistantConfig): JsonModel =>
  settings.provider === "gemini"
    ? geminiJsonModel({ apiKey: settings.apiKey, model: settings.model })
    : settings.provider === "groq"
      ? groqJsonModel({ apiKey: settings.apiKey, model: settings.model })
      : claudeJsonModel();
const quizAssistant: QuizAssistant | null = !assistant
  ? null
  : jsonQuizAssistant(
      [assistant, ...config.planAssistantBackups].map((s) => ({ name: s.provider, model: modelFor(s) })),
      {
        onFallback: (from, to, err) =>
          app.log.warn(
            { from, to, detail: causeChain(err instanceof Error ? (err.cause ?? err) : err) },
            "El asistente de exámenes principal falló; se usa el de respaldo",
          ),
      },
    );
const forumAssistant: ForumAssistant | null = !assistant
  ? null
  : jsonForumAssistant(
      [assistant, ...config.planAssistantBackups].map((s) => ({ name: s.provider, model: modelFor(s) })),
      {
        onFallback: (from, to, err) =>
          app.log.warn(
            { from, to, detail: causeChain(err instanceof Error ? (err.cause ?? err) : err) },
            "El asistente del foro principal falló; se usa el de respaldo",
          ),
      },
    );
const reportAssistant: ReportAssistant | null = !assistant
  ? null
  : jsonReportAssistant(
      [assistant, ...config.planAssistantBackups].map((s) => ({ name: s.provider, model: modelFor(s) })),
      {
        onFallback: (from, to, err) =>
          app.log.warn(
            { from, to, detail: causeChain(err instanceof Error ? (err.cause ?? err) : err) },
            "El asistente de observaciones principal falló; se usa el de respaldo",
          ),
      },
    );
const files =
  config.files.kind === "s3"
    ? s3FileStore(config.files.bucket)
    : localFileStore(config.files.dir ?? defaultFilesDir(".biblioteca"));
const app = await buildApp({
  db,
  files,
  identity: httpIdentityClient(config.identityUrl, config.internalApiKey),
  identityUrl: config.identityUrl,
  planDrafter,
  quizAssistant,
  forumAssistant,
  reportAssistant,
  paymentsKey: config.paymentsKey,
});
if (assistant) {
  app.log.info(
    {
      provider: assistant.provider,
      model: assistant.provider === "claude" ? undefined : assistant.model,
      backups: config.planAssistantBackups.map((b) => b.provider),
    },
    "Asistente de planificación activo",
  );
} else if (config.planAssistantWarning) {
  app.log.warn(config.planAssistantWarning);
}

// Recordatorios de pago automáticos: se revisa cada 5 minutos, solo de 9:00 a 19:00 (hora de Honduras).
// Cada cargo se reclama una sola vez por etapa, así que las vueltas siguientes del día no repiten nada.
const internalKey = config.internalApiKey;
const reminders = internalKey
  ? setInterval(
      () => {
        const now = new Date();
        if (!isPaymentReminderTime(now)) return;
        runPaymentReminders(db, httpInternalNotifier(config.identityUrl, internalKey), todayInHonduras(now))
          .then((sent) => {
            if (sent.students > 0) app.log.info(sent, "Recordatorios de pago enviados");
          })
          .catch((err) => app.log.error({ err }, "No se enviaron los recordatorios de pago"));
      },
      5 * 60 * 1000,
    )
  : null;
if (!internalKey) app.log.warn("Sin INTERNAL_API_KEY: los recordatorios de pago automáticos están apagados.");

// Apagado ordenado: ECS manda SIGTERM antes de matar la tarea en cada despliegue.
let closing = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, "Cerrando el servicio");
    if (reminders) clearInterval(reminders);
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.port, host: "0.0.0.0" });
