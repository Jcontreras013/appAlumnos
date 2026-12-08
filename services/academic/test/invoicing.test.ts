import { randomUUID } from "node:crypto";
import type {
  BillingDto,
  FeeDto,
  FiscalSettingsDto,
  InvoiceBookDto,
  InvoiceDto,
  PaymentDto,
  PortalAccessDto,
  StudentAccountDto,
  StudentDetailDto,
} from "@escolar/shared";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditEvents } from "../src/db/schema";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** Facturas con CAI: el emisor, los rangos de la SAR, emitir, anular y el libro de ventas. */

let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let mother: TestUser;
let stranger: TestUser;
let luis: StudentDetailDto;
let pedro: StudentDetailDto;
const schoolId = randomUUID();
const CAI = "A1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5-D6";
const ISSUER = {
  enabled: true,
  autoIssue: true,
  rtn: "0801-1990-123456",
  legalName: "Instituto Ejemplo S. de R.L.",
  tradeName: "Instituto Ejemplo",
  address: "Barrio El Centro, Roatán, Islas de la Bahía",
  phone: "2445-0000",
  email: "facturas@ejemplo.hn",
};
/** El mes de las facturas: se emiten con la hora real. */
const thisMonth = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 7);

const charges = async (studentId: string) =>
  (await ctx.call<StudentAccountDto>(secretary, "GET", `/students/${studentId}/account`)).body.charges.filter(
    (c) => c.status === "pendiente",
  );
const pay = async (studentId: string, names: string[]) => {
  const pending = await charges(studentId);
  return ctx.call<PaymentDto>(secretary, "POST", "/payments", {
    studentId,
    chargeIds: pending.filter((c) => names.includes(c.name)).map((c) => c.id),
    method: "efectivo",
  });
};
const invoice = (who: TestUser, id: string) => ctx.call<InvoiceDto>(who, "GET", `/invoices/${id}`);

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-11-09" });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  const s = await ctx.seedStructure(director);
  const enroll = async (firstNames: string, sectionId: string, nationalId: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        guardians: [guardian({ nationalId })],
        sectionId,
      })
    ).body;
  luis = await enroll("Luis", s.sectionA.id, "0801198501234");
  pedro = await enroll("Pedro", s.sectionB.id, "0801198505678");
  const access = async (student: StudentDetailDto) =>
    (
      await ctx.call<PortalAccessDto>(
        secretary,
        "POST",
        `/guardians/${student.guardians[0]?.id}/portal-access`,
        {},
      )
    ).body.userId;
  mother = await ctx.user("padre", schoolId, "María López", await access(luis));
  stranger = await ctx.user("padre", schoolId, "Otra familia", await access(pedro));
  const fee = (name: string, amount: string, taxKind?: string) =>
    ctx.call(secretary, "POST", "/fees", { name, amount, dueOn: "2026-11-30", scope: "centro", taxKind });
  expect((await fee("Matrícula 2026", "1500")).status).toBe(201);
  expect((await fee("Uniforme", "575", "gravado15")).status).toBe(201);
  expect((await fee("Mensualidad noviembre", "800")).status).toBe(201);
  expect((await fee("Mensualidad diciembre", "800")).status).toBe(201);
  expect((await fee("Excursión", "300", "impuesto-raro")).status).toBe(400);
});
afterAll(() => ctx.close());

