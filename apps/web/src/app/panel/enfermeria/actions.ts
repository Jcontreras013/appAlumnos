"use server";

import { healthRecordInputSchema, nurseVisitInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { runFormAction } from "@/lib/forms";

const HEALTH_FIELDS = [
  "bloodType",
  "allergies",
  "conditions",
  "medications",
  "emergencyName",
  "emergencyPhone",
  "insurance",
  "doctor",
  "notes",
] as const;

/** Guardar la ficha de salud del alumno. */
export async function saveHealthRecordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("enfermeria", "admin", "secretaria");
  const studentId = z.uuid().parse(formData.get("studentId"));
  return runFormAction(formData, {
    schema: healthRecordInputSchema,
    fields: HEALTH_FIELDS,
    submit: async (input) => {
      await academic.saveHealthRecord(accessToken, studentId, input);
      revalidatePath(`/panel/enfermeria/${studentId}`);
      revalidatePath("/panel/enfermeria");
      return "Ficha de salud guardada.";
    },
  });
}

/** Anotar una visita a enfermería (y avisar a la familia, si se marcó). */
export async function nurseVisitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("enfermeria", "admin", "coordinador", "secretaria");
  return runFormAction(formData, {
    schema: nurseVisitInputSchema,
    fields: ["studentId", "reason", "care", "medication", "temperature", "outcome"],
    build: (values) => ({ ...values, notifyFamily: formData.get("notifyFamily") === "on" }),
    submit: async (input) => {
      const visit = await academic.createNurseVisit(accessToken, input);
      revalidatePath(`/panel/enfermeria/${input.studentId}`);
      revalidatePath("/panel/enfermeria");
      return visit.familyNotified
        ? "Visita anotada. Le avisamos a la familia en su teléfono."
        : "Visita anotada. La familia la verá en CONECTA.";
    },
  });
}
