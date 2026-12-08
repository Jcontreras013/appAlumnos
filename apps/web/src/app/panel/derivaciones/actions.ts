"use server";

import { referralInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { runFormAction } from "@/lib/forms";

/** Pedir a psicología que atienda a un alumno. */
export async function createReferralAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin", "coordinador", "secretaria", "docente", "enfermeria");
  return runFormAction(formData, {
    schema: referralInputSchema,
    fields: ["studentId", "reason"],
    submit: async (input) => {
      await academic.createReferral(accessToken, input);
      revalidatePath("/panel/derivaciones");
      return "Derivación enviada. Psicología recibió el aviso; aquí verás cuando la atienda.";
    },
  });
}
