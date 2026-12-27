import { randomUUID } from "node:crypto";
import type {
  PlatformBillingDto,
  PlatformChargeDto,
  PlatformChargesResultDto,
  StudentListItemDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

let ctx: AcademicTestContext;
let platform: TestUser;
let director: TestUser;
let roatanSection: string;
const roatan = { id: randomUUID(), name: "Instituto Roatán", districtName: "Roatán" };
const utila = { id: randomUUID(), name: "Escuela Utila", districtName: "Utila" };
const closed = { id: randomUUID(), name: "Colegio cerrado", active: false };

const billing = async (mes?: string) =>
  (await ctx.call<PlatformBillingDto>(platform, "GET", `/platform/billing${mes ? `?mes=${mes}` : ""}`)).body;
const rowOf = (dto: PlatformBillingDto, id: string) => dto.schools.find((s) => s.schoolId === id);

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-12-27" });
  for (const [school, students] of [
    [roatan, 4],
    [utila, 2],
  ] as const) {
    const admin = await ctx.user("admin", school.id);
    if (school === roatan) director = admin;
    const s = await ctx.seedStructure(admin);
    if (school === roatan) roatanSection = s.sectionA.id;
    for (let i = 0; i < students; i++) {
      await ctx.call(admin, "POST", "/students", {
        firstNames: `Alumno ${i}`,
        lastNames: school.name,
        guardians: [guardian()],
        sectionId: s.sectionA.id,
      });
    }
  }
  platform = await ctx.regionalUser("superadmin", [roatan, utila, closed]);
});
afterAll(() => ctx.close());

