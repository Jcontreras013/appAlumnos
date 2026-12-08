"use server";

import {
  billingInputSchema,
  fiscalRangeInputSchema,
  fiscalSettingsInputSchema,
  issueInvoiceSchema,
  voidInvoiceSchema,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { fromServiceError, fromZodError, runFormAction } from "@/lib/forms";

/** Facturación con CAI: datos del emisor y rangos (dirección), emitir y anular facturas, «Facturar a». */

export async function saveFiscalSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  return runFormAction(formData, {
    schema: fiscalSettingsInputSchema,
    fields: ["enabled", "autoIssue", "rtn", "legalName", "tradeName", "address", "phone", "email"],
    build: (v) => ({ ...v, enabled: v.enabled === "on", autoIssue: v.autoIssue === "on" }),
    submit: async (input) => {
      const saved = await academic.saveFiscalSettings(accessToken, input);
      revalidatePath("/panel/pagos", "layout");
      if (!saved.enabled) return "Guardado. La facturación está apagada: los pagos salen solo con recibo.";
      return saved.activeRangeId
        ? "Guardado. Los pagos ya salen con su factura."
        : "Guardado. Falta registrar el CAI con el rango que autorizó la SAR.";
    },
  });
}

export async function addFiscalRangeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  return runFormAction(formData, {
    schema: fiscalRangeInputSchema,
    fields: ["cai", "establishment", "emissionPoint", "rangeFrom", "rangeTo", "deadline", "nextNumber"],
    submit: async (input) => {
      await academic.addFiscalRange(accessToken, input);
      revalidatePath("/panel/pagos", "layout");
      return "Rango registrado. Las facturas siguen esta numeración.";
    },
  });
}

export async function retireFiscalRangeAction(formData: FormData) {
  const { accessToken } = await requireRole("admin");
  await academic.retireFiscalRange(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/pagos", "layout");
}

export type IssueState = FormState & { invoiceId?: string };

export async function issueInvoiceAction(_prev: IssueState, formData: FormData): Promise<IssueState> {
  const { accessToken } = await requireRole("admin", "secretaria");
  const paymentId = z.uuid().safeParse(formData.get("paymentId"));
  if (!paymentId.success) return { error: "Pago no encontrado" };
  const fields = ["buyerName", "buyerRtn", "exemptOrder", "exoneratedRecord", "sagRecord"] as const;
  const values = Object.fromEntries(fields.map((f) => [f, String(formData.get(f) ?? "")]));
  const parsed = issueInvoiceSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const invoice = await academic.issueInvoice(accessToken, paymentId.data, parsed.data);
    revalidatePath("/panel/pagos", "layout");
    return { ok: true, message: `Factura ${invoice.number} emitida.`, invoiceId: invoice.id };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

export async function voidInvoiceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const parsed = voidInvoiceSchema.safeParse({ reason: formData.get("reason") });
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const invoice = await academic.voidInvoice(
      accessToken,
      z.uuid().parse(formData.get("id")),
      parsed.data.reason,
    );
    revalidatePath("/panel/pagos", "layout");
    return { ok: true, message: `Factura ${invoice.number} anulada. Su número no se vuelve a usar.` };
  } catch (err) {
    return fromServiceError(err);
  }
}

export async function saveBillingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireRole("admin", "secretaria", "padre", "estudiante");
  const studentId = String(formData.get("studentId") ?? "");
  return runFormAction(formData, {
    schema: billingInputSchema,
    fields: ["name", "rtn"],
    submit: async (input) => {
      const role = session.user.role;
      const who =
        role === "estudiante"
          ? ("me" as const)
          : {
              studentId: z.uuid().parse(studentId),
              as: role === "padre" ? ("family" as const) : ("office" as const),
            };
      const saved = await academic.saveBilling(session.accessToken, who, input);
      revalidatePath("/panel/pagos", "layout");
      return saved.name
        ? `Las facturas salen a nombre de ${saved.name}${saved.rtn ? ` (RTN ${saved.rtn})` : ""}.`
        : "Las facturas salen a «Consumidor final».";
    },
  });
}
