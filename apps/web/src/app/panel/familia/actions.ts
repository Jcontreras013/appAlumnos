"use server";

import { excuseInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError, fromZodError } from "@/lib/forms";

export type ExcuseFormState = FormState & { excuseId?: string };

/** La familia justifica una o varias faltas (la constancia se sube aparte, cuando ya existe). */
export async function createExcuseAction(
  _prev: ExcuseFormState,
  formData: FormData,
): Promise<ExcuseFormState> {
  const { accessToken } = await requireRole("padre");
  const studentId = z.uuid().parse(formData.get("studentId"));
  const values = formValues(formData, ["fromDate", "toDate", "reason"]);
  const parsed = excuseInputSchema.safeParse({ ...values, toDate: values.toDate || values.fromDate });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const created = await academic.createExcuse(accessToken, studentId, parsed.data);
    revalidatePath(`/panel/familia/${studentId}`);
    return {
      ok: true,
      excuseId: created.id,
      message: "Listo: la justificación le llegó al maestro. Te avisaremos cuando la revise.",
    };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

export async function withdrawExcuseAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("padre");
  const id = z.uuid().parse(formData.get("id"));
  const studentId = z.uuid().parse(formData.get("studentId"));
  await academic.withdrawExcuse(accessToken, id).catch(() => undefined);
  revalidatePath(`/panel/familia/${studentId}`);
}
