"use server";

import {
  bankInfoInputSchema,
  feeInputSchema,
  officePaymentInputSchema,
  paymentRemindersInputSchema,
  paymentReportInputSchema,
  paymentSettingsInputSchema,
  rejectPaymentSchema,
  voidPaymentSchema,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { fromServiceError, fromZodError, runFormAction } from "@/lib/forms";

const office = () => requireRole("admin", "secretaria");

export async function createFeeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await office();
  return runFormAction(formData, {
    schema: feeInputSchema,
    fields: ["name", "amount", "dueOn", "scope", "gradeId", "sectionId", "targetId", "taxKind"],
    build: (v) => ({
      ...v,
      targetId: v.scope === "grado" ? v.gradeId : v.scope === "seccion" ? v.sectionId : v.targetId,
    }),
    submit: async (input) => {
      // El servicio vuelve a validar y pasa a centavos: se le manda el monto tal como se escribió.
      const res = await academic.createFee(accessToken, { ...input, amount: String(formData.get("amount")) });
      revalidatePath("/panel/pagos", "layout");
      return `Cobro creado para ${res.students} ${res.students === 1 ? "alumno" : "alumnos"} (${res.scopeLabel}).`;
    },
  });
}

export async function cancelFeeAction(formData: FormData) {
  const { accessToken } = await requireRole("admin");
  await academic.cancelFee(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/pagos", "layout");
}

/** Lo que vuelve de registrar o avisar un pago: con su id, la página sube el comprobante (si hay). */
export type PaymentFormState = FormState & { paymentId?: string };

const text = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === "string" ? v : undefined;
};
const bankValues = (formData: FormData) => ({
  method: text(formData, "method") ?? "",
  bank: text(formData, "bank") ?? "",
  reference: text(formData, "reference") ?? "",
  paidOn: text(formData, "paidOn") ?? "",
});

/**
 * Registrar en la oficina el pago de los cobros marcados. Devuelve el id: la página sube la foto de la
 * boleta (si se eligió) y abre el recibo.
 */
export async function recordPaymentAction(
  _prev: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const { accessToken } = await office();
  const values = bankValues(formData);
  const parsed = officePaymentInputSchema.safeParse({
    studentId: formData.get("studentId"),
    chargeIds: formData.getAll("chargeIds"),
    ...values,
  });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const payment = await academic.recordPayment(accessToken, parsed.data);
    revalidatePath("/panel/pagos", "layout");
    return { ok: true, paymentId: payment.id };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

/** La familia (o el alumno que responde por sí mismo) avisa que ya depositó o transfirió. */
export async function reportPaymentAction(
  _prev: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const { accessToken, user } = await requireRole("padre", "estudiante");
  const values = bankValues(formData);
  const parsed = paymentReportInputSchema.safeParse({ chargeIds: formData.getAll("chargeIds"), ...values });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const payment =
      user.role === "estudiante"
        ? await academic.reportMyPayment(accessToken, parsed.data)
        : await academic.reportChildPayment(
            accessToken,
            z.uuid().parse(formData.get("studentId")),
            parsed.data,
          );
    revalidatePath("/panel/pagos", "layout");
    return {
      ok: true,
      paymentId: payment.id,
      message: "Aviso enviado. El centro lo revisa en el banco y te deja el recibo aquí.",
    };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

export async function withdrawReportAction(formData: FormData) {
  const { accessToken } = await requireRole("padre", "estudiante");
  await academic.withdrawReport(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/pagos", "layout");
}

/** La oficina encontró el dinero en el banco: se confirma y se numera el recibo. */
export async function confirmReportAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await office();
  try {
    const p = await academic.confirmReport(accessToken, z.uuid().parse(formData.get("id")));
    revalidatePath("/panel/pagos", "layout");
    return { ok: true, message: `Confirmado: recibo ${p.receiptNumber} de ${p.studentName}.` };
  } catch (err) {
    return fromServiceError(err);
  }
}

export async function rejectReportAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await office();
  const parsed = rejectPaymentSchema.safeParse({ reason: formData.get("reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await academic.rejectReport(accessToken, z.uuid().parse(formData.get("id")), parsed.data.reason);
    revalidatePath("/panel/pagos", "layout");
    return { ok: true, message: "Aviso rechazado. La familia ve el motivo en su estado de cuenta." };
  } catch (err) {
    return fromServiceError(err);
  }
}

export async function saveBankInfoAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const parsed = bankInfoInputSchema.safeParse({ bankInfo: formData.get("bankInfo") ?? "" });
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await academic.saveBankInfo(accessToken, parsed.data.bankInfo);
  } catch (err) {
    return fromServiceError(err);
  }
  revalidatePath("/panel/pagos", "layout");
  return { ok: true, message: "Guardado. Las familias ven estas cuentas al avisar un pago." };
}

export async function voidPaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const parsed = voidPaymentSchema.safeParse({ reason: formData.get("reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await academic.voidPayment(accessToken, z.uuid().parse(formData.get("id")), parsed.data.reason);
  } catch (err) {
    return fromServiceError(err);
  }
  revalidatePath("/panel/pagos", "layout");
  return { ok: true, message: "Pago anulado. Los cobros volvieron a quedar pendientes." };
}

export async function savePaymentSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  return runFormAction(formData, {
    schema: paymentSettingsInputSchema,
    fields: ["enabled", "mode", "apiKey", "apiUser", "apiPassword"],
    build: (v) => ({ ...v, enabled: v.enabled === "on" }),
    submit: async (input) => {
      const saved = await academic.savePaymentSettings(accessToken, input);
      revalidatePath("/panel/pagos", "layout");
      return saved.enabled
        ? `Listo: las familias ya pueden pagar con tarjeta${saved.mode === "sandbox" ? " (modo de prueba: no se cobra de verdad, usa las tarjetas de prueba de Tilopay)" : ""}.`
        : "Guardado. El pago con tarjeta está apagado.";
    },
  });
}

export async function savePaymentRemindersAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  return runFormAction(formData, {
    schema: paymentRemindersInputSchema,
    fields: ["enabled", "daysBefore"],
    build: (v) => ({ ...v, enabled: v.enabled === "on" }),
    submit: async (input) => {
      const saved = await academic.savePaymentReminders(accessToken, input);
      revalidatePath("/panel/pagos", "layout");
      return saved.reminders.enabled
        ? `Listo: CONECTA avisa a las familias ${saved.reminders.daysBefore} ${saved.reminders.daysBefore === 1 ? "día" : "días"} antes de que venza un pago y cuando ya venció.`
        : "Guardado. Los recordatorios automáticos están apagados; puedes recordar a mano desde Pagos.";
    },
  });
}

