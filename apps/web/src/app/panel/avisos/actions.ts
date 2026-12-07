"use server";

import { announcementInputSchema } from "@escolar/shared";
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
    fields: ["title", "body", "audience", "sectionId", "expiresOn", "requiresAck"],
    submit: async (input) => {
      await academic.publishAnnouncement(accessToken, input);
      revalidatePath("/panel/avisos");
      return `Aviso «${input.title}» publicado. Si quieres, agrégale fotos o archivos en la lista.`;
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

/** La familia confirma que leyó el aviso. */
export async function ackAnnouncementAction(formData: FormData) {
  const { accessToken } = await requireRole("padre");
  await academic.ackAnnouncement(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/familia");
}
