"use server";

import { receiveTransferSchema, rejectTransferSchema, transferInputSchema } from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { runFormAction } from "@/lib/forms";

const office = () => requireRole("admin", "secretaria");

/** Valor de la lista de centros para «otro centro que no usa CONECTA». */
const OTHER_SCHOOL = "otro";

/** Trasladar a un alumno a otro centro del departamento (el id del formulario es el del alumno). */
export async function sendTransferAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await office();
  const studentId = z.uuid().parse(formData.get("studentId"));
  return runFormAction(formData, {
    schema: transferInputSchema,
    fields: ["toSchoolId", "externalSchoolName", "date", "notes"],
    // «Otro centro» en la lista = uno que no usa CONECTA: va su nombre escrito.
    build: (v) =>
      v.toSchoolId === OTHER_SCHOOL ? { ...v, toSchoolId: "" } : { ...v, externalSchoolName: "" },
    submit: async (input) => {
      const sent = await academic.sendTransfer(accessToken, studentId, input);
      revalidatePath(`/panel/alumnos/${studentId}`);
      revalidatePath("/panel/traslados");
      return sent.status === "externo"
        ? "Traslado registrado. Imprime la constancia de traslado para que la familia la lleve al nuevo centro."
        : `Traslado registrado: ${sent.toSchoolName} lo verá en «Traslados» para recibirlo.`;
    },
  });
}

export async function receiveTransferAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await office();
  const id = z.uuid().parse(formData.get("id"));
  let studentId: string | null = null;
  const state = await runFormAction(formData, {
    schema: receiveTransferSchema,
    fields: ["sectionId"],
    submit: async ({ sectionId }) => {
      studentId = (await academic.receiveTransfer(accessToken, id, sectionId)).studentId;
      revalidatePath("/panel/traslados");
      return "Recibido.";
    },
  });
  // En la ficha se le recuerda dar acceso a la familia (su usuario era del centro anterior).
  if (state.ok && studentId) redirect(`/panel/alumnos/${studentId}?recibido=1`);
  return state;
}

export async function cancelTransferAction(formData: FormData) {
  const { accessToken } = await office();
  const transfer = await academic.cancelTransfer(accessToken, z.uuid().parse(formData.get("id")));
  // El alumno vuelve a su sección: cambian la ficha, la lista y el número del menú del otro centro.
  revalidatePath("/panel/traslados");
  if (transfer.studentId) revalidatePath(`/panel/alumnos/${transfer.studentId}`);
}

/** El centro que recibe no acepta el traslado (le llegó por error, no tiene cupo…). */
export async function rejectTransferAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await office();
  const id = z.uuid().parse(formData.get("id"));
  return runFormAction(formData, {
    schema: rejectTransferSchema,
    fields: ["reason"],
    submit: async ({ reason }) => {
      const t = await academic.rejectTransfer(accessToken, id, reason);
      revalidatePath("/panel/traslados");
      revalidatePath("/panel", "layout");
      return `Listo: ${t.fromSchoolName} verá que no se recibió y el alumno vuelve a su sección allá.`;
    },
  });
}
