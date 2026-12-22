import { z } from "zod";
import type { ClassViewer } from "./classroom";

/*
 * Foro de discusión del aula virtual. Solo el maestro abre una discusión (una pregunta o un tema para
 * debatir); los alumnos de la sección responden y pueden contestarle a un compañero (un nivel). El
 * maestro modera: fija arriba, cierra y borra respuestas. Si la discusión vale puntos, va a la libreta
 * como una actividad del parcial y el maestro califica la participación de cada alumno.
 */

export const DISCUSSION_REPLY_MAX_LENGTH = 3000;

/**
 * Sugerir notas con IA: cada pedido califica de una vez a todos los que participaron y no tienen
 * nota. Usos por maestro y por día.
 */
export const FORUM_AI_GRADES_PER_DAY = 30;
/** Hasta cuántos alumnos se califican en un solo pedido (una sección grande se parte en varios). */
export const FORUM_AI_BATCH = 12;

const optionalDate = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Fecha inválida" })
    .optional(),
);
const hhmm = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? "23:59" : v),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Hora inválida" }),
);
const optionalPoints = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? Number(v) : v),
  z
    .number({ error: "Escribe un número" })
    .positive({ error: "Debe valer más de 0" })
    .max(100, { error: "Un parcial vale 100 puntos" })
    .optional(),
);
const checkbox = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

/**
 * Una discusión. La fecha límite es opcional: después de ella ya no se puede responder. Si vale
 * puntos, cuenta en el parcial elegido.
 */
export const classDiscussionInputSchema = z
  .object({
    title: z
      .string({ error: "Escribe el título" })
      .trim()
      .min(2, { error: "Escribe el título" })
      .max(150, { error: "Máximo 150 caracteres" }),
    body: z
      .string({ error: "Escribe la pregunta o el tema" })
      .trim()
      .min(2, { error: "Escribe la pregunta o el tema" })
      .max(5000, { error: "Máximo 5,000 caracteres" }),
    dueDate: optionalDate,
    dueTime: hhmm,
    /** Cada alumno ve las respuestas de sus compañeros hasta que publica la suya. */
    replyFirst: checkbox,
    points: optionalPoints,
    periodId: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.uuid().optional()),
    /** Qué debe tener una buena participación: solo lo ve el maestro (y la IA, para sugerir notas). */
    gradingGuide: z.preprocess(
      (v) => (v === null || v === undefined ? "" : v),
      z.string().trim().max(2000, { error: "Máximo 2,000 caracteres" }),
    ),
  })
  .refine((v) => v.points === undefined || v.periodId, {
    error: "Elige en qué parcial cuenta",
    path: ["periodId"],
  });
export type ClassDiscussionInput = z.infer<typeof classDiscussionInputSchema>;

export const discussionReplyInputSchema = z.object({
  body: z
    .string({ error: "Escribe tu respuesta" })
    .trim()
    .min(1, { error: "Escribe tu respuesta" })
    .max(DISCUSSION_REPLY_MAX_LENGTH, {
      error: `Una respuesta lleva hasta ${DISCUSSION_REPLY_MAX_LENGTH.toLocaleString("en-US")} caracteres`,
    }),
  /** Contestarle a otra respuesta (un solo nivel). */
  parentId: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.uuid().optional()),
});
export type DiscussionReplyInput = z.infer<typeof discussionReplyInputSchema>;

/** Fijar arriba o cerrar (lo que no venga, queda igual). */
export const discussionStatusSchema = z
  .object({ pinned: z.boolean().optional(), closed: z.boolean().optional() })
  .refine((v) => v.pinned !== undefined || v.closed !== undefined, { error: "¿Qué quieres cambiar?" });
export type DiscussionStatusInput = z.infer<typeof discussionStatusSchema>;

export const discussionGradeInputSchema = z.object({
  points: z.preprocess(
    (v) => (v === "" || v === undefined ? null : typeof v === "string" ? Number(v) : v),
    z.number({ error: "Escribe un número" }).min(0, { error: "No puede ser negativa" }).nullable(),
  ),
  feedback: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(2000, { error: "Máximo 2,000 caracteres" }).optional(),
  ),
});
export type DiscussionGradeInput = z.infer<typeof discussionGradeInputSchema>;

/** Varias notas de una vez (las que sugirió la IA, ya revisadas por el maestro). */
export const discussionGradesInputSchema = z.object({
  grades: z
    .array(
      z.object({
        studentId: z.uuid(),
        points: z.number({ error: "Escribe un número" }).min(0, { error: "No puede ser negativa" }),
        feedback: z.string().trim().max(2000, { error: "Máximo 2,000 caracteres" }).optional(),
      }),
    )
    .min(1, { error: "No hay notas para guardar" })
    .max(200),
});
export type DiscussionGradesInput = z.infer<typeof discussionGradesInputSchema>;

