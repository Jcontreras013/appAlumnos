import {
  amountInWords,
  CONSUMIDOR_FINAL,
  DEADLINE_WARNING_DAYS,
  type FiscalRangeDto,
  type FiscalRangeStatus,
  formatDay,
  type InvoiceDto,
  type InvoiceLine,
  type IssueInvoiceInput,
  invoiceNumber,
  invoiceTotals,
  RANGE_LOW_MIN,
  type TaxKind,
} from "@escolar/shared";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import type { DbOrTx } from "../db/client";
import {
  auditEvents,
  type FiscalRange,
  feeItems,
  fiscalRanges,
  fiscalSettings,
  type Invoice,
  invoices,
  type Payment,
  paymentItems,
  studentCharges,
  students,
} from "../db/schema";
import { withSupportMark } from "./audit";

/** No se puede emitir la factura (sin rango vigente, facturación apagada…): el motivo va a la persona. */
export class InvoiceUnavailable extends Error {
  override name = "InvoiceUnavailable";
}

export async function fiscalOf(db: DbOrTx, schoolId: string) {
  const [row] = await db.select().from(fiscalSettings).where(eq(fiscalSettings.schoolId, schoolId));
  return row ?? null;
}

const usable = (r: FiscalRange, today: string) =>
  r.retiredAt === null && r.nextNumber <= r.rangeTo && r.deadline >= today;

/** El rango con el que sale la siguiente factura: el más viejo que todavía sirve. */
export function activeRange(ranges: readonly FiscalRange[], today: string): FiscalRange | null {
  return (
    [...ranges].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).find((r) => usable(r, today)) ??
    null
  );
}

/** Por qué no hay con qué facturar, en palabras de la oficina. */
export function whyNoRange(ranges: readonly FiscalRange[]): string {
  const live = ranges.filter((r) => r.retiredAt === null);
  if (live.length === 0)
    return "No hay un rango de facturas registrado: la dirección registra el CAI que autorizó la SAR en «Facturación».";
  const latest = [...live].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] as FiscalRange;
  if (latest.nextNumber > latest.rangeTo)
    return "Se terminaron los números del rango autorizado: la dirección registra el nuevo CAI que dé la SAR.";
  return `La fecha límite de emisión del CAI (${formatDay(latest.deadline)}) ya pasó: la dirección registra el nuevo CAI que dé la SAR.`;
}

export function rangeStatus(r: FiscalRange, today: string, activeId: string | null): FiscalRangeStatus {
  if (r.retiredAt) return "retirado";
  if (r.nextNumber > r.rangeTo) return "agotado";
  if (r.deadline < today) return "vencido";
  return r.id === activeId ? "activo" : "en_espera";
}

