import { z } from "zod";
import { addDays, isIsoDate } from "./weeks";

/**
 * Justificación de ausencias desde la familia: la familia avisa por qué faltó su hijo (con la foto de
 * la constancia médica, si la tiene) y el maestro de la sección o la oficina la acepta o no con un
 * toque. Al aceptarla, las faltas de esos días pasan a «Ausencia justificada» (y las que se pasen
 * después en esos días, también).
 */

export const EXCUSE_STATUSES = ["pendiente", "aceptada", "rechazada"] as const;
export type ExcuseStatus = (typeof EXCUSE_STATUSES)[number];
export const EXCUSE_STATUS_LABELS: Record<ExcuseStatus, string> = {
  pendiente: "Por revisar",
  aceptada: "Aceptada",
  rechazada: "No aceptada",
};

/** Una justificación cubre hasta dos semanas seguidas (para más, la familia habla con la dirección). */
export const EXCUSE_MAX_DAYS = 15;
/** Se puede justificar hasta 30 días atrás y avisar hasta 15 días antes. */
export const EXCUSE_PAST_DAYS = 30;
export const EXCUSE_AHEAD_DAYS = 15;
/** Foto o PDF de la constancia. */
export const EXCUSE_FILE_MAX_BYTES = 10 * 1024 * 1024;

const isoDate = z.string().refine(isIsoDate, { error: "Fecha inválida" });

/** Días entre dos fechas AAAA-MM-DD, contando las dos. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
}

export const excuseInputSchema = z
  .object({
    fromDate: isoDate,
    toDate: isoDate,
    reason: z
      .string()
      .trim()
      .min(5, { error: "Cuenta brevemente el motivo (al menos 5 letras)" })
      .max(600, { error: "El motivo es muy largo (máximo 600 letras)" }),
  })
  .refine((v) => v.toDate >= v.fromDate, {
    error: "La fecha final va después de la inicial",
    path: ["toDate"],
  })
  .refine((v) => daysInclusive(v.fromDate, v.toDate) <= EXCUSE_MAX_DAYS, {
    error: `Una justificación cubre hasta ${EXCUSE_MAX_DAYS} días`,
    path: ["toDate"],
  });
export type ExcuseInput = z.infer<typeof excuseInputSchema>;

/** Que las fechas estén dentro de lo que se puede justificar desde hoy. */
export function excuseDatesProblem(input: ExcuseInput, today: string): string | null {
  if (input.fromDate < addDays(today, -EXCUSE_PAST_DAYS))
    return `Solo se pueden justificar faltas de los últimos ${EXCUSE_PAST_DAYS} días`;
  if (input.toDate > addDays(today, EXCUSE_AHEAD_DAYS))
    return `Se puede avisar con hasta ${EXCUSE_AHEAD_DAYS} días de anticipación`;
  return null;
}

export const excuseReviewSchema = z.object({
  accept: z.boolean(),
  note: z.string().trim().max(300).optional(),
});
export type ExcuseReviewInput = z.infer<typeof excuseReviewSchema>;

export interface AbsenceExcuseDto {
  id: string;
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  fromDate: string;
  toDate: string;
  reason: string;
  status: ExcuseStatus;
  submittedByName: string;
  createdAt: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  file: { name: string; contentType: string; size: number } | null;
  /** Días de ese rango con falta («ausente») en la lista (o ya justificados por esta). */
  absentDays: string[];
}
