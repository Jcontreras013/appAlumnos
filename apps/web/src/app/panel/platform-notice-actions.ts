"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/dal";
import { identity } from "@/lib/identity";

/** «Entendido» en un aviso de la plataforma: deja de salirle a esa persona. */
export async function readPlatformNoticeAction(formData: FormData): Promise<void> {
  const { accessToken } = await getSession();
  const id = z.uuid().parse(formData.get("id"));
  await identity.readPlatformNotice(accessToken, id);
  revalidatePath("/panel", "layout");
}