export function rangeDto(r: FiscalRange, today: string, activeId: string | null): FiscalRangeDto {
  const used = r.nextNumber - r.rangeFrom;
  return {
    id: r.id,
    cai: r.cai,
    establishment: r.establishment,
    emissionPoint: r.emissionPoint,
    rangeFrom: r.rangeFrom,
    rangeTo: r.rangeTo,
    label: `${invoiceNumber(r.establishment, r.emissionPoint, r.rangeFrom, r.docType)} al ${invoiceNumber(r.establishment, r.emissionPoint, r.rangeTo, r.docType)}`,
    deadline: r.deadline,
    nextNumber: r.nextNumber,
    used,
    remaining: Math.max(0, r.rangeTo - r.nextNumber + 1),
    status: rangeStatus(r, today, activeId),
    createdByName: r.createdByName,
    createdAt: r.createdAt.toISOString(),
  };
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Avisos para la dirección antes de que se quede sin poder facturar. */
export function rangeWarnings(ranges: readonly FiscalRange[], today: string, enabled: boolean): string[] {
  if (!enabled) return [];
  const active = activeRange(ranges, today);
  if (!active) return [whyNoRange(ranges)];
  // Lo que queda entre todos los rangos vigentes (uno en espera ya cubre al que se acaba).
  const live = ranges.filter((r) => usable(r, today));
  const remaining = live.reduce((sum, r) => sum + (r.rangeTo - r.nextNumber + 1), 0);
  const size = active.rangeTo - active.rangeFrom + 1;
  const warnings: string[] = [];
  if (remaining <= Math.max(RANGE_LOW_MIN, Math.ceil(size / 10)))
    warnings.push(
      `Quedan ${remaining} ${remaining === 1 ? "número" : "números"} de factura. Pide a la SAR el siguiente rango y regístralo aquí.`,
    );
  const lastDeadline = live
    .map((r) => r.deadline)
    .sort()
    .at(-1) as string;
  const days = daysBetween(today, lastDeadline);
  if (days <= DEADLINE_WARNING_DAYS)
    warnings.push(
      days === 0
        ? "Hoy es el último día para emitir facturas con el CAI vigente."
        : `La fecha límite de emisión del CAI es el ${formatDay(lastDeadline)} (en ${days} ${days === 1 ? "día" : "días"}). Pide a la SAR el nuevo CAI.`,
    );
  return warnings;
}

/** Los renglones de la factura de un pago, con el ISV de cada cobro. */
async function linesOf(tx: DbOrTx, paymentId: string): Promise<InvoiceLine[]> {
  const rows = await tx
    .select({ name: paymentItems.name, amountCents: paymentItems.amountCents, taxKind: feeItems.taxKind })
    .from(paymentItems)
    .innerJoin(studentCharges, eq(studentCharges.id, paymentItems.chargeId))
    .innerJoin(feeItems, eq(feeItems.id, studentCharges.feeItemId))
    .where(eq(paymentItems.paymentId, paymentId))
    .orderBy(asc(paymentItems.name));
  return rows.map((r) => ({
    description: r.name,
    quantity: 1,
    unitCents: r.amountCents,
    discountCents: 0,
    taxKind: r.taxKind as TaxKind,
    totalCents: r.amountCents,
  }));
}

/** Un pago de prueba de Tilopay (no entró dinero): no lleva factura. */
export const isTestPayment = (p: Payment) => Boolean(p.reference?.includes("PAGO DE PRUEBA"));

/**
 * Emite la factura de un pago confirmado con el siguiente número del rango vigente. Va dentro de la
 * misma transacción que lo demás: si algo falla, el número no se gasta.
 */
export async function issueInvoice(
  tx: DbOrTx,
  input: {
    schoolId: string;
    payment: Payment;
    today: string;
    byUserId: string | null;
    byName: string;
    buyer?: IssueInvoiceInput;
  },
): Promise<Invoice> {
  const { schoolId, payment, today } = input;
  const settings = await fiscalOf(tx, schoolId);
  if (!settings?.enabled) throw new InvoiceUnavailable("La facturación con CAI no está activa en el centro.");
  if (payment.status !== "confirmado") throw new InvoiceUnavailable("Solo se factura un pago confirmado.");
  if (isTestPayment(payment)) throw new InvoiceUnavailable("Un pago de prueba no lleva factura.");
  // Una factura a la vez por centro: los números salen en orden y sin repetirse.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`factura:${schoolId}`}))`);
  const [current] = await tx
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.paymentId, payment.id), eq(invoices.status, "emitida")));
  if (current) throw new InvoiceUnavailable("Ese pago ya tiene su factura.");
  const ranges = await tx.select().from(fiscalRanges).where(eq(fiscalRanges.schoolId, schoolId));
  const range = activeRange(ranges, today);
  if (!range) throw new InvoiceUnavailable(whyNoRange(ranges));

  const [student] = await tx
    .select()
    .from(students)
    .where(and(eq(students.schoolId, schoolId), eq(students.id, payment.studentId)));
  if (!student) throw new InvoiceUnavailable("Alumno no encontrado");
  const lines = await linesOf(tx, payment.id);
  if (!lines.length) throw new InvoiceUnavailable("El pago no tiene conceptos que facturar.");
  const totals = invoiceTotals(lines);
  // A nombre de quien se pidió al emitir; si no, de quien la familia dejó guardado; si no, consumidor final.
  const typedName = input.buyer?.buyerName;
  const buyerName = typedName ?? student.billingName ?? CONSUMIDOR_FINAL;
  const buyerRtn = typedName
    ? (input.buyer?.buyerRtn ?? null)
    : (input.buyer?.buyerRtn ?? student.billingRtn);

  const number = range.nextNumber;
  const [taken] = await tx
    .update(fiscalRanges)
    .set({ nextNumber: number + 1 })
    .where(
      and(
        eq(fiscalRanges.id, range.id),
        eq(fiscalRanges.nextNumber, number),
        lte(fiscalRanges.nextNumber, range.rangeTo),
      ),
    )
    .returning({ id: fiscalRanges.id });
  if (!taken) throw new Error("El rango de facturas cambió mientras se emitía");
  const [row] = await tx
    .insert(invoices)
    .values({
      schoolId,
      rangeId: range.id,
      paymentId: payment.id,
      studentId: student.id,
      number,
      fullNumber: invoiceNumber(range.establishment, range.emissionPoint, number, range.docType),
      cai: range.cai,
      rangeFrom: invoiceNumber(range.establishment, range.emissionPoint, range.rangeFrom, range.docType),
      rangeTo: invoiceNumber(range.establishment, range.emissionPoint, range.rangeTo, range.docType),
      deadline: range.deadline,
      issuer: {
        rtn: settings.rtn,
        legalName: settings.legalName,
        tradeName: settings.tradeName,
        address: settings.address,
        phone: settings.phone,
        email: settings.email,
      },
      buyerName,
      buyerRtn,
      studentName: `${student.firstNames} ${student.lastNames}`,
      lines,
      ...totals,
      exemptOrder: input.buyer?.exemptOrder ?? null,
      exoneratedRecord: input.buyer?.exoneratedRecord ?? null,
      sagRecord: input.buyer?.sagRecord ?? null,
      byUserId: input.byUserId,
      byName: input.byName,
    })
    .returning();
  if (!row) throw new Error("No se emitió la factura");
  return row;
}

