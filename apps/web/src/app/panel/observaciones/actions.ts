"use server";

import {
  type ReportObservationDraftDto,
  reportObservationsDraftSchema,
  reportObservationsSaveSchema,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { fromServiceError } from "@/lib/forms";

const writer = () => requireRole("docente", "admin", "coordinador");

export interface DraftResult {
  error?: string;
  drafts?: ReportObservationDraftDto[];
  draftsLeftToday?: number;
}

/** Pide borradores al asistente. No guarda nada: llenan el formulario y el maestro los revisa. */
export async function draftObservationsAction(
  sectionId: string,
  periodId: string,
  studentIds: string[] | null,
  notes: string,
): Promise<DraftResult> {
  const { accessToken } = await writer();
  const parsed = reportObservationsDraftSchema.safeParse({
    periodId,
    studentIds: studentIds ?? undefined,
    notes,
  });
  if (!parsed.success || !z.uuid().safeParse(sectionId).success)
    return { error: parsed.error?.issues[0]?.message ?? "Pedido no válido" };
  try {
    return await academic.draftReportObservations(accessToken, sectionId, parsed.data);
  } catch (err) {
    return { error: fromServiceError(err).error };
  }
}

/** Guarda lo revisado (vacío = quitar la observación de la boleta). */
export async function saveObservationsAction(
  sectionId: string,
  periodId: string,
  items: Array<{ studentId: string; text: string }>,
): Promise<FormState> {
  const { accessToken } = await writer();
  const parsed = reportObservationsSaveSchema.safeParse({ periodId, items });
  if (!parsed.success || !z.uuid().safeParse(sectionId).success)
    return { error: parsed.error?.issues[0]?.message ?? "Pedido no válido" };
  try {
    const { saved, removed } = await academic.saveReportObservations(accessToken, sectionId, parsed.data);
    revalidatePath("/panel/observaciones");
    const parts = [
      saved ? `${saved} ${saved === 1 ? "observación guardada" : "observaciones guardadas"}` : null,
      removed ? `${removed} ${removed === 1 ? "quitada" : "quitadas"}` : null,
    ].filter(Boolean);
    return { ok: true, message: `${parts.join(" y ")}. Ya aparecen en la boleta.` };
  } catch (err) {
    return fromServiceError(err);
  }
}
