import { z } from "zod";
import type { GradingPeriodDto } from "./evaluation";

/*
 * Observaciones de la boleta: el comentario del maestro sobre cada alumno en un parcial. Aparece en la
 * boleta (la que imprime la oficina y la que ve la familia). El asistente con IA puede redactar un
 * borrador con las notas, la asistencia y la conducta; nada se guarda hasta que el maestro lo revisa.
 * Al modelo nunca va el nombre del alumno.
 */

/** Largo máximo de una observación (cabe en la boleta impresa). */
export const REPORT_OBSERVATION_MAX = 600;

/** Pedidos de borradores por persona y por día (cada uno cubre una sección entera). */
export const REPORT_AI_DRAFTS_PER_DAY = 10;

/** Alumnos por pedido de borradores (una sección grande cabe entera). */
export const REPORT_AI_MAX_STUDENTS = 60;

const blankToUndefined = (v: unknown) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v;

export const reportObservationsQuerySchema = z.object({
  periodId: z.uuid({ error: "Elige el parcial" }).optional(),
});

export const reportObservationsSaveSchema = z.object({
  periodId: z.uuid({ error: "Elige el parcial" }),
  /** Texto vacío = quitar la observación de la boleta. */
  items: z
    .array(
      z.object({
        studentId: z.uuid(),
        text: z
          .string()
          .trim()
          .max(REPORT_OBSERVATION_MAX, { error: `Máximo ${REPORT_OBSERVATION_MAX} caracteres` }),
      }),
    )
    .min(1, { error: "No hay cambios que guardar" })
    .max(REPORT_AI_MAX_STUDENTS),
});
export type ReportObservationsSaveInput = z.infer<typeof reportObservationsSaveSchema>;

export const reportObservationsDraftSchema = z.object({
  periodId: z.uuid({ error: "Elige el parcial" }),
  /** Los alumnos a redactar; si no vienen, los que todavía no tienen observación. */
  studentIds: z.array(z.uuid()).min(1).max(REPORT_AI_MAX_STUDENTS).optional(),
  /** Lo que el maestro quiera que se tome en cuenta (tono, un proyecto del parcial…). */
  notes: z.preprocess(
    blankToUndefined,
    z.string().trim().max(500, { error: "Máximo 500 caracteres" }).optional(),
  ),
});
export type ReportObservationsDraftInput = z.infer<typeof reportObservationsDraftSchema>;

export interface ReportObservationRowDto {
  studentId: string;
  /** "Apellidos, Nombres" */
  name: string;
  text: string | null;
  authorName: string | null;
  updatedAt: string | null;
}

export interface ReportObservationsDto {
  section: { id: string; label: string };
  periods: GradingPeriodDto[];
  periodId: string;
  /** ¿Puede escribir? (la secretaría solo las ve). */
  canEdit: boolean;
  assistant: { enabled: boolean; draftsLeftToday: number };
  students: ReportObservationRowDto[];
}

export interface ReportObservationDraftDto {
  studentId: string;
  text: string;
  /** Lo que se le dio al asistente, en una línea, para que el maestro lo tenga a la vista. */
  facts: string;
}

export interface ReportObservationDraftsDto {
  drafts: ReportObservationDraftDto[];
  draftsLeftToday: number;
}

/** Lo que ve la boleta: la observación de cada parcial que la tenga. */
export interface ReportCardObservationDto {
  periodId: string;
  periodName: string;
  text: string;
}
