import { randomBytes } from "node:crypto";
import {
  ApiError,
  badRequest,
  conflict,
  contentDispositionFor,
  forbidden,
  notFound,
  parseOrThrow,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  type BalanceRowDto,
  bankInfoInputSchema,
  type ChargeDto,
  DEFAULT_PAYMENT_REMINDERS,
  type FeeDto,
  type FeeScope,
  feeInputSchema,
  isBankMethod,
  MANUAL_REMINDER_COOLDOWN_HOURS,
  MAX_NOTICE_TARGETS,
  type MonthCollectionDto,
  type OnlinePaymentStartDto,
  officePaymentInputSchema,
  onlinePaymentInputSchema,
  type PaymentDto,
  type PaymentMethod,
  type PaymentSettingsDto,
  type PaymentStatus,
  paymentRemindersInputSchema,
  paymentReportInputSchema,
  paymentSettingsInputSchema,
  type ReceivedReportDto,
  receivedQuerySchema,
  rejectPaymentSchema,
  type SendRemindersResultDto,
  type StudentAccountDto,
  sendRemindersInputSchema,
  type TaxKind,
  voidPaymentSchema,
} from "@escolar/shared";
import { and, asc, desc, eq, gt, inArray, isNull, max, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import {
  auditEvents,
  enrollments,
  feeItems,
  grades,
  invoices,
  type Payment,
  paymentItems,
  paymentReminders,
  paymentSettings,
  payments,
  sections,
  studentCharges,
  students,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { childrenOf, studentOf } from "../lib/family";
import { bearerOf } from "../lib/identity-client";
import { autoInvoice, fiscalOf, voidPaymentInvoices } from "../lib/invoicing";
import { accountsByKind, chunks, familyAccountsOf } from "../lib/payment-reminders";
import { findCurrentYear, sectionLabel } from "../lib/queries";
import { openSecret, sealSecret } from "../lib/secret-box";
import { consultOrder, createPaymentLink, type TilopayAccount, TilopayError } from "../lib/tilopay";
import { storeUpload } from "../lib/uploads";

const idParams = z.object({ id: z.uuid() });
const schoolParams = z.object({ schoolId: z.uuid() });
const balanceQuery = z.object({ sectionId: z.uuid().optional() });
/**
 * El regreso desde Tilopay: la orden y el `code` que Tilopay puso en la dirección (1 = aprobado). El
 * código solo sirve de pista; el pago se confirma preguntándole a Tilopay.
 */
const completeSchema = z.object({
  orderId: z.string().min(4).max(40),
  code: z.string().max(10).optional(),
  cancelled: z.boolean().optional(),
});

const todayIso = (today: () => string) => today();
/** Minutos que un pago con tarjeta abierto «aparta» sus cobros (la persona está en la página de pago). */
const ONLINE_HOLD_MINUTES = 30;
/** Foto o PDF del comprobante de un depósito. */
const PROOF_MAX_BYTES = 10 * 1024 * 1024;
/** Días que la familia sigue viendo un aviso rechazado (con su motivo). */
const REJECTED_VISIBLE_DAYS = 60;
/** Máximo de pagos en el reporte de lo recibido (más que eso: un rango más corto). */
const RECEIVED_MAX = 3000;
/** Número de referencia sin espacios, guiones ni mayúsculas/minúsculas, para hallar repetidos. */
const referenceKey = (reference: string) => reference.toUpperCase().replace(/[^0-9A-Z]/g, "");

/**
 * Pagos de las familias al centro: cobros (por centro, grado, sección o alumno), estado de cuenta, pagos
 * en la oficina y con tarjeta en línea (página de pago de Tilopay), recibos numerados.
 */
export async function paymentRoutes(app: FastifyInstance, deps: AcademicDeps) {
  const { db, paymentsKey, files } = deps;
  const office = { preHandler: [app.authenticate, requireRole("admin", "secretaria")] };
  const director = { preHandler: [app.authenticate, requireRole("admin")] };
  const family = { preHandler: [app.authenticate, requireRole("padre")] };
  const anyone = {
    preHandler: [app.authenticate, requireRole("padre", "estudiante", "admin", "secretaria")],
  };
  const student = { preHandler: [app.authenticate, requireRole("estudiante")] };

  // ── Ayudantes ──
  const studentName = (s: { firstNames: string; lastNames: string }) => `${s.firstNames} ${s.lastNames}`;

  /** Sección actual (año vigente) de cada alumno. */
  async function currentSections(tx: DbOrTx, schoolId: string, studentIds: string[]) {
    const year = await findCurrentYear(tx, schoolId);
    if (!year || !studentIds.length) return new Map<string, { id: string; label: string }>();
    const rows = await tx
      .select({ studentId: enrollments.studentId, id: sections.id, name: sections.name, grade: grades.name })
      .from(enrollments)
      .innerJoin(sections, eq(sections.id, enrollments.sectionId))
      .innerJoin(grades, eq(grades.id, sections.gradeId))
      .where(
        and(
          eq(enrollments.schoolYearId, year.id),
          eq(enrollments.status, "activa"),
          inArray(enrollments.studentId, studentIds),
        ),
      );
    return new Map(rows.map((r) => [r.studentId, { id: r.id, label: sectionLabel(r.grade, r.name) }]));
  }

  async function studentOrThrow(tx: DbOrTx, schoolId: string, id: string) {
    const [student] = await tx
      .select()
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.id, id)));
    if (!student) throw notFound("Alumno no encontrado");
    return student;
  }

  async function paymentDtos(tx: DbOrTx, schoolId: string, rows: Payment[]): Promise<PaymentDto[]> {
    if (!rows.length) return [];
    const ids = rows.map((p) => p.id);
    const studentIds = [...new Set(rows.map((p) => p.studentId))];
    const [items, people, sectionsOf, invoiceRows] = await Promise.all([
      tx.select().from(paymentItems).where(inArray(paymentItems.paymentId, ids)),
      tx.select().from(students).where(inArray(students.id, studentIds)),
      currentSections(tx, schoolId, studentIds),
      tx
        .select({
          id: invoices.id,
          paymentId: invoices.paymentId,
          number: invoices.fullNumber,
          status: invoices.status,
        })
        .from(invoices)
        .where(and(eq(invoices.schoolId, schoolId), inArray(invoices.paymentId, ids)))
        .orderBy(desc(invoices.issuedAt)),
    ]);
    const nameOf = new Map(people.map((s) => [s.id, studentName(s)]));
    // La factura vigente del pago; si todas se anularon, la última.
    const invoiceOf = new Map<string, { id: string; number: string; status: "emitida" | "anulada" }>();
    for (const inv of invoiceRows) {
      if (!inv.paymentId) continue;
      const seen = invoiceOf.get(inv.paymentId);
      if (!seen || (seen.status === "anulada" && inv.status === "emitida"))
        invoiceOf.set(inv.paymentId, {
          id: inv.id,
          number: inv.number,
          status: inv.status === "anulada" ? "anulada" : "emitida",
        });
    }
    return rows.map((p) => ({
      id: p.id,
      studentId: p.studentId,
      studentName: nameOf.get(p.studentId) ?? "Alumno",
      sectionLabel: sectionsOf.get(p.studentId)?.label ?? null,
      receiptNumber: p.receiptNumber,
      amountCents: p.amountCents,
      method: p.method as PaymentMethod,
      reference: p.reference,
      status: p.status as PaymentStatus,
      byName: p.byName,
      createdAt: p.createdAt.toISOString(),
      confirmedAt: p.confirmedAt?.toISOString() ?? null,
      voidReason: p.voidReason,
      items: items
        .filter((i) => i.paymentId === p.id)
        .map((i) => ({ name: i.name, amountCents: i.amountCents })),
      bank: p.bank,
      paidOn: p.paidOn,
      hasProof: Boolean(p.proofKey),
      invoice: invoiceOf.get(p.id) ?? null,
      reviewedByName: p.reviewedByName,
      reviewedAt: p.reviewedAt?.toISOString() ?? null,
      rejectReason: p.rejectReason,
      reported: p.reviewedByUserId !== null || p.status === "reportado" || p.status === "rechazado",
    }));
  }

  async function settingsOf(tx: DbOrTx, schoolId: string) {
    const [row] = await tx.select().from(paymentSettings).where(eq(paymentSettings.schoolId, schoolId));
    return row ?? null;
  }

  /** La cuenta de Tilopay del centro, con la contraseña abierta (solo en memoria, para llamar a la API). */
  async function gatewayAccount(
    tx: DbOrTx,
    schoolId: string,
  ): Promise<{ test: boolean; account: TilopayAccount } | null> {
    const row = await settingsOf(tx, schoolId);
    if (!row?.enabled || !row.passwordEncrypted || !paymentsKey) return null;
    return {
      test: row.mode !== "produccion",
      account: {
        apiKey: row.apiKey,
        apiUser: row.apiUser,
        apiPassword: openSecret(paymentsKey, row.passwordEncrypted),
      },
    };
  }

  /** Un error de Tilopay llega a la persona como «la pasarela no respondió» (502), con su motivo. */
  async function tilopay<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof TilopayError) throw new ApiError(502, "gateway_error", error.message);
      throw error;
    }
  }

  async function account(tx: DbOrTx, schoolId: string, studentId: string): Promise<StudentAccountDto> {
    const student = await studentOrThrow(tx, schoolId, studentId);
    const today = todayIso(deps.today);
    const [charges, paymentRows, sectionsOf, gateway, reportRows, settings, fiscal] = await Promise.all([
      tx
        .select({ charge: studentCharges, name: feeItems.name })
        .from(studentCharges)
        .innerJoin(feeItems, eq(feeItems.id, studentCharges.feeItemId))
        .where(and(eq(studentCharges.schoolId, schoolId), eq(studentCharges.studentId, studentId)))
        .orderBy(asc(studentCharges.dueOn), asc(feeItems.name)),
      tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.schoolId, schoolId),
            eq(payments.studentId, studentId),
            inArray(payments.status, ["confirmado", "anulado"]),
          ),
        )
        .orderBy(desc(payments.createdAt))
        .limit(50),
      currentSections(tx, schoolId, [studentId]),
      // Solo se ofrece la tarjeta si la cuenta de Tilopay del centro está completa (con su contraseña).
      gatewayAccount(tx, schoolId).catch(() => null),
      // Avisos de depósito por confirmar, y los rechazados recientes (la familia ve el motivo).
      tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.schoolId, schoolId),
            eq(payments.studentId, studentId),
            sql`(${payments.status} = 'reportado' or (${payments.status} = 'rechazado' and ${payments.reviewedAt} > now() - interval '${sql.raw(String(REJECTED_VISIBLE_DAYS))} days'))`,
          ),
        )
        .orderBy(desc(payments.createdAt))
        .limit(20),
      settingsOf(tx, schoolId),
      fiscalOf(tx, schoolId),
    ]);
    const reportItems = reportRows.length
      ? await tx
          .select({ chargeId: paymentItems.chargeId, paymentId: paymentItems.paymentId })
          .from(paymentItems)
          .where(
            inArray(
              paymentItems.paymentId,
              reportRows.filter((r) => r.status === "reportado").map((r) => r.id),
            ),
          )
      : [];
    const inReview = new Set(reportItems.map((i) => i.chargeId));
    const chargeDtos: ChargeDto[] = charges.map(({ charge, name }) => ({
      id: charge.id,
      feeId: charge.feeItemId,
      name,
      amountCents: charge.amountCents,
      dueOn: charge.dueOn,
      status: charge.status as ChargeDto["status"],
      overdue: charge.status === "pendiente" && charge.dueOn < today,
      paidAt: charge.paidAt?.toISOString() ?? null,
      paymentId: charge.paymentId,
      inReview: charge.status === "pendiente" && inReview.has(charge.id),
    }));
    const pending = chargeDtos.filter((c) => c.status === "pendiente");
    return {
      studentId,
      studentName: studentName(student),
      sectionLabel: sectionsOf.get(studentId)?.label ?? null,
      charges: chargeDtos.filter((c) => c.status !== "anulado"),
      payments: await paymentDtos(tx, schoolId, paymentRows),
      pendingCents: pending.reduce((sum, c) => sum + c.amountCents, 0),
      overdueCents: pending.filter((c) => c.overdue).reduce((sum, c) => sum + c.amountCents, 0),
      onlinePayments: gateway !== null,
      reports: await paymentDtos(tx, schoolId, reportRows),
      bankInfo: settings?.bankInfo ?? "",
      invoicing: fiscal?.enabled ?? false,
      billing: { name: student.billingName, rtn: student.billingRtn },
    };
  }

  /** Avisos de depósito o transferencia todavía por confirmar que incluyen alguno de esos cobros. */
  async function reportsInFlight(tx: DbOrTx, schoolId: string, chargeIds: string[]) {
    if (!chargeIds.length) return [];
    return tx
      .select({ id: payments.id, byName: payments.byName })
      .from(payments)
      .innerJoin(paymentItems, eq(paymentItems.paymentId, payments.id))
      .where(
        and(
          eq(payments.schoolId, schoolId),
          eq(payments.status, "reportado"),
          inArray(paymentItems.chargeId, chargeIds),
        ),
      );
  }

  /**
   * El mismo número de depósito o transferencia del mismo banco ya está en otro pago confirmado o en
   * otro aviso por confirmar: casi siempre es el mismo dinero registrado dos veces. Se revisa con un
   * candado por centro para que dos registros a la vez no se cuelen.
   */
  async function assertNewReference(
    tx: DbOrTx,
    schoolId: string,
    input: { method: string; bank?: string | null; reference?: string | null },
    exceptId?: string,
  ) {
    if (!isBankMethod(input.method) || !input.reference) return;
    const key = referenceKey(input.reference);
    if (key.length < 3) return;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`referencia:${schoolId}`}))`);
    const rows = await tx
      .select({
        id: payments.id,
        status: payments.status,
        receiptNumber: payments.receiptNumber,
        bank: payments.bank,
        studentId: payments.studentId,
      })
      .from(payments)
      .where(
        and(
          eq(payments.schoolId, schoolId),
          inArray(payments.method, ["deposito", "transferencia"]),
          inArray(payments.status, ["reportado", "confirmado"]),
          sql`regexp_replace(upper(${payments.reference}), '[^0-9A-Z]', '', 'g') = ${key}`,
        ),
      );
    const bank = (input.bank ?? "").trim().toLowerCase();
    const same = rows.find(
      (r) => r.id !== exceptId && (!r.bank || !bank || r.bank.trim().toLowerCase() === bank),
    );
    if (!same) return;
    const [who] = await tx
      .select({ firstNames: students.firstNames, lastNames: students.lastNames })
      .from(students)
      .where(eq(students.id, same.studentId));
    const name = who ? studentName(who) : "otro alumno";
    throw conflict(
      same.status === "confirmado"
        ? `Ese número de referencia ya está registrado en el recibo ${same.receiptNumber} (${name}). Revisa que no sea el mismo depósito.`
        : `Ese número de referencia ya está en un aviso de pago por confirmar (${name}). Revisa que no sea el mismo depósito.`,
    );
  }

  /**
   * Pagos con tarjeta todavía abiertos (la persona está en la página de Tilopay) que incluyen alguno de
   * esos cobros. Pasada media hora se dan por abandonados.
   */
  async function onlineInFlight(tx: DbOrTx, schoolId: string, chargeIds: string[]) {
    if (!chargeIds.length) return [];
    return tx
      .select({ id: payments.id, byUserId: payments.byUserId, byName: payments.byName })
      .from(payments)
      .innerJoin(paymentItems, eq(paymentItems.paymentId, payments.id))
      .where(
        and(
          eq(payments.schoolId, schoolId),
          eq(payments.status, "pendiente"),
          eq(payments.method, "tarjeta"),
          inArray(paymentItems.chargeId, chargeIds),
          sql`${payments.createdAt} > now() - interval '${sql.raw(String(ONLINE_HOLD_MINUTES))} minutes'`,
        ),
      );
  }

  /** Cargos pendientes del alumno (todos los pedidos deben serlo). */
  async function pendingCharges(tx: DbOrTx, schoolId: string, studentId: string, chargeIds: string[]) {
    const rows = await tx
      .select({ charge: studentCharges, name: feeItems.name })
      .from(studentCharges)
      .innerJoin(feeItems, eq(feeItems.id, studentCharges.feeItemId))
      .where(
        and(
          eq(studentCharges.schoolId, schoolId),
          eq(studentCharges.studentId, studentId),
          inArray(studentCharges.id, chargeIds),
        ),
      )
      .for("update", { of: studentCharges });
    if (rows.length !== new Set(chargeIds).size) throw notFound("Cobro no encontrado");
    if (rows.some((r) => r.charge.status !== "pendiente"))
      throw conflict("Alguno de esos cobros ya no está pendiente");
    return rows;
  }

  /** Siguiente número de recibo del centro (uno a la vez por centro). */
  async function nextReceipt(tx: DbOrTx, schoolId: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`recibo:${schoolId}`}))`);
    const [row] = await tx
      .select({ last: sql<number>`coalesce(max(${payments.receiptNumber}), 0)::int` })
      .from(payments)
      .where(eq(payments.schoolId, schoolId));
    return (row?.last ?? 0) + 1;
  }

  async function markPaid(tx: DbOrTx, payment: Payment) {
    const items = await tx.select().from(paymentItems).where(eq(paymentItems.paymentId, payment.id));
    await tx
      .update(studentCharges)
      .set({ status: "pagado", paymentId: payment.id, paidAt: new Date() })
      .where(
        and(
          inArray(
            studentCharges.id,
            items.map((i) => i.chargeId),
          ),
          eq(studentCharges.status, "pendiente"),
        ),
      );
  }

  // ── Cobros ──
  app.get("/fees", office, async (request): Promise<FeeDto[]> => {
    const schoolId = tenantOf(request);
    const rows = await db
      .select({
        fee: feeItems,
        charges: sql<number>`count(${studentCharges.id}) filter (where ${studentCharges.status} <> 'anulado')::int`,
        paid: sql<number>`count(${studentCharges.id}) filter (where ${studentCharges.status} = 'pagado')::int`,
        collected: sql<number>`coalesce(sum(${studentCharges.amountCents}) filter (where ${studentCharges.status} = 'pagado'), 0)::int`,
        pending: sql<number>`coalesce(sum(${studentCharges.amountCents}) filter (where ${studentCharges.status} = 'pendiente'), 0)::int`,
      })
      .from(feeItems)
      .leftJoin(studentCharges, eq(studentCharges.feeItemId, feeItems.id))
      .where(eq(feeItems.schoolId, schoolId))
      .groupBy(feeItems.id)
      .orderBy(desc(feeItems.dueOn), desc(feeItems.createdAt))
      .limit(300);
    return rows.map(({ fee, charges, paid, collected, pending }) => ({
      id: fee.id,
      name: fee.name,
      amountCents: fee.amountCents,
      dueOn: fee.dueOn,
      scope: fee.scope as FeeScope,
      scopeLabel: fee.scopeLabel,
      taxKind: fee.taxKind as TaxKind,
      createdByName: fee.createdByName,
      createdAt: fee.createdAt.toISOString(),
      cancelled: fee.cancelledAt !== null,
      charges,
      paid,
      collectedCents: collected,
      pendingCents: pending,
    }));
  });

  /** Crea el cobro y un cargo para cada alumno matriculado en su alcance. */
  app.post("/fees", office, async (request, reply) => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(feeInputSchema, request.body);
    const year = await findCurrentYear(db, schoolId);
    if (!year) throw badRequest("Primero configura el año lectivo vigente");
    const active = and(eq(enrollments.schoolYearId, year.id), eq(enrollments.status, "activa"));
    let studentIds: string[];
    let scopeLabel = "Todo el centro";
    if (input.scope === "alumno") {
      const student = await studentOrThrow(db, schoolId, input.targetId as string);
      studentIds = [student.id];
      scopeLabel = studentName(student);
    } else {
      const filter =
        input.scope === "seccion"
          ? eq(enrollments.sectionId, input.targetId as string)
          : input.scope === "grado"
            ? eq(sections.gradeId, input.targetId as string)
            : undefined;
      const rows = await db
        .select({ studentId: enrollments.studentId })
        .from(enrollments)
        .innerJoin(sections, eq(sections.id, enrollments.sectionId))
        .where(and(eq(enrollments.schoolId, schoolId), active, filter));
      studentIds = rows.map((r) => r.studentId);
      if (input.scope === "seccion") {
        const [s] = await db
          .select({ name: sections.name, grade: grades.name })
          .from(sections)
          .innerJoin(grades, eq(grades.id, sections.gradeId))
          .where(and(eq(sections.schoolId, schoolId), eq(sections.id, input.targetId as string)));
        if (!s) throw notFound("Sección no encontrada");
        scopeLabel = sectionLabel(s.grade, s.name);
      } else if (input.scope === "grado") {
        const [g] = await db
          .select({ name: grades.name })
          .from(grades)
          .where(and(eq(grades.schoolId, schoolId), eq(grades.id, input.targetId as string)));
        if (!g) throw notFound("Grado no encontrado");
        scopeLabel = g.name;
      }
    }
    if (!studentIds.length) throw badRequest("No hay alumnos matriculados a quienes cobrar");
    const fee = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(feeItems)
        .values({
          schoolId,
          schoolYearId: year.id,
          name: input.name,
          amountCents: input.amount,
          dueOn: input.dueOn,
          scope: input.scope,
          targetId: input.targetId ?? null,
          scopeLabel,
          taxKind: input.taxKind,
          createdByUserId: request.auth.userId,
          createdByName: request.auth.name,
        })
        .returning();
      if (!created) throw new Error("No se creó el cobro");
      await tx.insert(studentCharges).values(
        studentIds.map((studentId) => ({
          schoolId,
          feeItemId: created.id,
          studentId,
          amountCents: input.amount,
          dueOn: input.dueOn,
        })),
      );
      await audit(tx, request, {
        action: "fee.created",
        entityType: "fee",
        entityId: created.id,
        data: { name: input.name, amountCents: input.amount, scope: scopeLabel, students: studentIds.length },
      });
      return created;
    });
    return reply.status(201).send({ id: fee.id, students: studentIds.length, scopeLabel });
  });

  /** Anular un cobro: sus cargos pendientes desaparecen; lo ya pagado queda pagado. */
  app.post("/fees/:id/cancel", director, async (request) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    await db.transaction(async (tx) => {
      const [fee] = await tx
        .update(feeItems)
        .set({ cancelledAt: new Date() })
        .where(and(eq(feeItems.schoolId, schoolId), eq(feeItems.id, id), isNull(feeItems.cancelledAt)))
        .returning();
      if (!fee) throw notFound("Cobro no encontrado o ya anulado");
      await tx
        .update(studentCharges)
        .set({ status: "anulado" })
        .where(and(eq(studentCharges.feeItemId, id), eq(studentCharges.status, "pendiente")));
      await audit(tx, request, {
        action: "fee.cancelled",
        entityType: "fee",
        entityId: id,
        data: { name: fee.name },
      });
    });
    return { ok: true };
  });

  // ── Estado de cuenta y quién debe ──
  app.get("/students/:id/account", office, async (request): Promise<StudentAccountDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    return account(db, tenantOf(request), id);
  });

  /** Lo que vence este mes (sin los anulados) y cuánto de eso ya está pagado. */
  app.get("/payments/month", office, async (request): Promise<MonthCollectionDto> => {
    const schoolId = tenantOf(request);
    const month = todayIso(deps.today).slice(0, 7);
    const [row] = await db
      .select({
        due: sql<number>`coalesce(sum(${studentCharges.amountCents}), 0)::int`,
        paid: sql<number>`coalesce(sum(${studentCharges.amountCents}) filter (where ${studentCharges.status} = 'pagado'), 0)::int`,
        charges: sql<number>`count(*)::int`,
        paidCharges: sql<number>`(count(*) filter (where ${studentCharges.status} = 'pagado'))::int`,
      })
      .from(studentCharges)
      .where(
        and(
          eq(studentCharges.schoolId, schoolId),
          sql`${studentCharges.status} <> 'anulado'`,
          sql`to_char(${studentCharges.dueOn}, 'YYYY-MM') = ${month}`,
        ),
      );
    return {
      month,
      dueCents: row?.due ?? 0,
      paidCents: row?.paid ?? 0,
      charges: row?.charges ?? 0,
      paidCharges: row?.paidCharges ?? 0,
    };
  });

  app.get("/payments/balances", office, async (request): Promise<BalanceRowDto[]> => {
    const schoolId = tenantOf(request);
    const { sectionId } = parseOrThrow(balanceQuery, request.query);
    const today = todayIso(deps.today);
    const rows = await db
      .select({
        studentId: studentCharges.studentId,
        firstNames: students.firstNames,
        lastNames: students.lastNames,
        pending: sql<number>`sum(${studentCharges.amountCents})::int`,
        overdue: sql<number>`coalesce(sum(${studentCharges.amountCents}) filter (where ${studentCharges.dueOn} < ${today}), 0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(studentCharges)
      .innerJoin(students, eq(students.id, studentCharges.studentId))
      .where(and(eq(studentCharges.schoolId, schoolId), eq(studentCharges.status, "pendiente")))
      .groupBy(studentCharges.studentId, students.firstNames, students.lastNames)
      .orderBy(asc(students.lastNames), asc(students.firstNames));
    const studentIds = rows.map((r) => r.studentId);
    const [sectionsOf, accountsOf, lastReminders] = await Promise.all([
      currentSections(db, schoolId, studentIds),
      familyAccountsOf(db, schoolId, studentIds),
      lastRemindersOf(db, schoolId, studentIds),
    ]);
    return rows
      .map((r) => {
        const section = sectionsOf.get(r.studentId);
        return {
          studentId: r.studentId,
          studentName: `${r.firstNames} ${r.lastNames}`,
          sectionId: section?.id ?? null,
          sectionLabel: section?.label ?? null,
          pendingCents: r.pending,
          overdueCents: r.overdue,
          pendingCharges: r.count,
          reachable: Boolean(accountsOf.get(r.studentId)?.length),
          lastReminderAt: lastReminders.get(r.studentId)?.toISOString() ?? null,
        };
      })
      .filter((r) => !sectionId || r.sectionId === sectionId);
  });

  /** Cuándo salió el último recordatorio de pago (automático o de la oficina) de cada alumno. */
  async function lastRemindersOf(tx: DbOrTx, schoolId: string, studentIds: string[]) {
    if (!studentIds.length) return new Map<string, Date>();
    const rows = await tx
      .select({ studentId: paymentReminders.studentId, at: max(paymentReminders.createdAt) })
      .from(paymentReminders)
      .where(and(eq(paymentReminders.schoolId, schoolId), inArray(paymentReminders.studentId, studentIds)))
      .groupBy(paymentReminders.studentId);
    return new Map(rows.flatMap((r) => (r.at ? [[r.studentId, r.at] as const] : [])));
  }

  /**
   * «Recordar» desde la oficina: a la familia de un alumno con saldo pendiente, o (sin alumno) a todas
   * las que tienen algo vencido. El aviso sale con la sesión de quien lo pide (identity revisa que sea
   * la oficina). Nadie recibe dos recordatorios de la oficina el mismo día.
   */
  app.post("/payments/reminders", office, async (request): Promise<SendRemindersResultDto> => {
    const schoolId = tenantOf(request);
    const { studentId } = parseOrThrow(sendRemindersInputSchema, request.body ?? {});
    const today = todayIso(deps.today);
    const owing = await db
      .select({
        studentId: studentCharges.studentId,
        overdue: sql<boolean>`bool_or(${studentCharges.dueOn} < ${today})`,
      })
      .from(studentCharges)
      .where(
        and(
          eq(studentCharges.schoolId, schoolId),
          eq(studentCharges.status, "pendiente"),
          studentId ? eq(studentCharges.studentId, studentId) : undefined,
        ),
      )
      .groupBy(studentCharges.studentId);
    const wanted = studentId ? owing : owing.filter((o) => o.overdue);
    if (studentId && !wanted.length) throw badRequest("Este alumno no tiene pagos pendientes");
    const ids = wanted.map((w) => w.studentId);
    const since = new Date(Date.now() - MANUAL_REMINDER_COOLDOWN_HOURS * 3_600_000);
    const [accountsOf, recent] = await Promise.all([
      familyAccountsOf(db, schoolId, ids),
      ids.length
        ? db
            .selectDistinct({ studentId: paymentReminders.studentId })
            .from(paymentReminders)
            .where(
              and(
                eq(paymentReminders.schoolId, schoolId),
                inArray(paymentReminders.studentId, ids),
                // Automático o a mano: a una familia no le llegan dos recordatorios el mismo día.
                gt(paymentReminders.createdAt, since),
              ),
            )
        : Promise.resolve([]),
    ]);
    const remindedToday = new Set(recent.map((r) => r.studentId));
    if (studentId && remindedToday.has(studentId)) {
      throw conflict("A esta familia ya se le recordó hoy. Puedes volver a recordarle mañana.");
    }
    const reminders = wanted
      .filter((w) => accountsOf.get(w.studentId)?.length && !remindedToday.has(w.studentId))
      .map((w) => ({ studentId: w.studentId, kind: w.overdue ? "pago_vencido" : "pago_proximo" }) as const);
    if (studentId && !reminders.length) {
      throw badRequest("Nadie de su familia tiene cuenta en CONECTA: dale acceso desde su ficha.");
    }
    let accounts = 0;
    for (const [kind, userIds] of accountsByKind(reminders, accountsOf)) {
      for (const part of chunks(userIds, MAX_NOTICE_TARGETS)) {
        await deps.identity.notify(bearerOf(request), { kind, userIds: part });
      }
      accounts += userIds.length;
    }
    if (reminders.length) {
      await db.transaction(async (tx) => {
        await tx.insert(paymentReminders).values(
          reminders.map((r) => ({
            schoolId,
            studentId: r.studentId,
            kind: r.kind,
            automatic: false,
            byName: request.auth.name,
            accounts: accountsOf.get(r.studentId)?.length ?? 0,
          })),
        );
        await audit(tx, request, {
          action: "payments.reminders_sent",
          data: { students: reminders.length, accounts, single: Boolean(studentId) },
        });
      });
    }
    return { students: reminders.length, accounts, skipped: wanted.length - reminders.length };
  });

  // ── Pagos en la oficina ──
  app.get("/payments", office, async (request): Promise<PaymentDto[]> => {
    const schoolId = tenantOf(request);
    const rows = await db
      .select()
      .from(payments)
      .where(and(eq(payments.schoolId, schoolId), inArray(payments.status, ["confirmado", "anulado"])))
      .orderBy(desc(payments.confirmedAt))
      .limit(100);
    return paymentDtos(db, schoolId, rows);
  });

  app.post("/payments", office, async (request, reply): Promise<PaymentDto> => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(officePaymentInputSchema, request.body);
    await studentOrThrow(db, schoolId, input.studentId);
    const payment = await db.transaction(async (tx) => {
      const charges = await pendingCharges(tx, schoolId, input.studentId, input.chargeIds);
      const inFlight = await onlineInFlight(tx, schoolId, input.chargeIds);
      if (inFlight.length) {
        throw conflict(
          `${inFlight[0]?.byName ?? "La familia"} está pagando ese cobro con tarjeta en este momento. Espera unos minutos y vuelve a abrir el estado de cuenta para no cobrarlo dos veces.`,
        );
      }
      const reported = await reportsInFlight(tx, schoolId, input.chargeIds);
      if (reported.length) {
        throw conflict(
          `${reported[0]?.byName ?? "La familia"} ya avisó que pagó ese cobro por depósito o transferencia. Confírmalo o recházalo en «Pagos por confirmar».`,
        );
      }
      const bankData = isBankMethod(input.method);
      if (bankData) await assertNewReference(tx, schoolId, input);
      const paidOn = bankData ? (input.paidOn ?? todayIso(deps.today)) : null;
      if (paidOn && paidOn > todayIso(deps.today))
        throw badRequest("La fecha del depósito no puede ser futura");
      const receiptNumber = await nextReceipt(tx, schoolId);
      const [created] = await tx
        .insert(payments)
        .values({
          schoolId,
          studentId: input.studentId,
          receiptNumber,
          amountCents: charges.reduce((sum, r) => sum + r.charge.amountCents, 0),
          method: input.method,
          reference: input.reference ?? null,
          bank: bankData ? (input.bank ?? null) : null,
          paidOn,
          status: "confirmado",
          byUserId: request.auth.userId,
          byName: request.auth.name,
          confirmedAt: new Date(),
        })
        .returning();
      if (!created) throw new Error("No se registró el pago");
      await tx.insert(paymentItems).values(
        charges.map((r) => ({
          paymentId: created.id,
          chargeId: r.charge.id,
          name: r.name,
          amountCents: r.charge.amountCents,
        })),
      );
      await markPaid(tx, created);
      await autoInvoice(tx, {
        schoolId,
        payment: created,
        today: todayIso(deps.today),
        byUserId: request.auth.userId,
        byName: request.auth.name,
        request,
      });
      await audit(tx, request, {
        action: "payment.recorded",
        entityType: "payment",
        entityId: created.id,
        data: { receiptNumber, amountCents: created.amountCents, method: input.method },
      });
      return created;
    });
    const [dto] = await paymentDtos(db, schoolId, [payment]);
    return reply.status(201).send(dto);
  });

  /** El recibo: la oficina, o la familia si es de su hijo. */
  app.get("/payments/:id", anyone, async (request): Promise<PaymentDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.schoolId, schoolId), eq(payments.id, id)));
    if (!row || (row.status !== "confirmado" && row.status !== "anulado"))
      throw notFound("Recibo no encontrado");
    if (
      request.auth.role === "padre" &&
      !(await childrenOf(db, schoolId, request.auth.userId)).includes(row.studentId)
    ) {
      throw notFound("Recibo no encontrado");
    }
    if (
      request.auth.role === "estudiante" &&
      (await studentOf(db, schoolId, request.auth.userId)) !== row.studentId
    ) {
      throw notFound("Recibo no encontrado");
    }
    const [dto] = await paymentDtos(db, schoolId, [row]);
    if (!dto) throw notFound("Recibo no encontrado");
    return dto;
  });

  /** Anular un pago mal registrado: los cobros vuelven a quedar pendientes (no devuelve dinero). */
  app.post("/payments/:id/void", director, async (request): Promise<PaymentDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const { reason } = parseOrThrow(voidPaymentSchema, request.body);
    const voided = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(payments)
        .set({ status: "anulado", voidedAt: new Date(), voidReason: reason })
        .where(and(eq(payments.schoolId, schoolId), eq(payments.id, id), eq(payments.status, "confirmado")))
        .returning();
      if (!row) throw notFound("Pago confirmado no encontrado");
      await tx
        .update(studentCharges)
        .set({ status: "pendiente", paymentId: null, paidAt: null })
        .where(and(eq(studentCharges.paymentId, id), eq(studentCharges.status, "pagado")));
      // Su factura también se anula (conserva su número).
      const voidedInvoices = await voidPaymentInvoices(
        tx,
        schoolId,
        id,
        `Pago anulado: ${reason}`,
        request.auth.name,
      );
      await audit(tx, request, {
        action: "payment.voided",
        entityType: "payment",
        entityId: id,
        data: { receiptNumber: row.receiptNumber, reason, invoices: voidedInvoices.map((i) => i.fullNumber) },
      });
      return row;
    });
    const [dto] = await paymentDtos(db, schoolId, [voided]);
    if (!dto) throw new Error("No se encontró el pago anulado");
    return dto;
  });

  // ── Familias ──
  async function childOrThrow(request: FastifyRequest, studentId: string) {
    const schoolId = tenantOf(request);
    if (!(await childrenOf(db, schoolId, request.auth.userId)).includes(studentId)) {
      throw notFound("Alumno no encontrado");
    }
    return schoolId;
  }

  app.get("/family/children/:id/account", family, async (request): Promise<StudentAccountDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    return account(db, await childOrThrow(request, id), id);
  });

  /**
   * Pagar con tarjeta: se guarda el pago «pendiente» con su número de orden y se pide a Tilopay la
   * página de pago. La familia (o el alumno que responde por sí mismo) vuelve a la página pública de
   * CONECTA, que pregunta a Tilopay cómo terminó.
   */
  app.post("/family/children/:id/pay", family, async (request): Promise<OnlinePaymentStartDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    return startOnline(request, await childOrThrow(request, id), id);
  });

  // ── Alumno que responde por sí mismo (mayor de edad, o paga él su colegiatura) ──
  async function selfOrThrow(request: FastifyRequest) {
    const schoolId = tenantOf(request);
    const studentId = await studentOf(db, schoolId, request.auth.userId);
    if (!studentId) throw notFound("Tu cuenta no está ligada a un alumno del centro");
    const [row] = await db
      .select({ selfResponsible: students.selfResponsible })
      .from(students)
      .where(eq(students.id, studentId));
    if (!row?.selfResponsible) throw notFound("Tus pagos los ve tu familia desde su cuenta");
    return { schoolId, studentId };
  }

  app.get("/student/me/account", student, async (request): Promise<StudentAccountDto> => {
    const { schoolId, studentId } = await selfOrThrow(request);
    return account(db, schoolId, studentId);
  });

  app.post("/student/me/pay", student, async (request): Promise<OnlinePaymentStartDto> => {
    const { schoolId, studentId } = await selfOrThrow(request);
    return startOnline(request, schoolId, studentId);
  });

  // ── Avisos de pago por depósito o transferencia (familia o alumno) ──
  app.post("/family/children/:id/report", family, async (request, reply): Promise<PaymentDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    return reply.status(201).send(await reportPayment(request, await childOrThrow(request, id), id));
  });

  app.post("/student/me/report", student, async (request, reply): Promise<PaymentDto> => {
    const { schoolId, studentId } = await selfOrThrow(request);
    return reply.status(201).send(await reportPayment(request, schoolId, studentId));
  });

  /** Quitar un aviso propio que la oficina todavía no revisó (se equivocó de cobro o de número). */
  app.post("/payments/:id/withdraw", anyone, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .delete(payments)
      .where(
        and(
          eq(payments.schoolId, schoolId),
          eq(payments.id, id),
          eq(payments.status, "reportado"),
          eq(payments.byUserId, request.auth.userId),
        ),
      )
      .returning();
    if (!row) throw notFound("Aviso por confirmar no encontrado");
    if (row.proofKey) await files.delete(row.proofKey).catch(() => {});
    return reply.status(204).send();
  });

  async function reportPayment(request: FastifyRequest, schoolId: string, studentId: string) {
    const input = parseOrThrow(paymentReportInputSchema, request.body);
    const today = todayIso(deps.today);
    if (input.paidOn > today) throw badRequest("La fecha del pago no puede ser futura");
    const created = await db.transaction(async (tx) => {
      const charges = await pendingCharges(tx, schoolId, studentId, input.chargeIds);
      if ((await reportsInFlight(tx, schoolId, input.chargeIds)).length) {
        throw conflict("Ya hay un aviso de pago por confirmar para ese cobro.");
      }
      if ((await onlineInFlight(tx, schoolId, input.chargeIds)).length) {
        throw conflict("Ese cobro se está pagando con tarjeta en este momento. Espera unos minutos.");
      }
      await assertNewReference(tx, schoolId, input);
      const [row] = await tx
        .insert(payments)
        .values({
          schoolId,
          studentId,
          amountCents: charges.reduce((sum, r) => sum + r.charge.amountCents, 0),
          method: input.method,
          reference: input.reference ?? null,
          bank: input.bank ?? null,
          paidOn: input.paidOn,
          status: "reportado",
          byUserId: request.auth.userId,
          byName: request.auth.name,
        })
        .returning();
      if (!row) throw new Error("No se guardó el aviso");
      await tx.insert(paymentItems).values(
        charges.map((r) => ({
          paymentId: row.id,
          chargeId: r.charge.id,
          name: r.name,
          amountCents: r.charge.amountCents,
        })),
      );
      await audit(tx, request, {
        action: "payment.reported",
        entityType: "payment",
        entityId: row.id,
        data: { amountCents: row.amountCents, method: input.method, bank: input.bank },
      });
      return row;
    });
    const [dto] = await paymentDtos(db, schoolId, [created]);
    if (!dto) throw new Error("No se encontró el aviso");
    return dto;
  }

  // ── La oficina revisa los avisos ──
  app.get("/payments/reported", office, async (request): Promise<PaymentDto[]> => {
    const schoolId = tenantOf(request);
    const rows = await db
      .select()
      .from(payments)
      .where(and(eq(payments.schoolId, schoolId), eq(payments.status, "reportado")))
      .orderBy(asc(payments.createdAt))
      .limit(200);
    return paymentDtos(db, schoolId, rows);
  });

  /** El dinero está en el banco: el aviso pasa a pago confirmado con su número de recibo. */
  app.post("/payments/:id/confirm", office, async (request): Promise<PaymentDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const confirmed = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.schoolId, schoolId), eq(payments.id, id), eq(payments.status, "reportado")))
        .for("update");
      if (!row) throw notFound("Aviso por confirmar no encontrado");
      const items = await tx.select().from(paymentItems).where(eq(paymentItems.paymentId, id));
      await pendingCharges(
        tx,
        schoolId,
        row.studentId,
        items.map((i) => i.chargeId),
      ).catch((err) => {
        if (err instanceof ApiError && err.statusCode === 409) {
          throw conflict(
            "Alguno de esos cobros ya se pagó por otro lado: rechaza este aviso con ese motivo.",
          );
        }
        throw err;
      });
      const receiptNumber = await nextReceipt(tx, schoolId);
      const [done] = await tx
        .update(payments)
        .set({
          status: "confirmado",
          receiptNumber,
          confirmedAt: new Date(),
          reviewedByUserId: request.auth.userId,
          reviewedByName: request.auth.name,
          reviewedAt: new Date(),
        })
        .where(eq(payments.id, id))
        .returning();
      if (!done) throw new Error("No se confirmó el pago");
      await markPaid(tx, done);
      await autoInvoice(tx, {
        schoolId,
        payment: done,
        today: todayIso(deps.today),
        byUserId: request.auth.userId,
        byName: request.auth.name,
        request,
      });
      await audit(tx, request, {
        action: "payment.report_confirmed",
        entityType: "payment",
        entityId: id,
        data: { receiptNumber, amountCents: done.amountCents },
      });
      return done;
    });
    const [dto] = await paymentDtos(db, schoolId, [confirmed]);
    if (!dto) throw new Error("No se encontró el pago");
    return dto;
  });

  /** No se encontró el dinero (o el número no coincide): la familia ve el motivo y los cobros se liberan. */
  app.post("/payments/:id/reject", office, async (request): Promise<PaymentDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const { reason } = parseOrThrow(rejectPaymentSchema, request.body);
    const rejected = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(payments)
        .set({
          status: "rechazado",
          rejectReason: reason,
          reviewedByUserId: request.auth.userId,
          reviewedByName: request.auth.name,
          reviewedAt: new Date(),
        })
        .where(and(eq(payments.schoolId, schoolId), eq(payments.id, id), eq(payments.status, "reportado")))
        .returning();
      if (!row) throw notFound("Aviso por confirmar no encontrado");
      await audit(tx, request, {
        action: "payment.report_rejected",
        entityType: "payment",
        entityId: id,
        data: { amountCents: row.amountCents, reason },
      });
      return row;
    });
    const [dto] = await paymentDtos(db, schoolId, [rejected]);
    if (!dto) throw new Error("No se encontró el aviso");
    return dto;
  });

  // ── Comprobante (foto o PDF de la boleta o de la transferencia) ──
  async function proofAccess(request: FastifyRequest, id: string) {
    const schoolId = tenantOf(request);
    const [row] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.schoolId, schoolId), eq(payments.id, id)));
    if (!row || !isBankMethod(row.method)) throw notFound("Pago no encontrado");
    const role = request.auth.role;
    const officeRole = role === "admin" || role === "secretaria";
    if (!officeRole) {
      const mine =
        role === "padre"
          ? (await childrenOf(db, schoolId, request.auth.userId)).includes(row.studentId)
          : role === "estudiante" && (await studentOf(db, schoolId, request.auth.userId)) === row.studentId;
      if (!mine) throw notFound("Pago no encontrado");
    }
    return { row, officeRole };
  }

  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", (_request, payload, done) => done(null, payload));
    /**
     * Subir el comprobante: quien avisó, mientras esté por confirmar; la oficina, en cualquier depósito o
     * transferencia que no esté anulado. Reemplaza al anterior.
     */
    scope.post("/payments/:id/proof", anyone, async (request, reply) => {
      const { id } = parseOrThrow(idParams, request.params);
      const { row, officeRole } = await proofAccess(request, id).catch((err) => {
        request.raw.resume();
        throw err;
      });
      const allowed = officeRole
        ? row.status === "reportado" || row.status === "confirmado"
        : row.status === "reportado" && row.byUserId === request.auth.userId;
      if (!allowed) {
        request.raw.resume();
        throw conflict("Este pago ya no admite cambiar el comprobante");
      }
      const stored = await storeUpload(request, files, {
        folder: `pagos/${row.schoolId}/comprobantes`,
        max: PROOF_MAX_BYTES,
      });
      try {
        await db
          .update(payments)
          .set({
            proofKey: stored.key,
            proofName: stored.fileName,
            proofType: stored.contentType,
            proofSize: stored.size,
          })
          .where(eq(payments.id, row.id));
      } catch (err) {
        await files.delete(stored.key).catch(() => {});
        throw err;
      }
      if (row.proofKey) await files.delete(row.proofKey).catch(() => {});
      return reply.status(201).send({ ok: true, name: stored.fileName });
    });
  });

  app.get("/payments/:id/proof", anyone, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const { row } = await proofAccess(request, id);
    if (!row.proofKey || !row.proofType) throw notFound("Este pago no tiene comprobante");
    const stream = await files.get(row.proofKey);
    const inline = row.proofType === "application/pdf" || row.proofType.startsWith("image/");
    reply
      .header("content-type", row.proofType)
      .header("content-disposition", contentDispositionFor(inline, row.proofName ?? "comprobante"))
      .header("cache-control", "private, no-store")
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "default-src 'none'; sandbox");
    if (row.proofSize) reply.header("content-length", String(row.proofSize));
    return reply.send(stream);
  });

  // ── Reporte de lo recibido (para cuadrar con el banco) ──
  app.get("/payments/received", office, async (request): Promise<ReceivedReportDto> => {
    const schoolId = tenantOf(request);
    const query = parseOrThrow(receivedQuerySchema, request.query);
    const [from, to] = query.from <= query.to ? [query.from, query.to] : [query.to, query.from];
    // Fecha en Honduras en que se confirmó (lo que entró ese día a la caja o al banco del centro).
    const day = sql`(${payments.confirmedAt} at time zone 'America/Tegucigalpa')::date`;
    const rows = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.schoolId, schoolId),
          inArray(payments.status, ["confirmado", "anulado"]),
          sql`${day} between ${from}::date and ${to}::date`,
          query.method ? eq(payments.method, query.method) : undefined,
        ),
      )
      .orderBy(asc(payments.confirmedAt))
      .limit(RECEIVED_MAX + 1);
    const truncated = rows.length > RECEIVED_MAX;
    const list = await paymentDtos(db, schoolId, rows.slice(0, RECEIVED_MAX));
    const valid = list.filter((p) => p.status === "confirmado");
    const group = <K extends string>(keyOf: (p: PaymentDto) => K) => {
      const map = new Map<K, { totalCents: number; count: number }>();
      for (const p of valid) {
        const key = keyOf(p);
        const acc = map.get(key) ?? { totalCents: 0, count: 0 };
        acc.totalCents += p.amountCents;
        acc.count += 1;
        map.set(key, acc);
      }
      return [...map.entries()].sort((a, b) => b[1].totalCents - a[1].totalCents);
    };
    return {
      from,
      to,
      payments: list,
      totalCents: valid.reduce((sum, p) => sum + p.amountCents, 0),
      count: valid.length,
      byMethod: group((p) => p.method).map(([method, v]) => ({ method, ...v })),
      byBank: group((p) =>
        p.method === "tarjeta"
          ? "Tarjeta (Tilopay)"
          : p.method === "efectivo"
            ? "Efectivo"
            : (p.bank ?? "Sin banco"),
      ).map(([bank, v]) => ({ bank, ...v })),
      voidedCents: list.filter((p) => p.status === "anulado").reduce((sum, p) => sum + p.amountCents, 0),
      truncated,
    };
  });

  async function startOnline(
    request: FastifyRequest,
    schoolId: string,
    id: string,
  ): Promise<OnlinePaymentStartDto> {
    const input = parseOrThrow(onlinePaymentInputSchema, request.body);
    const gateway = await gatewayAccount(db, schoolId);
    if (!gateway) throw conflict("El centro todavía no recibe pagos con tarjeta");
    const orderId = `CN${Date.now().toString(36)}${randomBytes(3).toString("hex")}`.toUpperCase();
    const { payment, items } = await db.transaction(async (tx) => {
      const charges = await pendingCharges(tx, schoolId, id, input.chargeIds);
      if ((await reportsInFlight(tx, schoolId, input.chargeIds)).length) {
        throw conflict(
          "Ya avisaste que pagaste ese cobro por depósito o transferencia: espera a que el centro lo confirme.",
        );
      }
      // Un intento anterior que quedó abierto (cerró la página de pago sin terminar) se da por
      // abandonado. Si aun así se pagara, al confirmarse se marca como pago doble.
      const previous = await onlineInFlight(tx, schoolId, input.chargeIds);
      if (previous.length) {
        await tx
          .update(payments)
          .set({ status: "fallido" })
          .where(
            and(
              inArray(
                payments.id,
                previous.map((p) => p.id),
              ),
              eq(payments.status, "pendiente"),
            ),
          );
      }
      const [created] = await tx
        .insert(payments)
        .values({
          schoolId,
          studentId: id,
          amountCents: charges.reduce((sum, r) => sum + r.charge.amountCents, 0),
          method: "tarjeta",
          status: "pendiente",
          orderId,
          byUserId: request.auth.userId,
          byName: request.auth.name,
        })
        .returning();
      if (!created) throw new Error("No se creó el pago");
      const rows = charges.map((r) => ({
        paymentId: created.id,
        chargeId: r.charge.id,
        name: r.name,
        amountCents: r.charge.amountCents,
      }));
      await tx.insert(paymentItems).values(rows);
      return { payment: created, items: rows };
    });
    const base = input.returnBase.replace(/\/+$/, "");
    const words = request.auth.name.trim().split(/\s+/);
    const first = (words[0] ?? "").length >= 3 ? (words[0] as string) : request.auth.name;
    const last = words.length > 1 ? (words.at(-1) as string) : "Familia";
    // Regreso a una página pública sin «?» propio (Tilopay agrega `?code=…&order=…`): en la app, el pago
    // se hace en el navegador del teléfono, sin la sesión de CONECTA, y se confirma igual con la consulta.
    let url: string;
    try {
      url = await tilopay(() =>
        createPaymentLink(gateway.account, {
          orderId,
          amountCents: payment.amountCents,
          firstName: first,
          lastName: last.length >= 2 ? last : "Familia",
          email: input.email,
          redirectUrl: `${base}/pagos/volver/${schoolId}`,
        }),
      );
    } catch (error) {
      // Sin página de pago, el intento no aparta los cobros.
      await db
        .update(payments)
        .set({ status: "fallido" })
        .where(and(eq(payments.id, payment.id), eq(payments.status, "pendiente")));
      throw error;
    }
    await audit(db, request, {
      action: "payment.online_started",
      entityType: "payment",
      entityId: payment.id,
      data: { orderId, amountCents: payment.amountCents, items: items.length },
    });
    return { orderId, url };
  }

  /** Confirma un pago en línea (idempotente: el regreso y el aviso pueden llegar los dos). */
  async function confirmOnline(schoolId: string, orderId: string, gatewayUuid: string | null, test: boolean) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.schoolId, schoolId), eq(payments.orderId, orderId)))
        .for("update");
      if (!row) throw notFound("Pago no encontrado");
      if (row.status === "confirmado" || row.status === "anulado") return row;
      // El banco ya cobró: el pago se confirma siempre. Si alguno de sus cobros ya estaba pagado (en la
      // oficina o con otro intento) o se anuló mientras tanto, queda marcado para devolver el dinero.
      const items = await tx.select().from(paymentItems).where(eq(paymentItems.paymentId, row.id));
      const charges = items.length
        ? await tx
            .select({ id: studentCharges.id, status: studentCharges.status })
            .from(studentCharges)
            .where(
              inArray(
                studentCharges.id,
                items.map((i) => i.chargeId),
              ),
            )
            .for("update")
        : [];
      const taken = charges.filter((c) => c.status !== "pendiente");
      const duplicate = taken.length > 0;
      const receiptNumber = await nextReceipt(tx, schoolId);
      const [confirmed] = await tx
        .update(payments)
        .set({
          status: "confirmado",
          receiptNumber,
          confirmedAt: new Date(),
          gatewayUuid,
          reference:
            [
              duplicate
                ? `PAGO DOBLE: ${taken.length === items.length ? "todo" : "parte de"} lo cobrado ya estaba pagado o anulado. Revisar devolución.`
                : null,
              test ? "PAGO DE PRUEBA (Tilopay en modo de prueba, no entró dinero)." : null,
            ]
              .filter(Boolean)
              .join(" ") || row.reference,
        })
        .where(eq(payments.id, row.id))
        .returning();
      if (!confirmed) throw new Error("No se confirmó el pago");
      await markPaid(tx, confirmed);
      await autoInvoice(tx, {
        schoolId,
        payment: confirmed,
        today: todayIso(deps.today),
        byUserId: null,
        byName: "Pago en línea",
      });
      // Lo confirma la pasarela (no hay una persona en sesión): queda en la bitácora sin autor.
      await tx.insert(auditEvents).values({
        schoolId,
        action: duplicate ? "payment.online_duplicate" : "payment.online_confirmed",
        entityType: "payment",
        entityId: confirmed.id,
        data: {
          orderId,
          receiptNumber,
          amountCents: confirmed.amountCents,
          alreadyPaid: taken.length,
          test,
        },
      });
      return confirmed;
    });
  }

  /**
   * Cómo terminó una orden, según Tilopay (nunca según lo que trae la dirección del regreso):
   * - aprobada por el monto exacto y en lempiras → se confirma (si la cuenta está en producción, un
   *   pago hecho en modo de prueba no se acepta);
   * - Tilopay la rechazó, o la persona volvió sin pagar → el intento queda como fallido;
   * - todavía no aparece en Tilopay pero el regreso dice aprobado → sigue pendiente (se puede volver a
   *   revisar).
   */
  async function settle(schoolId: string, row: Payment, input: z.output<typeof completeSchema>) {
    if (row.status === "confirmado" || row.status === "anulado") return row;
    const gateway = await gatewayAccount(db, schoolId);
    if (!gateway) throw conflict("El centro ya no tiene activo el pago con tarjeta");
    const result = await tilopay(() => consultOrder(gateway.account, row.orderId ?? "", row.amountCents));
    if (result.approved) {
      if (result.test && !gateway.test) {
        throw forbidden("Ese pago se hizo con Tilopay en modo de prueba y el centro ya cobra de verdad");
      }
      return confirmOnline(schoolId, row.orderId ?? "", result.transactionId, result.test);
    }
    if (result.declined || input.cancelled || input.code !== "1") {
      await db
        .update(payments)
        .set({ status: "fallido" })
        .where(and(eq(payments.id, row.id), eq(payments.status, "pendiente")));
      return { ...row, status: "fallido" };
    }
    return row;
  }

  const outcome = (p: Payment) =>
    p.status === "confirmado" ? "confirmado" : p.status === "pendiente" ? "pendiente" : "cancelado";

  /** La familia vuelve de Tilopay con sesión (en la web): se revisa con Tilopay y se confirma. */
  app.post("/payments/online/complete", anyone, async (request) => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(completeSchema, request.body);
    const [row] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.schoolId, schoolId), eq(payments.orderId, input.orderId)));
    if (!row) throw notFound("Pago no encontrado");
    if (
      (request.auth.role === "padre" || request.auth.role === "estudiante") &&
      row.byUserId !== request.auth.userId
    )
      throw notFound("Pago no encontrado");
    const done = await settle(schoolId, row, input);
    return { status: outcome(done), paymentId: done.id, studentId: done.studentId };
  });

  /**
   * Regreso desde Tilopay a la página pública de CONECTA. No pide sesión: en la app el pago se hace en
   * el navegador del teléfono, donde la persona no tiene sesión. Lo que lo hace confiable es que el
   * resultado se le pregunta a Tilopay con las credenciales del centro; quien solo sepa el número de
   * orden no puede confirmar nada que Tilopay no haya aprobado.
   */
  app.post("/payments/online/return/:schoolId", async (request) => {
    const { schoolId } = parseOrThrow(schoolParams, request.params);
    const input = parseOrThrow(completeSchema, request.body);
    const [row] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.schoolId, schoolId), eq(payments.orderId, input.orderId)));
    if (row?.method !== "tarjeta") throw notFound("Pago no encontrado");
    const done = await settle(schoolId, row, input);
    return {
      status: outcome(done),
      paymentId: done.id,
      receiptNumber: done.receiptNumber,
      amountCents: done.amountCents,
      duplicate: Boolean(done.reference?.startsWith("PAGO DOBLE")),
      test: Boolean(done.reference?.includes("PAGO DE PRUEBA")),
    };
  });

  // ── Configuración de la pasarela (dirección) ──
  const settingsDto = (row: typeof paymentSettings.$inferSelect | null): PaymentSettingsDto => ({
    enabled: row?.enabled ?? false,
    mode: row?.mode === "produccion" ? "produccion" : "sandbox",
    apiKey: row?.apiKey ?? "",
    apiUser: row?.apiUser ?? "",
    hasPassword: Boolean(row?.passwordEncrypted),
    canStoreSecrets: Boolean(paymentsKey),
    bankInfo: row?.bankInfo ?? "",
    reminders: row
      ? { enabled: row.remindersEnabled, daysBefore: row.reminderDaysBefore }
      : { ...DEFAULT_PAYMENT_REMINDERS },
  });

  app.get("/payment-settings", director, async (request): Promise<PaymentSettingsDto> => {
    return settingsDto(await settingsOf(db, tenantOf(request)));
  });

  app.put("/payment-settings", director, async (request): Promise<PaymentSettingsDto> => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(paymentSettingsInputSchema, request.body);
    const current = await settingsOf(db, schoolId);
    if (input.apiPassword && !paymentsKey) {
      throw conflict("Esta instalación no tiene la llave para guardar contraseñas de la pasarela");
    }
    // Si cambia el usuario de la API, la contraseña guardada ya no le corresponde.
    const sameUser = current?.apiUser === input.apiUser;
    const passwordEncrypted =
      input.apiPassword && paymentsKey
        ? sealSecret(paymentsKey, input.apiPassword)
        : sameUser
          ? (current?.passwordEncrypted ?? null)
          : null;
    if (input.enabled && !passwordEncrypted) {
      throw badRequest("Escribe el API Password de Tilopay", {
        fields: [{ path: "apiPassword", message: "Escribe el API Password" }],
      });
    }
    const values = {
      enabled: input.enabled,
      mode: input.mode,
      apiKey: input.apiKey,
      apiUser: input.apiUser,
      passwordEncrypted,
      updatedByUserId: request.auth.userId,
      updatedAt: new Date(),
    };
    await db.transaction(async (tx) => {
      await tx
        .insert(paymentSettings)
        .values({ schoolId, ...values })
        .onConflictDoUpdate({ target: paymentSettings.schoolId, set: values });
      // En la bitácora va qué se cambió, nunca la contraseña.
      await audit(tx, request, {
        action: "payment_settings.updated",
        data: {
          enabled: input.enabled,
          mode: input.mode,
          apiUser: input.apiUser,
          newPassword: Boolean(input.apiPassword),
        },
      });
    });
    return settingsDto(await settingsOf(db, schoolId));
  });

  /** Recordatorios automáticos de pago: encendidos o no, y cuántos días antes de vencer. */
  app.put("/payment-settings/reminders", director, async (request): Promise<PaymentSettingsDto> => {
    const schoolId = tenantOf(request);
    const input = parseOrThrow(paymentRemindersInputSchema, request.body);
    const values = { remindersEnabled: input.enabled, reminderDaysBefore: input.daysBefore };
    await db.transaction(async (tx) => {
      await tx
        .insert(paymentSettings)
        .values({ schoolId, ...values, updatedByUserId: request.auth.userId })
        .onConflictDoUpdate({
          target: paymentSettings.schoolId,
          set: { ...values, updatedByUserId: request.auth.userId, updatedAt: new Date() },
        });
      await audit(tx, request, { action: "payment_settings.reminders", data: input });
    });
    return settingsDto(await settingsOf(db, schoolId));
  });

  /** Las cuentas del centro para depósitos y transferencias, que ven las familias al avisar un pago. */
  app.put("/payment-settings/bank-info", director, async (request): Promise<PaymentSettingsDto> => {
    const schoolId = tenantOf(request);
    const { bankInfo } = parseOrThrow(bankInfoInputSchema, request.body);
    await db.transaction(async (tx) => {
      await tx
        .insert(paymentSettings)
        .values({ schoolId, bankInfo, updatedByUserId: request.auth.userId })
        .onConflictDoUpdate({
          target: paymentSettings.schoolId,
          set: { bankInfo, updatedByUserId: request.auth.userId, updatedAt: new Date() },
        });
      await audit(tx, request, { action: "payment_settings.bank_info", data: { length: bankInfo.length } });
    });
    return settingsDto(await settingsOf(db, schoolId));
  });
}
