"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { fromServiceError } from "@/lib/forms";

/** El maestro o la oficina acepta (o no) la justificación con un toque. */
export async function reviewExcuseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin", "coordinador", "secretaria", "docente");
  const id = z.uuid().parse(formData.get("id"));
  const accept = formData.get("decision") === "aceptar";
  const note =
    String(formData.get("note") ?? "")
      .trim()
      .slice(0, 300) || undefined;
  try {
    const done = await academic.reviewExcuse(accessToken, id, { accept, note });
    revalidatePath("/panel/justificaciones");
    revalidatePath("/panel", "layout");
    const days = done.absentDays.length;
    return {
      ok: true,
      message: accept
        ? days
          ? `Aceptada: ${days === 1 ? "la falta quedó justificada" : `${days} faltas quedaron justificadas`}.`
          : "Aceptada: si se pasa lista esos días, la falta queda justificada."
        : "Listo: la familia verá que no se aceptó.",
    };
  } catch (err) {
    return fromServiceError(err);
  }
}