/** Resultado de «Recordar»: el mensaje para el aviso que aparece y se va. */
export type ReminderResult = { ok: boolean; message: string };

/** Recordar el pago a una familia (con studentId) o a todas las que tienen saldo vencido. */
export async function sendPaymentRemindersAction(studentId?: string): Promise<ReminderResult> {
  const { accessToken } = await office();
  const id = studentId ? z.uuid().safeParse(studentId) : null;
  if (id && !id.success) return { ok: false, message: "Alumno no válido" };
  try {
    const res = await academic.sendPaymentReminders(accessToken, id?.data);
    revalidatePath("/panel/pagos");
    if (studentId) return { ok: true, message: "Listo: a la familia le llega el recordatorio en CONECTA." };
    const families = `${res.students} ${res.students === 1 ? "familia" : "familias"}`;
    const skipped = res.skipped
      ? ` ${res.skipped} no ${res.skipped === 1 ? "lo recibe" : "lo reciben"}: sin cuenta en CONECTA o ya se les recordó hoy.`
      : "";
    return res.students
      ? { ok: true, message: `Recordatorio enviado a ${families}.${skipped}` }
      : { ok: false, message: `No se envió a nadie.${skipped || " No hay saldos vencidos."}` };
  } catch (err) {
    return { ok: false, message: fromServiceError(err).error ?? "No se pudo enviar el recordatorio" };
  }
}

/** La dirección pública de CONECTA a la que vuelve la familia desde Tilopay. */
async function publicBase() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto.split(",")[0]}://${host.split(",")[0]}`;
}

export type CheckoutState = FormState & { checkout?: { url: string } };

/**
 * La familia paga con tarjeta: CONECTA crea la orden y Tilopay devuelve el enlace de su página de pago,
 * a la que la página lleva a la familia.
 */
export async function payOnlineAction(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const { accessToken, user } = await requireRole("padre", "estudiante");
  const studentId = z.uuid().parse(formData.get("studentId"));
  const chargeIds = formData.getAll("chargeIds").map(String);
  const email = String(formData.get("email") ?? "").trim();
  if (!chargeIds.length) return { error: "Marca lo que quieres pagar", values: { email } };
  if (!z.email().safeParse(email).success) {
    return {
      error: "Revisa los campos marcados",
      fields: { email: "Escribe un correo válido para el comprobante" },
      values: { email },
    };
  }
  try {
    const input = { chargeIds, email, returnBase: await publicBase() };
    // El alumno que responde por sí mismo paga lo suyo; la familia, lo de su hijo.
    const { url } =
      user.role === "estudiante"
        ? await academic.payMine(accessToken, input)
        : await academic.payOnline(accessToken, studentId, input);
    return { checkout: { url }, values: { email } };
  } catch (err) {
    return { ...fromServiceError(err), values: { email } };
  }
}
