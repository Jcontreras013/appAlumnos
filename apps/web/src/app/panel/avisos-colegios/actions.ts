"use server";

import { platformNoticeInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { runFormAction } from "@/lib/forms";
import { identity } from "@/lib/identity";

/* Avisos de la plataforma a los colegios: solo el superadmin los publica. */

const PAGE = "/panel/avisos-colegios";
const idOf = (formData: FormData) => z.uuid().parse(formData.get("id"));

export async function createNoticeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const result = await runFormAction(formData, {
    schema: platformNoticeInputSchema,
    fields: ["title", "body", "kind", "audience", "schoolId", "startsOn", "endsOn"],
    build: (v) => ({
      ...v,
      schoolId: v.schoolId || null,
      startsOn: v.startsOn || undefined,
      endsOn: v.endsOn || undefined,
    }),
    submit: async (input) => {
      const notice = await identity.createPlatformNotice(accessToken, input);
      return notice.status === "programado"
        ? "Aviso programado: sale desde el día que elegiste."
        : "Aviso publicado: ya les sale en CONECTA.";
    },
  });
  if (result.ok) revalidatePath(PAGE);
  return result;
}

export async function endNoticeAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("superadmin");
  await identity.endPlatformNotice(accessToken, idOf(formData));
  revalidatePath(PAGE);
}

export async function deleteNoticeAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("superadmin");
  await identity.deletePlatformNotice(accessToken, idOf(formData));
  revalidatePath(PAGE);
}
