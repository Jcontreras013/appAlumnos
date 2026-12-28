"use server";

import {
  formatLempiras,
  isIsoDate,
  MAX_PRICE_PER_STUDENT_CENTS,
  MoneyError,
  monthLabel,
  monthPeriodSchema,
  parseToCents,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError } from "@/lib/forms";

/*
 * Cobros de la plataforma a los colegios: solo el superadmin. Los montos se escriben en Lempiras
 * ("25" o "25.50") y viajan en centavos.
 */

const PAGE = "/panel/cobros";
const idOf = (formData: FormData) => z.uuid().parse(formData.get("id"));

async function attempt(run: () => Promise<string>, values?: Record<string, string>): Promise<FormState> {
  try {
    const message = await run();
    revalidatePath(PAGE);
    // La ficha de cada colegio (y su estado de cuenta) muestra los mismos cobros.
    revalidatePath("/panel/colegios", "layout");
    return { ok: true, message };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

export async function setPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  const values = formValues(formData, ["price"]);
  const invalid = (message: string): FormState => ({
    error: "Revisa el precio",
    fields: { price: message },
    values,
  });
  let cents: number;
  try {
    cents = parseToCents(values.price ?? "");
  } catch (err) {
    if (err instanceof MoneyError) return invalid("Escribe un monto como 25 o 25.50");
    throw err;
  }
  if (cents <= 0) return invalid("El precio debe ser mayor que cero");
  if (cents > MAX_PRICE_PER_STUDENT_CENTS)
    return invalid("El precio por alumno no puede pasar de L 100,000.00");
  return attempt(async () => {
    await academic.setPlatformPrice(accessToken, id, cents);
    return `Precio guardado: ${formatLempiras(cents)} por alumno.`;
  }, values);
}

export async function clearPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  return attempt(async () => {
    await academic.setPlatformPrice(accessToken, id, null);
    return "Se quitó el precio: a este colegio ya no se le cobra.";
  });
}

/** Registrar el cobro del mes: de un colegio (con id) o de todos los que tienen precio. */
export async function registerChargesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const period = monthPeriodSchema.parse(formData.get("period"));
  const schoolId = formData.get("id") ? idOf(formData) : undefined;
  return attempt(async () => {
    const r = await academic.createPlatformCharges(accessToken, { period, schoolId });
    const month = monthLabel(period);
    if (r.created === 0) return `No había colegios por cobrar en ${month}.`;
    const who = r.created === 1 ? "1 colegio" : `${r.created} colegios`;
    const skipped =
      !schoolId && r.withoutPrice > 0
        ? ` ${r.withoutPrice === 1 ? "1 colegio sin precio no se cobró" : `${r.withoutPrice} colegios sin precio no se cobraron`}.`
        : "";
    return `Se registró el cobro de ${month} a ${who}.${skipped}`;
  });
}

export async function markPaidAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  const values = formValues(formData, ["paidOn", "note"]);
  if (!isIsoDate(values.paidOn ?? "")) {
    return { error: "Revisa la fecha", fields: { paidOn: "Elige el día en que se recibió el pago" }, values };
  }
  return attempt(async () => {
    const charge = await academic.setPlatformChargePayment(accessToken, id, {
      paid: true,
      paidOn: values.paidOn,
      note: values.note,
    });
    return `Cobro de ${monthLabel(charge.period)} marcado como pagado.`;
  }, values);
}

export async function deleteChargeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("superadmin");
  const id = idOf(formData);
  return attempt(async () => {
    await academic.deletePlatformCharge(accessToken, id);
    return "Cobro anulado. Puedes volver a registrarlo con la matrícula de hoy.";
  });
}

/** Devolver un cobro pagado a pendiente (si se marcó por error). */
export async function markPendingAction(formData: FormData) {
  const { accessToken } = await requireRole("superadmin");
  await academic.setPlatformChargePayment(accessToken, idOf(formData), { paid: false });
  revalidatePath(PAGE);
  revalidatePath("/panel/colegios", "layout");
}
