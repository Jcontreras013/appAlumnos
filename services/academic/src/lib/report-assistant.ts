import { REPORT_OBSERVATION_MAX } from "@escolar/shared";
import { z } from "zod";
import { DRAFT_MESSAGES, PlanDraftError } from "./ai-assistant-errors";
import { type JsonModel, runWithFallback } from "./ai-models";

/*
 * Asistente de observaciones de la boleta: con las notas, la asistencia y la conducta de cada alumno
 * propone el comentario del maestro para el parcial. Usa los mismos proveedores que el de planificación
 * y el de exámenes. No guarda nada: el maestro revisa, corrige y guarda.
 * Al modelo nunca va el nombre del alumno: cada uno va con una clave ("a1", "a2"…) y su sexo, solo para
 * que la redacción concuerde (el alumno / la alumna).
 */

export interface ReportStudentFacts {
  /** Clave del alumno en el pedido ("a1"); el nombre nunca sale del servidor. */
  id: string;
  sex: "F" | "M" | null;
  /** Por asignatura: la nota del parcial (o la proyección si aún no termina) y la del parcial anterior. */
  subjects: Array<{ name: string; grade: number | null; projected: boolean; previous: number | null }>;
  generalAverage: number | null;
  /** Porcentaje de asistencia del año (0 a 1). */
  attendanceRate: number | null;
  absences30d: number;
  tardies30d: number;
  /** Medidas de conducta del año: solo la gravedad y el tipo, nunca la descripción del incidente. */
  conduct: Array<{ severity: string; category: string }>;
}

export interface ReportObservationsRequest {
  sectionLabel: string;
  periodName: string;
  passingGrade: number;
  notes?: string;
  students: ReportStudentFacts[];
}

export interface ReportAssistant {
  observations(request: ReportObservationsRequest): Promise<Array<{ id: string; text: string }>>;
}

export const OBSERVATIONS_SYSTEM = `Eres un asistente que ayuda a docentes de centros educativos de Honduras a escribir las observaciones de la boleta de calificaciones. Por cada alumno redactas un borrador que el docente revisa, corrige y firma. Lo lee la familia.

Cómo escribir cada observación:
- Español de Honduras, cálido, respetuoso y concreto. Entre 2 y 4 oraciones (máximo 500 caracteres).
- En tercera persona y sin nombre: "Muestra…", "Ha mejorado…". Si se indica el sexo, concuerda el género (el alumno / la alumna); si no, redacta en forma neutra.
- Empieza por una fortaleza real que se vea en los datos (una asignatura con buena nota, la mejora respecto al parcial anterior, la asistencia constante).
- Después, lo que debe mejorar, con una sugerencia práctica para la casa (repasar a diario, leer juntos, organizar el horario de estudio, cuidar la puntualidad).
- Nombra las asignaturas por su nombre cuando ayuden a la familia a saber dónde apoyar.
- Si la nota es una proyección, el parcial aún no termina: habla de "va" o "lleva", no de un resultado final.
- Si hay medidas de conducta, menciónalo con tacto y en general (por ejemplo, "debe mejorar el respeto hacia sus compañeros"), sin detallar incidentes ni sanciones, y sin etiquetar a la persona.
- Si los datos son pocos, escribe una observación breve y prudente; no inventes logros, actividades ni datos que no se te dieron.
- Nada de diagnósticos (médicos, psicológicos o de aprendizaje), comparaciones con otros alumnos, ni frases que avergüencen.
- No repitas la misma observación para varios alumnos: cada una debe sonar escrita para esa persona.

Devuelve exactamente una observación por cada alumno, con su misma clave.`;

const observationsZod = z.object({
  observaciones: z.array(z.object({ id: z.string(), texto: z.string() })),
});

function observationsSchema({ closed }: { closed: boolean }) {
  const strict = closed ? { additionalProperties: false } : {};
  return {
    type: "object",
    properties: {
      observaciones: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "La clave del alumno, tal como vino (a1, a2…)" },
            texto: { type: "string", description: "La observación para la boleta" },
          },
          required: ["id", "texto"],
          ...strict,
        },
      },
    },
    required: ["observaciones"],
    ...strict,
  };
}

const pct = (rate: number) => `${Math.round(rate * 100)} %`;