describe("facturación con CAI", () => {
  let early: PaymentDto;
  let first: PaymentDto;
  let secondInvoice: InvoiceDto;

  it("sin activar, el pago sale con su recibo y sin factura", async () => {
    const res = await pay(luis.id, ["Mensualidad noviembre"]);
    expect(res.status).toBe(201);
    early = res.body;
    expect(early.invoice).toBeNull();
    const issue = await ctx.call(secretary, "POST", `/payments/${early.id}/invoice`, {});
    expect(issue.status).toBe(409);
    const fees = (await ctx.call<FeeDto[]>(secretary, "GET", "/fees")).body;
    expect(fees.find((f) => f.name === "Uniforme")?.taxKind).toBe("gravado15");
    expect(fees.find((f) => f.name === "Matrícula 2026")?.taxKind).toBe("exento");
  });

  it("la dirección escribe los datos del emisor; la secretaría no puede", async () => {
    expect((await ctx.call(secretary, "PUT", "/fiscal-settings", ISSUER)).status).toBe(403);
    expect((await ctx.call(director, "PUT", "/fiscal-settings", { ...ISSUER, rtn: "123" })).status).toBe(400);
    const res = await ctx.call<FiscalSettingsDto>(director, "PUT", "/fiscal-settings", ISSUER);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ enabled: true, rtn: "08011990123456", activeRangeId: null });
    expect(res.body.warnings[0]).toMatch(/No hay un rango/);
  });

  it("registra el CAI con su rango y su fecha límite; no acepta repetidos ni vencidos", async () => {
    const range = {
      cai: CAI,
      establishment: "1",
      emissionPoint: "1",
      rangeFrom: 1,
      rangeTo: 3,
      deadline: "2027-06-30",
    };
    expect((await ctx.call(director, "POST", "/fiscal-ranges", { ...range, cai: "123" })).status).toBe(400);
    expect(
      (await ctx.call(director, "POST", "/fiscal-ranges", { ...range, deadline: "2026-11-01" })).status,
    ).toBe(400);
    const res = await ctx.call<FiscalSettingsDto>(director, "POST", "/fiscal-ranges", range);
    expect(res.status).toBe(201);
    expect(res.body.ranges[0]).toMatchObject({
      label: "001-001-01-00000001 al 001-001-01-00000003",
      nextNumber: 1,
      remaining: 3,
      status: "activo",
    });
    expect(res.body.warnings).toEqual([expect.stringMatching(/Quedan 3 números/)]);
    // El mismo CAI, o números que ya cubre otro rango del mismo punto de emisión.
    expect((await ctx.call(director, "POST", "/fiscal-ranges", range)).status).toBe(409);
    expect(
      (
        await ctx.call(director, "POST", "/fiscal-ranges", {
          ...range,
          cai: "FFFFFF-FFFFFF-FFFFFF-FFFFFF-FFFFFF-FF",
          rangeFrom: 3,
          rangeTo: 10,
        })
      ).status,
    ).toBe(409);
  });

  it("al cobrar sale la factura sola, con el ISV separado y el total en letras", async () => {
    const res = await pay(luis.id, ["Matrícula 2026", "Uniforme"]);
    first = res.body;
    expect(first.invoice).toMatchObject({ number: "001-001-01-00000001", status: "emitida" });
    const inv = (await invoice(secretary, first.invoice?.id as string)).body;
    expect(inv).toMatchObject({
      number: "001-001-01-00000001",
      cai: CAI,
      rangeFrom: "001-001-01-00000001",
      rangeTo: "001-001-01-00000003",
      deadline: "2027-06-30",
      buyerName: "Consumidor final",
      buyerRtn: null,
      studentName: "Luis López",
      exemptCents: 1500_00,
      taxed15Cents: 500_00,
      isv15Cents: 75_00,
      totalCents: 2075_00,
      amountInWords: "Dos mil setenta y cinco lempiras con 00/100",
      receiptNumber: first.receiptNumber,
      byName: "Sofía Secretaria",
    });
    expect(inv.issuer).toMatchObject({ rtn: "08011990123456", legalName: "Instituto Ejemplo S. de R.L." });
  });

  it("la familia deja su RTN para las facturas; otra familia no puede tocarlo", async () => {
    const body = { name: "María López", rtn: "0801-1985-012345" };
    expect((await ctx.call(stranger, "PUT", `/family/children/${luis.id}/billing`, body)).status).toBe(404);
    const res = await ctx.call<BillingDto>(mother, "PUT", `/family/children/${luis.id}/billing`, body);
    expect(res.body).toEqual({ name: "María López", rtn: "08011985012345" });
    const account = await ctx.call<StudentAccountDto>(mother, "GET", `/family/children/${luis.id}/account`);
    expect(account.body).toMatchObject({ invoicing: true, billing: res.body });
  });

  it("la oficina factura un pago que quedó sin factura, a nombre de la familia", async () => {
    const res = await ctx.call<InvoiceDto>(secretary, "POST", `/payments/${early.id}/invoice`, {});
    expect(res.status).toBe(201);
    secondInvoice = res.body;
    expect(res.body).toMatchObject({
      number: "001-001-01-00000002",
      buyerName: "María López",
      buyerRtn: "08011985012345",
      exemptCents: 800_00,
      totalCents: 800_00,
    });
    // Ya tiene su factura: no sale otra.
    expect((await ctx.call(secretary, "POST", `/payments/${early.id}/invoice`, {})).status).toBe(409);
    // La familia ve la suya; la de otra familia no existe para ella.
    expect((await invoice(mother, secondInvoice.id)).status).toBe(200);
    expect((await invoice(stranger, secondInvoice.id)).status).toBe(404);
  });

  it("anular una factura conserva su número; se vuelve a emitir con el siguiente", async () => {
    expect(
      (await ctx.call(secretary, "POST", `/invoices/${secondInvoice.id}/void`, { reason: "RTN equivocado" }))
        .status,
    ).toBe(403);
    const voided = await ctx.call<InvoiceDto>(director, "POST", `/invoices/${secondInvoice.id}/void`, {
      reason: "Salió con el RTN equivocado",
    });
    expect(voided.body).toMatchObject({
      status: "anulada",
      voidReason: "Salió con el RTN equivocado",
      voidedByName: "Directora",
    });
    const again = await ctx.call<InvoiceDto>(secretary, "POST", `/payments/${early.id}/invoice`, {
      buyerName: "Juan López",
      buyerRtn: "08011980000001",
    });
    expect(again.body).toMatchObject({
      number: "001-001-01-00000003",
      buyerName: "Juan López",
      buyerRtn: "08011980000001",
    });
    const receipt = await ctx.call<PaymentDto>(secretary, "GET", `/payments/${early.id}`);
    expect(receipt.body.invoice).toMatchObject({ number: "001-001-01-00000003", status: "emitida" });
  });

  it("con el rango agotado el pago se confirma igual y queda dicho por qué no salió la factura", async () => {
    const res = await pay(luis.id, ["Mensualidad diciembre"]);
    expect(res.status).toBe(201);
    expect(res.body.invoice).toBeNull();
    const [skipped] = await ctx.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.action, "invoice.not_issued"), eq(auditEvents.entityId, res.body.id)));
    expect(skipped?.data).toMatchObject({ reason: expect.stringMatching(/Se terminaron los números/) });
    const issue = await ctx.call<{ message: string }>(
      secretary,
      "POST",
      `/payments/${res.body.id}/invoice`,
      {},
    );
    expect(issue.status).toBe(409);
    const settings = (await ctx.call<FiscalSettingsDto>(director, "GET", "/fiscal-settings")).body;
    expect(settings.ranges[0]?.status).toBe("agotado");
    expect(settings.warnings[0]).toMatch(/Se terminaron los números/);

    // Con el nuevo CAI se puede facturar otra vez, siguiendo la numeración.
    await ctx.call(director, "POST", "/fiscal-ranges", {
      cai: "B1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5-D7",
      establishment: "001",
      emissionPoint: "001",
      rangeFrom: 4,
      rangeTo: 500,
      deadline: "2027-11-30",
    });
    const late = await ctx.call<InvoiceDto>(secretary, "POST", `/payments/${res.body.id}/invoice`, {});
    expect(late.body).toMatchObject({
      number: "001-001-01-00000004",
      cai: "B1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5-D7",
    });
  });

  it("al anular el pago se anula su factura", async () => {
    const res = await ctx.call<PaymentDto>(director, "POST", `/payments/${first.id}/void`, {
      reason: "Se cobró al alumno equivocado",
    });
    expect(res.body.invoice).toMatchObject({ number: "001-001-01-00000001", status: "anulada" });
    const inv = (await invoice(director, first.invoice?.id as string)).body;
    expect(inv).toMatchObject({
      status: "anulada",
      voidReason: "Pago anulado: Se cobró al alumno equivocado",
    });
  });

  it("el libro de ventas del mes suma solo lo vigente", async () => {
    expect((await ctx.call(mother, "GET", "/invoices")).status).toBe(403);
    const book = (await ctx.call<InvoiceBookDto>(secretary, "GET", `/invoices?mes=${thisMonth}`)).body;
    expect(book.invoices.map((i) => [i.number, i.status])).toEqual([
      ["001-001-01-00000001", "anulada"],
      ["001-001-01-00000002", "anulada"],
      ["001-001-01-00000003", "emitida"],
      ["001-001-01-00000004", "emitida"],
    ]);
    expect(book).toMatchObject({ issued: 2, voided: 2 });
    expect(book.totals).toMatchObject({ exemptCents: 1600_00, isv15Cents: 0, totalCents: 1600_00 });
  });
});
