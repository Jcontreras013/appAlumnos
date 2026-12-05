"use server";

import { inquiryAnswerSchema, inquiryInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { fromServiceError, runFormAction } from "@/lib/forms";

const PATH = "/panel/consultas";
const id = (formData: FormData) => z.uuid().parse(formData.get("id"));
const text = (formData: FormData, key: string) => {
  const v = String(formData.get(key) ?? "").trim();
  return v === "" ? undefined : v;
};

/** La familia escribe una pregunta o pide una cita. */
export async function askInquiryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("padre");
  return runFormAction(formData, {
    schema: inquiryInputSchema,
    fields: ["studentId", "to", "kind", "topic", "body"],
    submit: async (input) => {
      const sent = await academic.askInquiry(accessToken, input);
      revalidatePath(PATH);
      return `Listo: le escribiste a ${sent.toName}. Te avisaremos cuando responda.`;
    },
  });
}

export async function cancelInquiryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("padre");
  try {
    const done = await academic.cancelInquiry(accessToken, id(formData), text(formData, "reason"));
    revalidatePath(PATH);
    return { ok: true, message: done.kind === "cita" ? "Cita cancelada." : "Consulta cancelada." };
  } catch (err) {
    return fromServiceError(err);
  }
}

/**
 * La familia abrió la página: las respuestas nuevas dejan de contarse en el menú. No se vuelve a pintar
 * la página, para que lo nuevo siga resaltado mientras la lee.
 */
export async function markInquiriesSeenAction() {
  const { accessToken } = await requireRole("padre");
  await academic.markInquiriesSeen(accessToken).catch(() => undefined);
}

/** El maestro (o la dirección) responde; si es una cita, con día, hora y lugar. */
export async function answerInquiryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin", "coordinador", "docente");
  const inquiryId = id(formData);
  return runFormAction(formData, {
    schema: inquiryAnswerSchema,
    fields: ["answer", "meetingDate", "meetingTime", "meetingPlace"],
    submit: async (input) => {
      const done = await academic.answerInquiry(accessToken, inquiryId, input);
      revalidatePath(PATH);
      return done.meetingAt ? "Respuesta enviada con la cita." : "Respuesta enviada.";
    },
  });
}

/** El maestro se la pasa a la dirección. */
export async function forwardInquiryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("docente", "admin", "coordinador");
  try {
    await academic.forwardInquiry(accessToken, id(formData), text(formData, "note"));
    revalidatePath(PATH);
    return { ok: true, message: "Se la pasaste a la dirección." };
  } catch (err) {
    return fromServiceError(err);
  }
}