function studentBlock(s: ReportStudentFacts, passingGrade: number): string {
  const sex = s.sex === "F" ? "alumna" : s.sex === "M" ? "alumno" : "sin indicar";
  const subjects = s.subjects.map((subject) => {
    const now =
      subject.grade === null
        ? "sin nota todavía"
        : `${subject.grade}${subject.projected ? " (proyección, el parcial no ha terminado)" : ""}${
            subject.grade < passingGrade ? " — por debajo de la nota mínima" : ""
          }`;
    const before = subject.previous === null ? "" : `; parcial anterior: ${subject.previous}`;
    return `- ${subject.name}: ${now}${before}`;
  });
  const conduct =
    s.conduct.length === 0
      ? "ninguna"
      : s.conduct.map((c) => `${c.severity.toLowerCase()} (${c.category.toLowerCase()})`).join("; ");
  return [
    `<alumno id="${s.id}">`,
    `Sexo: ${sex}`,
    "Notas:",
    ...(subjects.length ? subjects : ["- (sin asignaturas con nota)"]),
    `Promedio general: ${s.generalAverage ?? "sin promedio todavía"}`,
    `Asistencia del año: ${s.attendanceRate === null ? "sin registro" : pct(s.attendanceRate)}; en los últimos 30 días, ${s.absences30d} ausencias y ${s.tardies30d} llegadas tarde`,
    `Medidas de conducta del año: ${conduct}`,
    "</alumno>",
  ].join("\n");
}

export function observationsPrompt(request: ReportObservationsRequest): string {
  return [
    `Grado y sección: ${request.sectionLabel}`,
    `Parcial: ${request.periodName}`,
    `Nota mínima para aprobar: ${request.passingGrade}`,
    // Las indicaciones del docente no pueden abrir ni cerrar el bloque de un alumno.
    request.notes
      ? `Indicaciones del docente para todas las observaciones:\n${request.notes.replace(/<\/?alumno[^>]*>/gi, "")}`
      : null,
    "",
    ...request.students.map((s) => studentBlock(s, request.passingGrade)),
  ]
    .filter((line) => line !== null)
    .join("\n");
}

/** Deja una observación por alumno pedido, recortada al largo de la boleta. */
export function readObservations(parsed: unknown, request: ReportObservationsRequest) {
  const list = (parsed as { observaciones?: unknown })?.observaciones;
  const out: Array<{ id: string; text: string }> = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const item = raw as Record<string, unknown>;
    const asked = request.students.find((s) => s.id === item.id);
    if (!asked || out.some((o) => o.id === asked.id) || typeof item.texto !== "string") continue;
    const text = item.texto.replace(/\s+/g, " ").trim();
    if (text.length < 20) continue;
    out.push({ id: asked.id, text: fitToCard(text) });
  }
  if (out.length === 0) {
    throw new PlanDraftError("incomplete", DRAFT_MESSAGES.incomplete, {
      cause: new Error("El modelo no devolvió ninguna observación"),
    });
  }
  return out;
}

/** Si se pasa del largo de la boleta, corta en la última oración completa que quepa. */
function fitToCard(text: string): string {
  if (text.length <= REPORT_OBSERVATION_MAX) return text;
  const cut = text.slice(0, REPORT_OBSERVATION_MAX);
  const end = cut.lastIndexOf(". ");
  return end > 100 ? cut.slice(0, end + 1) : `${cut.slice(0, REPORT_OBSERVATION_MAX - 1).trimEnd()}…`;
}

/** Alumnos por llamada al modelo: con más, las respuestas salen cortadas o repetidas. */
const CHUNK = 12;

/** El asistente sobre uno o varios proveedores (en fila: si uno falla, responde el siguiente). */
export function jsonReportAssistant(
  models: Array<{ name: string; model: JsonModel }>,
  options: Parameters<typeof runWithFallback>[2] = {},
): ReportAssistant {
  const items = models.map((m) => ({ name: m.name, value: m.model }));
  async function chunk(request: ReportObservationsRequest) {
    return runWithFallback(
      items,
      async (model) =>
        readObservations(
          await model.json({
            system: OBSERVATIONS_SYSTEM,
            prompt: observationsPrompt(request),
            name: "observaciones",
            schema: observationsSchema,
            zod: observationsZod,
            maxTokens: 6000,
          }),
          request,
        ),
      options,
    );
  }
  return {
    async observations(request) {
      const out: Array<{ id: string; text: string }> = [];
      for (let i = 0; i < request.students.length; i += CHUNK) {
        out.push(...(await chunk({ ...request, students: request.students.slice(i, i + CHUNK) })));
      }
      return out;
    },
  };
}