/** Nota y comentario que sugiere la IA para un alumno; el maestro los revisa antes de guardar. */
export interface DiscussionAiGradeDto {
  studentId: string;
  points: number;
  feedback: string;
}

export interface DiscussionAiGradesDto {
  suggestions: DiscussionAiGradeDto[];
  /** Cuántos no se pudieron sugerir (una parte de la sección falló): esos los califica el maestro. */
  missing: number;
  remainingToday: number;
}

/** Para quien califica: si puede pedir sugerencias de notas a la IA. */
export interface DiscussionAssistantStatusDto {
  /** Si la instalación tiene el asistente configurado. */
  enabled: boolean;
  leftToday: number;
}

/** Cómo va un alumno en una discusión. */
export type DiscussionStatus = "pendiente" | "participo" | "calificada" | "no_participo";
export const DISCUSSION_STATUS_LABELS: Record<DiscussionStatus, string> = {
  pendiente: "Por responder",
  participo: "Participaste",
  calificada: "Calificada",
  no_participo: "No participaste",
};

export interface ClassDiscussionDto {
  id: string;
  assignmentId: string;
  title: string;
  body: string;
  authorName: string;
  /** null: sin fecha límite. Fecha y hora en Honduras, para los formularios. */
  dueAt: string | null;
  dueDate: string | null;
  dueTime: string | null;
  replyFirst: boolean;
  pinned: boolean;
  /** Ya no se puede responder: la cerró el maestro o pasó la fecha límite. */
  closed: boolean;
  /** La cerró el maestro (si no, se cerró sola por la fecha). */
  closedByTeacher: boolean;
  /** null: no lleva nota. */
  points: number | null;
  periodId: string | null;
  periodName: string | null;
  /** Respuestas que no se han borrado. */
  replyCount: number;
  lastReplyAt: string | null;
  createdAt: string;
  /** Para quien da la clase: cuántos alumnos participaron y cuántos ya tienen nota. */
  stats: { total: number; participated: number; graded: number } | null;
  /** Qué debe tener una buena participación. Solo para quien da la clase (null para el alumno). */
  gradingGuide: string | null;
  /** Para el alumno: cómo va. */
  status: DiscussionStatus | null;
  myPoints: number | null;
}

export interface DiscussionReplyDto {
  id: string;
  parentId: string | null;
  /** De qué alumno es (solo para quien da la clase; null para el alumno o si la escribió el maestro). */
  studentId: string | null;
  authorName: string;
  authorRole: "maestro" | "alumno";
  /** Lo escribió quien mira. */
  mine: boolean;
  /** null si se borró: «Respuesta borrada». */
  body: string | null;
  createdAt: string;
  /** Las respuestas a esta respuesta (solo en el primer nivel), de la más vieja a la más nueva. */
  replies: DiscussionReplyDto[];
}

/** Un renglón por alumno de la sección, para quien da la clase. */
export interface DiscussionParticipantDto {
  studentId: string;
  studentName: string;
  /** Para la foto (null: sin foto). */
  photoVersion: number | null;
  /** Respuestas que escribió (sin contar las borradas). */
  replies: number;
  lastAt: string | null;
  points: number | null;
  feedback: string | null;
}

export interface ClassDiscussionDetailDto {
  discussion: ClassDiscussionDto;
  subjectName: string;
  sectionLabel: string;
  viewer: ClassViewer;
  /** Puede cambiar o borrar la discusión y calificar. */
  canEdit: boolean;
  /** Puede responder ahora (es el maestro o un alumno de la sección, y la discusión está abierta). */
  canReply: boolean;
  /** Puede borrar cualquier respuesta, fijar y cerrar. */
  canModerate: boolean;
  /** Respuestas del primer nivel, de la más vieja a la más nueva, cada una con las suyas. */
  replies: DiscussionReplyDto[];
  /**
   * «Responde primero»: cuántas respuestas de los compañeros están escondidas hasta que el alumno
   * publique la suya (0: ve todo).
   */
  hiddenCount: number;
  /** Para quien da la clase. */
  participants: DiscussionParticipantDto[] | null;
  /** Para el alumno: el comentario del maestro sobre su participación. */
  myFeedback: string | null;
  /** Para quien califica una discusión con nota: sugerir notas con IA. */
  assistant: DiscussionAssistantStatusDto | null;
}
