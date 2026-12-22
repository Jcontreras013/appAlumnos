import type { FileStore } from "@escolar/service-kit";
import type { Db } from "./db/client";
import type { ForumAssistant } from "./lib/forum-assistant";
import type { IdentityClient } from "./lib/identity-client";
import type { PlanDrafter } from "./lib/plan-assistant";
import type { QuizAssistant } from "./lib/quiz-assistant";
import type { ReportAssistant } from "./lib/report-assistant";

export interface AcademicDeps {
  db: Db;
  identity: IdentityClient;
  /** Fecha de hoy (AAAA-MM-DD, hora de Honduras). Se inyecta para poder probar fechas en los tests. */
  today: () => string;
  /** Asistente de planificación con IA; null si la instalación no lo tiene configurado. */
  planDrafter: PlanDrafter | null;
  /** Asistente de exámenes con IA (preguntas y calificación de abiertas); null si no hay proveedor. */
  quizAssistant: QuizAssistant | null;
  /** Asistente del foro (sugiere notas de participación); null si no hay proveedor. */
  forumAssistant: ForumAssistant | null;
  /** Asistente de observaciones de la boleta (borradores que el maestro revisa); null si no hay proveedor. */
  reportAssistant: ReportAssistant | null;
  /** Dónde se guardan los libros y documentos de la biblioteca (S3 en AWS, una carpeta en la demo). */
  files: FileStore;
  /** Llave de la instalación para cifrar las llaves secretas de la pasarela de cada centro. */
  paymentsKey: string | null;
}