describe("cobros de la plataforma a los colegios", () => {
  it("solo el superadmin entra", async () => {
    expect((await ctx.call(director, "GET", "/platform/billing")).status).toBe(403);
    expect(
      (await ctx.call(director, "PUT", `/platform/billing/schools/${roatan.id}/price`, { priceCents: 100 }))
        .status,
    ).toBe(403);
    const regional = await ctx.regionalUser("director_departamental", [roatan]);
    expect((await ctx.call(regional, "GET", "/platform/billing")).status).toBe(403);
  });

  it("muestra la matrícula activa de cada colegio activo, sin precio al principio", async () => {
    const dto = await billing();
    expect(dto.period).toBe("2026-12");
    expect(dto.currentPeriod).toBe("2026-12");
    // El colegio desactivado sin cobros ni deudas no sale.
    expect(dto.schools.map((s) => s.schoolName).sort()).toEqual(["Escuela Utila", "Instituto Roatán"]);
    expect(rowOf(dto, roatan.id)).toMatchObject({
      activeStudents: 4,
      schoolYear: "2026",
      priceCents: null,
      estimatedCents: null,
      charge: null,
    });
    expect(dto.totals).toMatchObject({ schools: 2, withoutPrice: 2, activeStudents: 6, estimatedCents: 0 });
  });

  it("guarda el precio por alumno y calcula el total del mes", async () => {
    const put = await ctx.call(platform, "PUT", `/platform/billing/schools/${roatan.id}/price`, {
      priceCents: 2500,
    });
    expect(put.status).toBe(204);
    expect(
      (await ctx.call(platform, "PUT", `/platform/billing/schools/${roatan.id}/price`, { priceCents: 0 }))
        .status,
    ).toBe(400);
    expect(
      (
        await ctx.call(platform, "PUT", `/platform/billing/schools/${randomUUID()}/price`, {
          priceCents: 100,
        })
      ).status,
    ).toBe(404);
    const dto = await billing();
    expect(rowOf(dto, roatan.id)).toMatchObject({ priceCents: 2500, estimatedCents: 10_000 });
    expect(dto.totals).toMatchObject({ withoutPrice: 1, estimatedCents: 10_000 });
  });

  it("registra el mes solo a los colegios con precio y congela alumnos y precio", async () => {
    const res = await ctx.call<PlatformChargesResultDto>(platform, "POST", "/platform/billing/charges", {
      period: "2026-12",
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ created: 1, withoutPrice: 1, alreadyCharged: 0 });

    // Registrar otra vez no duplica.
    const again = await ctx.call<PlatformChargesResultDto>(platform, "POST", "/platform/billing/charges", {
      period: "2026-12",
    });
    expect(again.body).toEqual({ created: 0, withoutPrice: 1, alreadyCharged: 1 });

    // Un alumno se retira y sube el precio: el cobro registrado no cambia, lo estimado sí.
    const [first] = (
      await ctx.call<{ items: StudentListItemDto[] }>(director, "GET", `/students?sectionId=${roatanSection}`)
    ).body.items;
    const withdrawn = await ctx.call(director, "POST", `/enrollments/${first?.enrollment?.id}/withdraw`, {
      withdrawnOn: "2026-11-20",
      reason: "Se mudó de isla",
    });
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
    await ctx.call(platform, "PUT", `/platform/billing/schools/${roatan.id}/price`, { priceCents: 3000 });
    const dto = await billing();
    expect(rowOf(dto, roatan.id)).toMatchObject({
      activeStudents: 3,
      estimatedCents: 9000,
      charge: { students: 4, priceCents: 2500, totalCents: 10_000, status: "pendiente", paidOn: null },
    });
    expect(dto.totals).toMatchObject({
      charges: 1,
      chargedCents: 10_000,
      pendingCents: 10_000,
      paidCents: 0,
    });
  });

  it("no cobra meses futuros ni a un colegio sin precio, desactivado o ya cobrado", async () => {
    const post = (body: object) => ctx.call(platform, "POST", "/platform/billing/charges", body);
    expect((await post({ period: "2027-01" })).status).toBe(400);
    expect((await post({ period: "2026-13" })).status).toBe(400);
    expect((await post({ period: "2026-12", schoolId: utila.id })).status).toBe(409);
    expect((await post({ period: "2026-12", schoolId: closed.id })).status).toBe(409);
    expect((await post({ period: "2026-12", schoolId: roatan.id })).status).toBe(409);
  });

  it("marca un cobro como pagado y lo devuelve a pendiente", async () => {
    const charge = rowOf(await billing(), roatan.id)?.charge as PlatformChargeDto;
    const pay = (body: object) =>
      ctx.call<PlatformChargeDto>(platform, "POST", `/platform/billing/charges/${charge.id}/payment`, body);
    expect((await pay({ paid: true, paidOn: "2026-12-28" })).status).toBe(400);
    const paid = await pay({ paid: true, paidOn: "2026-12-26", note: "Transferencia BAC" });
    expect(paid.body).toMatchObject({ status: "pagado", paidOn: "2026-12-26", note: "Transferencia BAC" });
    // Pagado no se anula.
    expect((await ctx.call(platform, "DELETE", `/platform/billing/charges/${charge.id}`)).status).toBe(409);
    expect((await billing()).totals).toMatchObject({ paidCents: 10_000, pendingCents: 0 });

    const back = await pay({ paid: false });
    expect(back.body).toMatchObject({ status: "pendiente", paidOn: null, note: "Transferencia BAC" });
  });

  it("anula un cobro pendiente y lo vuelve a registrar con los datos de hoy", async () => {
    const charge = rowOf(await billing(), roatan.id)?.charge as PlatformChargeDto;
    expect((await ctx.call(platform, "DELETE", `/platform/billing/charges/${charge.id}`)).status).toBe(204);
    expect((await ctx.call(platform, "DELETE", `/platform/billing/charges/${charge.id}`)).status).toBe(404);
    const res = await ctx.call<PlatformChargesResultDto>(platform, "POST", "/platform/billing/charges", {
      period: "2026-12",
      schoolId: roatan.id,
    });
    expect(res.body.created).toBe(1);
    expect(rowOf(await billing(), roatan.id)?.charge).toMatchObject({
      students: 3,
      priceCents: 3000,
      totalCents: 9000,
    });
  });

  it("el mes siguiente muestra lo que se debe de antes y el historial por mes", async () => {
    // Un mes anterior también se puede registrar (para ponerse al día).
    await ctx.call(platform, "POST", "/platform/billing/charges", { period: "2026-11" });
    const november = await billing("2026-11");
    expect(rowOf(november, roatan.id)).toMatchObject({ owedCents: 0, owedMonths: 0 });

    const dto = await billing("2027-01");
    expect(dto.period).toBe("2027-01");
    expect(rowOf(dto, roatan.id)).toMatchObject({ charge: null, owedCents: 18_000, owedMonths: 2 });
    expect(dto.totals.owedCents).toBe(18_000);
    expect(dto.months).toEqual([
      { period: "2026-12", schools: 1, students: 3, totalCents: 9000, paidCents: 0 },
      { period: "2026-11", schools: 1, students: 3, totalCents: 9000, paidCents: 0 },
    ]);
  });

  it("quitar el precio deja de cobrarle al colegio", async () => {
    await ctx.call(platform, "PUT", `/platform/billing/schools/${roatan.id}/price`, { priceCents: null });
    const dto = await billing();
    expect(rowOf(dto, roatan.id)).toMatchObject({ priceCents: null, estimatedCents: null });
    // El cobro ya registrado sigue ahí.
    expect(rowOf(dto, roatan.id)?.charge?.totalCents).toBe(9000);
  });
});
