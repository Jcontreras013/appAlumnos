"use server";

import {
  counselingNoteInputSchema,
  counselingNoteUpdateSchema,
  REFERRAL_STATUS_LABELS,
  referralUpdateSchema,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { runFormAction } from "@/lib/forms";

const NOTE_FIELDS = ["studentId", "sessionDate", "kind", "summary", "agreements", "followUpOn"] as const;

/** Escribir una nota de atención (o corregir una propia). */
export async function counselingNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("psicologia");
  const noteId = z
    .uuid()
    .optional()
    .parse(formData.get("noteId") || undefined);
  const studentId = z.uuid().parse(formData.get("studentId"));
  const done = () => {
    revalidatePath(`/panel/psicologia/${studentId}`);
    revalidatePath("/panel/psicologia");
  };
  if (noteId)
    return runFormAction(formData, {
      schema: counselingNoteUpdateSchema,
      fields: NOTE_FIELDS,
      submit: async (input) => {
        await academic.updateCounselingNote(accessToken, noteId, input);
        done();
        return "Nota corregida.";
      },
    });
  return runFormAction(formData, {
    schema: counselingNoteInputSchema,
    fields: NOTE_FIELDS,
    submit: async (input) => {
      await academic.createCounselingNote(accessToken, input);
      done();
      return "Nota guardada. Solo la ve el personal de psicología.";
    },
  });
}

/** Responder una derivación: en atención o cerrada, con una respuesta corta para quien derivó. */
export async function referralUpdateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("psicologia");
  const id = z.uuid().parse(formData.get("id"));
  return runFormAction(formData, {
    schema: referralUpdateSchema,
    fields: ["status", "response"],
    submit: async (input) => {
      const referral = await academic.updateReferral(accessToken, id, input);
      revalidatePath("/panel/psicologia");
      revalidatePath(`/panel/psicologia/${referral.studentId}`);
      revalidatePath("/panel", "layout");
      return `Derivación: ${REFERRAL_STATUS_LABELS[referral.status].toLowerCase()}. ${referral.byName} verá tu respuesta.`;
    },
  });
}
