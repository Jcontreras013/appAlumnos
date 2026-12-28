import {
  type AccessTokenVerifier,
  authPlugin,
  createAccessTokenVerifier,
  createService,
  defaultFilesDir,
  type FileStore,
  localFileStore,
} from "@escolar/service-kit";
import { todayInHonduras } from "@escolar/shared";
import type { FastifyServerOptions } from "fastify";
import { type Db, ping } from "./db/client";
import type { AcademicDeps } from "./deps";
import type { ForumAssistant } from "./lib/forum-assistant";
import type { IdentityClient } from "./lib/identity-client";
import type { PlanDrafter } from "./lib/plan-assistant";
import type { QuizAssistant } from "./lib/quiz-assistant";
import type { ReportAssistant } from "./lib/report-assistant";
import { admissionRoutes } from "./routes/admissions";
import { announcementRoutes } from "./routes/announcements";
import { auditLogRoutes } from "./routes/audit-log";
import { calendarRoutes } from "./routes/calendar";
import { changeRequestRoutes } from "./routes/change-requests";
import { classChatRoutes } from "./routes/class-chat";
import { classroomRoutes } from "./routes/classroom";
import { conductRoutes } from "./routes/conduct";
import { documentRoutes } from "./routes/documents";
import { evaluationRoutes } from "./routes/evaluation";
import { excuseRoutes } from "./routes/excuses";
import { exportRoutes } from "./routes/exports";
import { familyRoutes } from "./routes/family";
import { finalRoutes } from "./routes/finals";
import { followUpRoutes } from "./routes/followups";
import { forumRoutes } from "./routes/forum";
import { healthRoutes } from "./routes/health";
import { importRoutes } from "./routes/import";
import { inquiryRoutes } from "./routes/inquiries";
import { invoicingRoutes } from "./routes/invoicing";
import { libraryRoutes } from "./routes/library";
import { observationRoutes } from "./routes/observations";
import { paymentRoutes } from "./routes/payments";
import { planRoutes } from "./routes/plans";
import { platformBillingRoutes } from "./routes/platform-billing";
import { platformSchoolRoutes } from "./routes/platform-schools";
import { quizRoutes } from "./routes/quizzes";
import { regionalRoutes } from "./routes/regional";
import { scheduleRoutes } from "./routes/schedule";
import { searchRoutes } from "./routes/search";
import { shiftRoutes } from "./routes/shifts";
import { staffRoutes } from "./routes/staff";
import { structureRoutes } from "./routes/structure";
import { studentAccessRoutes } from "./routes/student-access";
import { studentPhotoRoutes } from "./routes/student-photos";
import { studentRoutes } from "./routes/students";
import { taskRoutes } from "./routes/tasks";
import { teacherTodayRoutes } from "./routes/teacher-today";
import { transferRoutes } from "./routes/transfers";

export interface BuildAppOptions {
  db: Db;
  identity: IdentityClient;
  /** En producción: JWKS de identity. En tests: la llave pública generada en el test. */
  verifier?: AccessTokenVerifier;
  identityUrl?: string;
  today?: () => string;
  logger?: FastifyServerOptions["logger"];
  /** Asistente de planificación (en producción, Claude). Sin él, el asistente aparece como no disponible. */
  planDrafter?: PlanDrafter | null;
  /** Asistente de exámenes (mismos proveedores que el de planificación). */
  quizAssistant?: QuizAssistant | null;
  /** Asistente del foro: sugiere notas de participación (mismos proveedores). */
  forumAssistant?: ForumAssistant | null;
  /** Asistente de observaciones de la boleta (mismos proveedores). */
  reportAssistant?: ReportAssistant | null;
  /** Archivos de la biblioteca; por defecto, la carpeta .biblioteca (desarrollo). */
  files?: FileStore;
  /** Llave para cifrar las llaves secretas de la pasarela (PAYMENTS_ENCRYPTION_KEY). */
  paymentsKey?: string | null;
}

export async function buildApp(options: BuildAppOptions) {
  const app = await createService({
    name: "academic",
    logger: options.logger,
    readiness: () => ping(options.db),
  });

  const verifier =
    options.verifier ??
    (await createAccessTokenVerifier({ jwksUrl: `${options.identityUrl}/.well-known/jwks.json` }));
  await app.register(authPlugin, { verifier });

  const deps: AcademicDeps = {
    db: options.db,
    identity: options.identity,
    today: options.today ?? (() => todayInHonduras()),
    planDrafter: options.planDrafter ?? null,
    quizAssistant: options.quizAssistant ?? null,
    forumAssistant: options.forumAssistant ?? null,
    reportAssistant: options.reportAssistant ?? null,
    files: options.files ?? localFileStore(defaultFilesDir(".biblioteca")),
    paymentsKey: options.paymentsKey ?? null,
  };
  await app.register(async (scope) => {
    await structureRoutes(scope, deps);
    await studentRoutes(scope, deps);
    await studentPhotoRoutes(scope, deps);
    await importRoutes(scope, deps);
    await staffRoutes(scope, deps);
    await regionalRoutes(scope, deps);
    await evaluationRoutes(scope, deps);
    await planRoutes(scope, deps);
    await familyRoutes(scope, deps);
    await studentAccessRoutes(scope, deps);
    await classroomRoutes(scope, deps);
    await taskRoutes(scope, deps);
    await quizRoutes(scope, deps);
    await classChatRoutes(scope, deps);
    await forumRoutes(scope, deps);
    await changeRequestRoutes(scope, deps);
    await paymentRoutes(scope, deps);
    await shiftRoutes(scope, deps);
    await teacherTodayRoutes(scope, deps);
    await exportRoutes(scope, deps);
    await followUpRoutes(scope, deps);
    await healthRoutes(scope, deps);
    await announcementRoutes(scope, deps);
    await inquiryRoutes(scope, deps);
    await auditLogRoutes(scope, deps);
    await calendarRoutes(scope, deps);
    await documentRoutes(scope, deps);
    await libraryRoutes(scope, deps);
    await scheduleRoutes(scope, deps);
    await transferRoutes(scope, deps);
    await finalRoutes(scope, deps);
    await conductRoutes(scope, deps);
    await searchRoutes(scope, deps);
    await excuseRoutes(scope, deps);
    await observationRoutes(scope, deps);
    await invoicingRoutes(scope, deps);
    await admissionRoutes(scope, deps);
    await platformBillingRoutes(scope, deps);
    await platformSchoolRoutes(scope, deps);
  });
  return app;
}
