import { badRequest, conflict, notFound, parseOrThrow, requireRole } from "@escolar/service-kit";
import {
  monthOf,
  type PlatformBillingDto,
  type PlatformBillingMonthDto,
  type PlatformBillingSchoolDto,
  type PlatformChargeDto,
  type PlatformChargesResultDto,
  platformBillingQuerySchema,
  platformChargePaymentInputSchema,
  platformChargesInputSchema,
  platformPriceInputSchema,
  type ScopedSchoolDto,
} from "@escolar/shared";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { enrollments, type PlatformCharge, platformCharges, platformPrices, schoolYears } from "../db/schema";
import type { AcademicDeps } from "../deps";
import { bearerOf } from "../lib/identity-client";

const idParams = z.object({ id: z.uuid() });

export function chargeDto(c: PlatformCharge): PlatformChargeDto {
  return {
    id: c.id,
    schoolId: c.schoolId,
    period: c.period,
    students: c.students,
    priceCents: c.priceCents,
    totalCents: c.totalCents,
    status: c.status,
    paidOn: c.paidOn,
    note: c.note,
    createdAt: c.createdAt.toISOString(),
  };
}

/**
 * Cobro mensual de la plataforma a cada colegio: precio por alumno, matrícula activa y el cobro de
 * cada mes (pendiente o pagado). Solo el superadmin; los colegios no ven su precio ni sus cobros.
 * La lista de colegios la da identity (con el token del superadmin, que ve todos).
 */