/**
 * Al confirmar un pago: si el centro factura en automático, sale su factura. Si no se puede (sin rango
 * vigente), el pago se confirma igual y queda en la bitácora por qué no salió; la oficina la emite
 * después desde el recibo.
 */
export async function autoInvoice(
  tx: DbOrTx,
  input: {
    schoolId: string;
    payment: Payment;
    today: string;
    byUserId: string | null;
    byName: string;
    /** La petición de la persona que registró el pago (null si lo confirmó la pasarela). */
    request?: FastifyRequest | null;
  },
): Promise<Invoice | null> {
  const settings = await fiscalOf(tx, input.schoolId);
  if (!settings?.enabled || !settings.autoIssue || isTestPayment(input.payment)) return null;
  try {
    return await issueInvoice(tx, input);
  } catch (error) {
    if (!(error instanceof InvoiceUnavailable)) throw error;
    await tx.insert(auditEvents).values({
      schoolId: input.schoolId,
      actorUserId: input.byUserId,
      action: "invoice.not_issued",
      entityType: "payment",
      entityId: input.payment.id,
      data: withSupportMark(input.request ?? null, { reason: error.message }),
    });
    return null;
  }
}

/** Anula la factura vigente de un pago (al anular el pago). Devuelve las anuladas. */
export async function voidPaymentInvoices(
  tx: DbOrTx,
  schoolId: string,
  paymentId: string,
  reason: string,
  byName: string,
) {
  return tx
    .update(invoices)
    .set({ status: "anulada", voidedAt: new Date(), voidReason: reason, voidedByName: byName })
    .where(
      and(eq(invoices.schoolId, schoolId), eq(invoices.paymentId, paymentId), eq(invoices.status, "emitida")),
    )
    .returning();
}

export function invoiceDto(row: Invoice, receiptNumber: number | null): InvoiceDto {
  return {
    id: row.id,
    paymentId: row.paymentId,
    receiptNumber,
    number: row.fullNumber,
    cai: row.cai,
    rangeFrom: row.rangeFrom,
    rangeTo: row.rangeTo,
    deadline: row.deadline,
    issuedAt: row.issuedAt.toISOString(),
    issuer: row.issuer,
    buyerName: row.buyerName,
    buyerRtn: row.buyerRtn,
    studentName: row.studentName,
    lines: row.lines,
    discountCents: row.discountCents,
    exemptCents: row.exemptCents,
    exoneratedCents: row.exoneratedCents,
    taxed15Cents: row.taxed15Cents,
    taxed18Cents: row.taxed18Cents,
    isv15Cents: row.isv15Cents,
    isv18Cents: row.isv18Cents,
    totalCents: row.totalCents,
    amountInWords: amountInWords(row.totalCents),
    exemptOrder: row.exemptOrder,
    exoneratedRecord: row.exoneratedRecord,
    sagRecord: row.sagRecord,
    status: row.status === "anulada" ? "anulada" : "emitida",
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidReason: row.voidReason,
    voidedByName: row.voidedByName,
    byName: row.byName,
  };
}
