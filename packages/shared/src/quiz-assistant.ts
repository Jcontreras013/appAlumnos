import { z } from "zod";
import type { QuestionKind } from "./classroom";

/*
 * Asistente de exámenes con IA:
 * - Preguntas: con el tema (y lo que el maestro quiera indicar) propone preguntas de selección
 *   múltiple, verdadero o falso y abiertas, con su respuesta. No guarda nada: el maestro elige cuáles
 *   agregar y después las puede cambiar como cualquier pregunta.
 * - Calificación: en las respuestas abiertas de un alumno sugiere los puntos y un comentario. Tampoco
 *   guarda nada: llena el formulario de revisión y el maestro decide.
 * Al modelo nunca va el nombre del alumno: solo la pregunta, lo que se espera y lo que respondió.
 */

/** Usos por maestro y por día (cada uno es una llamada al modelo). */
export const QUIZ_AI_QUESTIONS_PER_DAY = 20;
export const QUIZ_AI_REVIEWS_PER_DAY = 150;

/** Tope de preguntas por pedido (más que eso conviene pedirlo por partes y revisarlo con calma). */
export const QUIZ_AI_MAX_QUESTIONS = 25;

const blankToUndefined = (v: unknown) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v;

const count = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? 0 : typeof v === "string" ? Number(v) : v),
    z
      .number({ error: "Escribe cuántas" })
      .int({ error: "Un número entero" })
      .min(0, { error: "No puede ser negativo" })
      .max(max, { error: `Máximo ${max}` }),
  );

const pointsEach = (fallback: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? fallback : typeof v === "string" ? Number(v) : v),
    z.number({ error: "Escribe el valor" }).positive({ error: "Debe valer más de 0" }).max(100),
  );

export const quizAiQuestionsInputSchema = z
  .object({
    topic: z
      .string({ error: "Escribe el tema del examen" })
      .trim()
      .min(3, { error: "Escribe el tema del examen" })
      .max(300, { error: "Máximo 300 caracteres" }),
    /** Lo que el maestro quiera que se tome en cuenta: lo que vieron en clase, el libro, la dificultad… */
    notes: z.preprocess(
      blankToUndefined,
      z.string().trim().max(2000, { error: "Máximo 2,000 caracteres" }).optional(),
    ),
    opcion: count(QUIZ_AI_MAX_QUESTIONS),
    vf: count(QUIZ_AI_MAX_QUESTIONS),
    abierta: count(10),
    /** Valor de cada pregunta cerrada (selección múltiple y verdadero o falso) y de cada abierta. */
    closedPoints: pointsEach(1),
    openPoints: pointsEach(5),
  })
  .refine((v) => v.opcion + v.vf + v.abierta >= 1, {
    error: "Pide al menos una pregunta",
    path: ["opcion"],
  })
  .refine((v) => v.opcion + v.vf + v.abierta <= QUIZ_AI_MAX_QUESTIONS, {
    error: `Máximo ${QUIZ_AI_MAX_QUESTIONS} preguntas por vez`,
    path: ["opcion"],
  });
export type QuizAiQuestionsInput = z.input<typeof quizAiQuestionsInputSchema>;

/** Una pregunta propuesta, lista para agregarla al examen (el mismo formato que al crearla a mano). */
export interface QuizAiQuestionDto {
  kind: QuestionKind;
  prompt: string;
  options: string[];
  /** Selección múltiple: número de la opción buena (desde 0); verdadero o falso: true/false. */
  correct: number | boolean | null;
  points: number;
  /** En las abiertas, la respuesta esperada (para el maestro y para sugerir la calificación). */
  guide: string;
}

export interface QuizAiQuestionsDto {
  questions: QuizAiQuestionDto[];
  remainingToday: number;
}

/** Sugerencia para una respuesta abierta. */
export interface QuizAiSuggestionDto {
  questionId: string;
  points: number;
  comment: string;
}

export interface QuizAiReviewDto {
  suggestions: QuizAiSuggestionDto[];
  remainingToday: number;
}

export interface QuizAssistantStatusDto {
  /** Si la instalación tiene el asistente configurado. */
  enabled: boolean;
  questionsLeftToday: number;
  reviewsLeftToday: number;
}

/** Varias preguntas de una vez (las que el maestro eligió de las propuestas). */
export const quizQuestionsBulkInputSchema = z.object({
  questions: z
    .array(z.unknown())
    .min(1, { error: "Elige al menos una pregunta" })
    .max(QUIZ_AI_MAX_QUESTIONS, { error: `Máximo ${QUIZ_AI_MAX_QUESTIONS} preguntas por vez` }),
});
