"use server";

import { admissionSettingsInputSchema, admissionStatusInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError, fromZodError } from "@/lib/forms";

/** Abrir o cerrar las admisiones en línea y decir para qué año y grados. */
export async function saveAdmissionSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin", "secretaria");
  const values = formValues(formData, ["schoolYearId", "intro", "requirements"]);
  const parsed = admissionSettingsInputSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    schoolYearId: values.schoolYearId,
    gradeIds: formData.getAll("gradeIds").map(String),
    intro: values.intro,
    requirements: values.requirements,
  });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.saveAdmissionSettings(accessToken, parsed.data);
    revalidatePath("/panel/admisiones");
    return {
      ok: true,
      message: parsed.data.enabled
        ? "Listo: la página pública ya recibe solicitudes."
        : "Listo: la página pública quedó cerrada.",
    };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

/** Cambiar el estado de una solicitud y dejarle un mensaje a la familia. */
export async function admissionStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin", "secretaria");
  const id = z.uuid().parse(formData.get("id"));
  const values = formValues(formData, ["status", "familyMessage", "staffNotes"]);
  const parsed = admissionStatusInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.setAdmissionStatus(accessToken, id, parsed.data);
    revalidatePath("/panel/admisiones");
    revalidatePath("/panel", "layout");
    return { ok: true, message: "Guardado: la familia lo verá al consultar con su código." };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

/** Matricular: crea al alumno con su responsable y lo inscribe en la sección. */
export async function enrollAdmissionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin", "secretaria");
  const id = z.uuid().parse(formData.get("id"));
  const values = formValues(formData, ["sectionId"]);
  const sectionId = z.uuid().safeParse(values.sectionId);
  if (!sectionId.success)
    return { error: "Elige la sección", fields: { sectionId: "Elige la sección" }, values };
  try {
    await academic.enrollAdmission(accessToken, id, sectionId.data);
    revalidatePath("/panel/admisiones");
    revalidatePath("/panel/alumnos");
    return { ok: true, message: "Matriculado: el alumno y su responsable ya están en Alumnos y familias." };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}
