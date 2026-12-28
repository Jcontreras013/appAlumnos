"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError } from "@/lib/forms";

/* La ficha de un colegio: contacto para los cobros y notas internas del equipo. Solo el superadmin. */

const idOf = (formData: FormData) => z.uuid().parse(formData.get("id"));
const CONTACT_FIELDS = ["contactName", "contactPhone", "contactEmail", "city"] as const;

export async function saveContactAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  const values = formValues(formData, CONTACT_FIELDS);
  try {
    await academic.setPlatformSchoolContact(accessToken, id, {
      contactName: values.contactName ?? null,
      contactPhone: values.contactPhone ?? null,
      contactEmail: values.contactEmail ?? null,
      city: values.city ?? null,
    });
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  revalidatePath(`/panel/colegios/${id}`, "layout");
  return { ok: true, message: "Contacto guardado." };
}

export async function addNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  const values = formValues(formData, ["body"]);
  try {
    await academic.addPlatformSchoolNote(accessToken, id, values.body ?? "");
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  revalidatePath(`/panel/colegios/${id}`);
  return { ok: true, message: "Nota guardada." };
}

export async function deleteNoteAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  const noteId = z.uuid().parse(formData.get("noteId"));
  await academic.deletePlatformSchoolNote(accessToken, id, noteId);
  revalidatePath(`/panel/colegios/${id}`);
}