export async function platformBillingRoutes(app: FastifyInstance, { db, identity, today }: AcademicDeps) {
  const platform = { preHandler: [app.authenticate, requireRole("superadmin")] };

  const allSchools = (request: FastifyRequest) => identity.getScopeSchools(bearerOf(request));

  async function schoolOf(request: FastifyRequest, id: string): Promise<ScopedSchoolDto> {
    const school = (await allSchools(request)).find((s) => s.id === id);
    if (!school) throw notFound("Colegio no encontrado");
    return school;
  }

  /** Matrícula activa del año lectivo vigente de cada colegio (los que no tienen año no salen). */
  async function activeEnrollment(): Promise<Map<string, { schoolYear: string; students: number }>> {
    const rows = await db
      .select({
        schoolId: schoolYears.schoolId,
        schoolYear: schoolYears.name,
        students: sql<number>`count(${enrollments.id})`.mapWith(Number),
      })
      .from(schoolYears)
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.schoolId, schoolYears.schoolId),
          eq(enrollments.schoolYearId, schoolYears.id),
          eq(enrollments.status, "activa"),
        ),
      )
      .where(eq(schoolYears.isCurrent, true))
      .groupBy(schoolYears.schoolId, schoolYears.name);
    return new Map(rows.map((r) => [r.schoolId, { schoolYear: r.schoolYear, students: r.students }]));
  }

  async function prices(): Promise<Map<string, { priceCents: number; updatedAt: Date }>> {
    const rows = await db.select().from(platformPrices);
    return new Map(rows.map((r) => [r.schoolId, { priceCents: r.priceCents, updatedAt: r.updatedAt }]));
  }

  app.get("/platform/billing", platform, async (request): Promise<PlatformBillingDto> => {
    const { mes } = parseOrThrow(platformBillingQuerySchema, request.query);
    const currentPeriod = monthOf(today());
    const period = mes ?? currentPeriod;

    const [schools, enrollment, priceBySchool, charges, owed, months] = await Promise.all([
      allSchools(request),
      activeEnrollment(),
      prices(),
      db.select().from(platformCharges).where(eq(platformCharges.period, period)),
      db
        .select({
          schoolId: platformCharges.schoolId,
          cents: sql<number>`coalesce(sum(${platformCharges.totalCents}), 0)`.mapWith(Number),
          months: sql<number>`count(*)`.mapWith(Number),
        })
        .from(platformCharges)
        .where(and(eq(platformCharges.status, "pendiente"), lt(platformCharges.period, period)))
        .groupBy(platformCharges.schoolId),
      db
        .select({
          period: platformCharges.period,
          schools: sql<number>`count(*)`.mapWith(Number),
          students: sql<number>`coalesce(sum(${platformCharges.students}), 0)`.mapWith(Number),
          totalCents: sql<number>`coalesce(sum(${platformCharges.totalCents}), 0)`.mapWith(Number),
          paidCents:
            sql<number>`coalesce(sum(${platformCharges.totalCents}) filter (where ${platformCharges.status} = 'pagado'), 0)`.mapWith(
              Number,
            ),
        })
        .from(platformCharges)
        .groupBy(platformCharges.period)
        .orderBy(desc(platformCharges.period))
        .limit(12),
    ]);
    const chargeBySchool = new Map(charges.map((c) => [c.schoolId, c]));
    const owedBySchool = new Map(owed.map((o) => [o.schoolId, o]));

    const rows: PlatformBillingSchoolDto[] = schools
      // Un colegio desactivado sale solo si tiene algo que ver: el cobro del mes o una deuda.
      .filter((s) => s.active || chargeBySchool.has(s.id) || owedBySchool.has(s.id))
      .map((s) => {
        const year = enrollment.get(s.id);
        const price = priceBySchool.get(s.id);
        const students = year?.students ?? 0;
        const charge = chargeBySchool.get(s.id);
        const debt = owedBySchool.get(s.id);
        return {
          schoolId: s.id,
          schoolName: s.name,
          districtName: s.districtName,
          active: s.active,
          schoolYear: year?.schoolYear ?? null,
          activeStudents: students,
          priceCents: price?.priceCents ?? null,
          priceUpdatedAt: price?.updatedAt.toISOString() ?? null,
          estimatedCents: price ? students * price.priceCents : null,
          charge: charge ? chargeDto(charge) : null,
          owedCents: debt?.cents ?? 0,
          owedMonths: debt?.months ?? 0,
        };
      });

    const active = rows.filter((r) => r.active);
    const sum = (values: number[]) => values.reduce((acc, v) => acc + v, 0);
    const monthRows: PlatformBillingMonthDto[] = months;
    return {
      period,
      currentPeriod,
      schools: rows,
      totals: {
        schools: active.length,
        withoutPrice: active.filter((r) => r.priceCents === null).length,
        activeStudents: sum(active.map((r) => r.activeStudents)),
        estimatedCents: sum(active.map((r) => r.estimatedCents ?? 0)),
        charges: charges.length,
        chargedCents: sum(charges.map((c) => c.totalCents)),
        paidCents: sum(charges.filter((c) => c.status === "pagado").map((c) => c.totalCents)),
        pendingCents: sum(charges.filter((c) => c.status === "pendiente").map((c) => c.totalCents)),
        owedCents: sum(owed.map((o) => o.cents)),
      },
      months: monthRows,
    };
  });

  /** Poner, cambiar o quitar (null) el precio por alumno de un colegio. No cambia cobros ya registrados. */
  app.put("/platform/billing/schools/:id/price", platform, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const { priceCents } = parseOrThrow(platformPriceInputSchema, request.body);
    await schoolOf(request, id);
    if (priceCents === null) {
      await db.delete(platformPrices).where(eq(platformPrices.schoolId, id));
    } else {
      await db
        .insert(platformPrices)
        .values({ schoolId: id, priceCents, updatedByUserId: request.auth.userId })
        .onConflictDoUpdate({
          target: platformPrices.schoolId,
          set: { priceCents, updatedByUserId: request.auth.userId, updatedAt: new Date() },
        });
    }
    return reply.code(204).send();
  });

  /**
   * Registrar el cobro del mes con la matrícula activa y el precio de hoy: de un colegio, o de todos
   * los activos con precio que todavía no lo tienen. Un mes que todavía no empezó no se cobra.
   */
  app.post(
    "/platform/billing/charges",
    platform,
    async (request, reply): Promise<PlatformChargesResultDto> => {
      const { period, schoolId } = parseOrThrow(platformChargesInputSchema, request.body);
      if (period > monthOf(today())) throw badRequest("Ese mes todavía no empieza");

      const schools = schoolId ? [await schoolOf(request, schoolId)] : await allSchools(request);
      const candidates = schools.filter((s) => s.active);
      if (schoolId && candidates.length === 0) throw conflict("El colegio está desactivado");

      const [enrollment, priceBySchool, existing] = await Promise.all([
        activeEnrollment(),
        prices(),
        db
          .select({ schoolId: platformCharges.schoolId })
          .from(platformCharges)
          .where(eq(platformCharges.period, period)),
      ]);
      const charged = new Set(existing.map((e) => e.schoolId));
      const withPrice = candidates.filter((s) => priceBySchool.has(s.id));
      const pending = withPrice.filter((s) => !charged.has(s.id));

      if (schoolId) {
        if (withPrice.length === 0)
          throw conflict("Ponle precio por alumno a este colegio antes de cobrarle");
        if (pending.length === 0) throw conflict("Este colegio ya tiene registrado el cobro de ese mes");
      }

      const values = pending.map((s) => {
        const students = enrollment.get(s.id)?.students ?? 0;
        const priceCents = priceBySchool.get(s.id)?.priceCents ?? 0;
        return {
          schoolId: s.id,
          period,
          students,
          priceCents,
          totalCents: students * priceCents,
          createdByUserId: request.auth.userId,
        };
      });
      // Si dos personas registran a la vez, el que llega segundo no duplica (único por colegio y mes).
      const created = values.length
        ? await db
            .insert(platformCharges)
            .values(values)
            .onConflictDoNothing({ target: [platformCharges.schoolId, platformCharges.period] })
            .returning({ id: platformCharges.id })
        : [];
      reply.code(created.length ? 201 : 200);
      return {
        created: created.length,
        withoutPrice: candidates.length - withPrice.length,
        alreadyCharged: withPrice.length - created.length,
      };
    },
  );

  /** Marcar un cobro como pagado (con la fecha en que se recibió) o devolverlo a pendiente. */
  app.post("/platform/billing/charges/:id/payment", platform, async (request): Promise<PlatformChargeDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const { paid, paidOn, note } = parseOrThrow(platformChargePaymentInputSchema, request.body);
    const day = paidOn ?? today();
    if (paid && day > today()) throw badRequest("La fecha del pago no puede ser futura");
    const [row] = await db
      .update(platformCharges)
      .set({
        status: paid ? "pagado" : "pendiente",
        paidOn: paid ? day : null,
        ...(note !== undefined ? { note: note || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(platformCharges.id, id))
      .returning();
    if (!row) throw notFound("Cobro no encontrado");
    return chargeDto(row);
  });

  /** Anular un cobro pendiente (por ejemplo, para volver a registrarlo con la matrícula correcta). */
  app.delete("/platform/billing/charges/:id", platform, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db.select().from(platformCharges).where(eq(platformCharges.id, id));
    if (!row) throw notFound("Cobro no encontrado");
    if (row.status === "pagado")
      throw conflict("Un cobro pagado no se anula: primero devuélvelo a pendiente");
    await db
      .delete(platformCharges)
      .where(and(eq(platformCharges.id, id), eq(platformCharges.status, "pendiente")));
    return reply.code(204).send();
  });
}
