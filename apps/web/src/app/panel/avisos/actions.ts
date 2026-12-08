"use server";

import { announcementAnswerSchema, announcementInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { runFormAction } from "@/lib/forms";

export async function publishAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // El maestro solo puede escribir a las familias de sus secciones (lo revisa el servicio).
  const { accessToken } = await requireRole("admin", "coordinador", "secretaria", "docente");
  return runFormAction(formData, {
    schema: announcementInputSchema,
    fields: ["title", "body", "audience", "sectionId", "expiresOn", "response", "studentId"],
    // «response» vacío: no pide respuesta; si no, qué responden las familias.
    build: (v) => ({ ...v, requiresAck: v.response !== "", responseKind: v.response || undefined }),
    submit: async (input) => {
      const created = await academic.publishAnnouncement(accessToken, input);
      revalidatePath("/panel/avisos");
      return created.studentName
        ? `Aviso «${input.title}» enviado a la familia de ${created.studentName}.`
        : `Aviso «${input.title}» publicado. Si quieres, agrégale fotos o archivos en la lista.`;
    },
  });
}

export async function removeAnnouncementAction(formData: FormData) {
  const { accessToken } = await requireRole("admin", "coordinador", "secretaria", "docente");
  await academic.removeAnnouncement(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/avisos");
}

export async function removeAnnouncementFileAction(formData: FormData) {
  const { accessToken } = await requireRole("admin", "coordinador", "secretaria", "docente");
  await academic.removeAnnouncementFile(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/avisos");
}

/** La familia responde el aviso: «Enterado», o sí / no (con una nota) en una autorización o cita. */
export async function ackAnnouncementAction(formData: FormData) {
  const { accessToken } = await requireRole("padre");
  const answer = announcementAnswerSchema.parse({
    answer: formData.get("answer") || undefined,
    note: formData.get("note") || undefined,
  });
  await academic.ackAnnouncement(accessToken, z.uuid().parse(formData.get("id")), answer);
  revalidatePath("/panel/familia");
}
