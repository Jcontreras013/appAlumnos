import { badRequest, conflict, notFound, parseOrThrow, requireRole, tenantOf } from "@escolar/service-kit";
import {
  type BillingDto,
  billingInputSchema,
  type FiscalSettingsDto,
  fiscalRangeInputSchema,
  fiscalSettingsInputSchema,
  type InvoiceBookDto,
  type InvoiceDto,
  invoicesQuerySchema,
  invoiceTotals,
  issueInvoiceSchema,
  voidInvoiceSchema,
} from "@escolar/shared";
import { and, asc, desc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import { fiscalRanges, fiscalSettings, type Invoice, invoices, payments, students } from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { childrenOf, studentOf } from "../lib/family";
import {
  activeRange,
  fiscalOf,
  InvoiceUnavailable,
  invoiceDto,
  issueInvoice,
  rangeDto,
  rangeWarnings,
} from "../lib/invoicing";

const idParams = z.object({ id: z.uuid() });
/** Honduras está siempre en UTC-6: el mes de la factura se cuenta en hora de Honduras. */
const monthStart = (month: string) => new Date(`${month}-01T06:00:00Z`);
const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/**
 * Facturación con CAI: los datos del centro como emisor, los rangos que autoriza la SAR, emitir y
 * anular facturas, el libro de ventas del mes y a nombre de quién se factura a cada alumno.
 */
export async function invoicingRoutes(app: FastifyInstance, deps: AcademicDeps) {
  const { db } = deps;
  const director = { preHandler: [app.authenticate, requireRole("admin")] };
  const office = { preHandler: [app.authenticate, requireRole("admin", "secretaria")] };
  const anyone = {
    preHandler: [app.authenticate, requireRole("padre", "estudiante", "admin", "secretaria")],
  };

  async function settingsDto(tx: DbOrTx, schoolId: string): Promise<FiscalSettingsDto> {
    const [settings, ranges] = await Promise.all([
      fiscalOf(tx, schoolId),
      tx
        .select()
        .from(fiscalRanges)
        .where(eq(fiscalRanges.schoolId, schoolId))
        .orderBy(desc(fiscalRanges.createdAt)),
    ]);
    const today = deps.today();
    const active = activeRange(ranges, today);
    return {
      enabled: settings?.enabled ?? false,
      autoIssue: settings?.autoIssue ?? true,
      rtn: settings?.rtn ?? "",
      legalName: settings?.legalName ?? "",
      tradeName: settings?.tradeName ?? null,
      address: settings?.address ?? "",
      phone: settings?.phone ?? "",
      email: settings?.email ?? null,
      ranges: ranges.map((r) => rangeDto(r, today, active?.id ?? null)),
      activeRangeId: active?.id ?? null,
      warnings: rangeWarnings(ranges, today, settings?.enabled ?? false),
    };
  }

  /** El recibo de cada factura (para mostrarlo junto a ella). */
  async function withReceipts(tx: DbOrTx, rows: Invoice[]): Promise<InvoiceDto[]> {
    const ids = [...new Set(rows.map((r) => r.paymentId).filter((id): id is string => id !== null))];
    const receipts = ids.length
      ? await tx
          .select({ id: payments.id, receiptNumber: payments.receiptNumber })
          .from(payments)
          .where(inArray(payments.id, ids))
      : [];
    const receiptOf = new Map(receipts.map((p) => [p.id, p.receiptNumber]));
    return rows.map((r) => invoiceDto(r, r.paymentId ? (receiptOf.get(r.paymentId) ?? null) : null));
  }

  // ── Configuración (dirección) ──
  // La secretaría también lo ve (para saber si el recibo lleva factura); solo la dirección lo cambia.
  app.get("/fiscal-settings", office, async (request) => settingsDto(db, tenantOf(request)));

  app.put("/fiscal-settings", director, async (request): Promise<FiscalSettingsDto> => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(fiscalSettingsInputSchema, request.body);
    const values = {
      enabled: input.enabled,
      autoIssue: input.autoIssue,
      rtn: input.rtn,
      legalName: input.legalName,
      tradeName: input.tradeName ?? null,
      address: input.address,
      phone: input.phone,
      email: input.email ?? null,
      updatedByUserId: request.auth.userId,
      updatedAt: new Date(),
    };
    await db.transaction(async (tx) => {
      await tx
        .insert(fiscalSettings)
        .values({ schoolId, ...values })
        .onConflictDoUpdate({ target: fiscalSettings.schoolId, set: values });
      await audit(tx, request, {
        action: "fiscal_settings.updated",
        data: { enabled: input.enabled, autoIssue: input.autoIssue, rtn: input.rtn },
      });
    });
    return settingsDto(db, schoolId);
  });

  app.post("/fiscal-ranges", director, async (request, reply): Promise<FiscalSettingsDto> => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(fiscalRangeInputSchema, request.body);
    if (input.deadline < deps.today())
      throw badRequest("La fecha límite de emisión ya pasó: con ese CAI ya no se puede facturar", {
        fields: [{ path: "deadline", message: "Ya pasó" }],
      });
    await db.transaction(async (tx) => {
      // Dos rangos del mismo punto de emisión no pueden compartir números.
      const overlapping = await tx
        .select({ cai: fiscalRanges.cai })
        .from(fiscalRanges)
        .where(
          and(
            eq(fiscalRanges.schoolId, schoolId),
            eq(fiscalRanges.establishment, input.establishment),
            eq(fiscalRanges.emissionPoint, input.emissionPoint),
            isNull(fiscalRanges.retiredAt),
            gte(fiscalRanges.rangeTo, input.rangeFrom),
            lt(fiscalRanges.rangeFrom, input.rangeTo + 1),
          ),
        );
      if (overlapping.length)
        throw conflict(
          `Ese rango comparte números con el del CAI ${overlapping[0]?.cai}. Revisa el inicio y el final que dice la autorización de la SAR.`,
        );
      const [same] = await tx
        .select({ id: fiscalRanges.id })
        .from(fiscalRanges)
        .where(and(eq(fiscalRanges.schoolId, schoolId), eq(fiscalRanges.cai, input.cai)));
      if (same) throw conflict("Ese CAI ya está registrado");
      const [created] = await tx
        .insert(fiscalRanges)
        .values({
          schoolId,
          cai: input.cai,
          establishment: input.establishment,
          emissionPoint: input.emissionPoint,
          rangeFrom: input.rangeFrom,
          rangeTo: input.rangeTo,
          deadline: input.deadline,
          nextNumber: input.nextNumber ?? input.rangeFrom,
          createdByUserId: request.auth.userId,
          createdByName: request.auth.name,
        })
        .returning();
      if (!created) throw new Error("No se registró el rango");
      await audit(tx, request, {
        action: "fiscal_range.created",
        entityType: "fiscal_range",
        entityId: created.id,
        data: {
          cai: input.cai,
          from: input.rangeFrom,
          to: input.rangeTo,
          next: created.nextNumber,
          deadline: input.deadline,
        },
      });
    });
    return reply.status(201).send(await settingsDto(db, schoolId));
  });

  /** Dar de baja un rango mal registrado: ya no se usa (lo emitido con él queda igual). */
  app.post("/fiscal-ranges/:id/retire", director, async (request): Promise<FiscalSettingsDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(fiscalRanges)
        .set({ retiredAt: new Date() })
        .where(
          and(eq(fiscalRanges.schoolId, schoolId), eq(fiscalRanges.id, id), isNull(fiscalRanges.retiredAt)),
        )
        .returning();
      if (!row) throw notFound("Rango no encontrado");
      await audit(tx, request, {
        action: "fiscal_range.retired",
        entityType: "fiscal_range",
        entityId: id,
        data: { cai: row.cai, nextNumber: row.nextNumber },
      });
    });
    return settingsDto(db, schoolId);
  });

  // ── Facturas ──
  /** Emitir la factura de un pago (si no salió sola, o para volver a emitirla tras anularla). */
  app.post("/payments/:id/invoice", office, async (request, reply): Promise<InvoiceDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const buyer = parseOrThrow(issueInvoiceSchema, request.body ?? {});
    const row = await db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.schoolId, schoolId), eq(payments.id, id)))
        .for("update");
      if (!payment) throw notFound("Pago no encontrado");
      try {
        const invoice = await issueInvoice(tx, {
          schoolId,
          payment,
          today: deps.today(),
          byUserId: request.auth.userId,
          byName: request.auth.name,
          buyer,
        });
        await audit(tx, request, {
          action: "invoice.issued",
          entityType: "invoice",
          entityId: invoice.id,
          data: { number: invoice.fullNumber, paymentId: id, totalCents: invoice.totalCents },
        });
        return { invoice, receiptNumber: payment.receiptNumber };
      } catch (error) {
        if (error instanceof InvoiceUnavailable) throw conflict(error.message);
        throw error;
      }
    });
    return reply.status(201).send(invoiceDto(row.invoice, row.receiptNumber));
  });

  /** La factura: la oficina, o la familia o el alumno si es suya. */
  app.get("/invoices/:id", anyone, async (request): Promise<InvoiceDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.schoolId, schoolId), eq(invoices.id, id)));
    if (!row) throw notFound("Factura no encontrada");
    if (
      request.auth.role === "padre" &&
      !(await childrenOf(db, schoolId, request.auth.userId)).includes(row.studentId)
    )
      throw notFound("Factura no encontrada");
    if (
      request.auth.role === "estudiante" &&
      (await studentOf(db, schoolId, request.auth.userId)) !== row.studentId
    )
      throw notFound("Factura no encontrada");
    const [dto] = await withReceipts(db, [row]);
    if (!dto) throw notFound("Factura no encontrada");
    return dto;
  });

  /** Anular una factura (por ejemplo, salió a nombre equivocado): conserva su número; el pago sigue. */
  app.post("/invoices/:id/void", director, async (request): Promise<InvoiceDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const { reason } = parseOrThrow(voidInvoiceSchema, request.body);
    const row = await db.transaction(async (tx) => {
      const [voided] = await tx
        .update(invoices)
        .set({ status: "anulada", voidedAt: new Date(), voidReason: reason, voidedByName: request.auth.name })
        .where(and(eq(invoices.schoolId, schoolId), eq(invoices.id, id), eq(invoices.status, "emitida")))
        .returning();
      if (!voided) throw notFound("Factura vigente no encontrada");
      await audit(tx, request, {
        action: "invoice.voided",
        entityType: "invoice",
        entityId: id,
        data: { number: voided.fullNumber, reason },
      });
      return voided;
    });
    const [dto] = await withReceipts(db, [row]);
    if (!dto) throw new Error("No se encontró la factura");
    return dto;
  });

  /** Libro de ventas: las facturas del mes (hora de Honduras) con sus totales, para el contador. */
  app.get("/invoices", office, async (request): Promise<InvoiceBookDto> => {
    const schoolId = tenantOf(request);
    const { mes } = parseOrThrow(invoicesQuerySchema, request.query);
    const month = mes ?? deps.today().slice(0, 7);
    const rows = await db
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.schoolId, schoolId),
          gte(invoices.issuedAt, monthStart(month)),
          lt(invoices.issuedAt, monthStart(nextMonth(month))),
        ),
      )
      .orderBy(asc(invoices.issuedAt), asc(invoices.number));
    const issued = rows.filter((r) => r.status === "emitida");
    return {
      month,
      invoices: await withReceipts(db, rows),
      totals: invoiceTotals(issued.flatMap((r) => r.lines)),
      issued: issued.length,
      voided: rows.length - issued.length,
    };
  });

  // ── A nombre de quién se factura ──
  async function saveBilling(
    request: FastifyRequest,
    schoolId: string,
    studentId: string,
  ): Promise<BillingDto> {
    const input = parseOrThrow(billingInputSchema, request.body);
    const billing = { billingName: input.name ?? null, billingRtn: input.rtn ?? null };
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(students)
        .set({ ...billing, updatedAt: new Date() })
        .where(and(eq(students.schoolId, schoolId), eq(students.id, studentId)))
        .returning({ id: students.id });
      if (!row) throw notFound("Alumno no encontrado");
      await audit(tx, request, {
        action: "student.billing_updated",
        entityType: "student",
        entityId: studentId,
        data: { name: billing.billingName, hasRtn: billing.billingRtn !== null },
      });
    });
    return { name: billing.billingName, rtn: billing.billingRtn };
  }

  app.put("/students/:id/billing", office, async (request) => {
    const { id } = parseOrThrow(idParams, request.params);
    return saveBilling(request, tenantOf(request), id);
  });

  app.put(
    "/family/children/:id/billing",
    { preHandler: [app.authenticate, requireRole("padre")] },
    async (request) => {
      const schoolId = tenantOf(request);
      const { id } = parseOrThrow(idParams, request.params);
      if (!(await childrenOf(db, schoolId, request.auth.userId)).includes(id))
        throw notFound("Alumno no encontrado");
      return saveBilling(request, schoolId, id);
    },
  );

  app.put(
    "/student/me/billing",
    { preHandler: [app.authenticate, requireRole("estudiante")] },
    async (request) => {
      const schoolId = tenantOf(request);
      const id = await studentOf(db, schoolId, request.auth.userId);
      if (!id) throw notFound("Alumno no encontrado");
      return saveBilling(request, schoolId, id);
    },
  );
}
