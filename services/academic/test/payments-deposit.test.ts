import { randomUUID } from "node:crypto";
import type {
  ChargeDto,
  PaymentDto,
  PaymentSettingsDto,
  PortalAccessDto,
  ReceivedReportDto,
  StudentAccountDto,
  StudentDetailDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/*
 * Depósitos y transferencias: la oficina los registra con banco, fecha y referencia (sin repetir el
 * mismo número), la familia avisa que ya pagó con su comprobante, y la oficina confirma o rechaza.
 */

let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let mother: TestUser;
let otherMother: TestUser;
let luis: StudentDetailDto;
let pedro: StudentDetailDto;
const schoolId = randomUUID();
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(900, 7),
  Buffer.from([0xff, 0xd9]),
]);

const uploadProof = (who: TestUser, paymentId: string) =>
  ctx.app.inject({
    method: "POST",
    url: `/payments/${paymentId}/proof`,
    headers: {
      authorization: `Bearer ${who.token}`,
      "content-type": "image/jpeg",
      "x-file-name": encodeURIComponent("boleta.jpg"),
    },
    payload: JPEG,
  });
const getProof = (who: TestUser, paymentId: string) =>
  ctx.app.inject({
    method: "GET",
    url: `/payments/${paymentId}/proof`,
    headers: { authorization: `Bearer ${who.token}` },
  });

const familyAccount = async (who: TestUser = mother, id = luis.id) =>
  (await ctx.call<StudentAccountDto>(who, "GET", `/family/children/${id}/account`)).body;
const pendingOf = async (studentId: string) =>
  (await ctx.call<StudentAccountDto>(secretary, "GET", `/students/${studentId}/account`)).body.charges.filter(
    (c) => c.status === "pendiente",
  );
const newFee = async (name: string, amount: string, studentId: string): Promise<ChargeDto> => {
  await ctx.call(secretary, "POST", "/fees", {
    name,
    amount,
    dueOn: "2026-11-30",
    scope: "alumno",
    targetId: studentId,
  });
  const charge = (await pendingOf(studentId)).find((c) => c.name === name);
  if (!charge) throw new Error("falta el cobro");
  return charge;
};

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-11-09" });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  const structure = await ctx.seedStructure(director);
  const create = async (firstNames: string, sectionId: string, mom: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        guardians: [guardian({ nationalId: mom })],
        sectionId,
      })
    ).body;
  luis = await create("Luis", structure.sectionA.id, "0801198501234");
  pedro = await create("Pedro", structure.sectionB.id, "0801199004321");
  const portal = async (student: StudentDetailDto, name: string) => {
    const access = (
      await ctx.call<PortalAccessDto>(
        secretary,
        "POST",
        `/guardians/${student.guardians[0]?.id}/portal-access`,
        {},
      )
    ).body;
    return ctx.user("padre", schoolId, name, access.userId);
  };
  mother = await portal(luis, "María López");
  otherMother = await portal(pedro, "Rosa López");
});
afterAll(async () => {
  await ctx.close();
});

describe("la oficina registra depósitos y transferencias", () => {
  it("pide banco y referencia; guarda la fecha del depósito", async () => {
    const charge = await newFee("Mensualidad octubre", "1,200", luis.id);
    const missing = await ctx.call<{ error: { details?: { fields?: Array<{ path: string }> } } }>(
      secretary,
      "POST",
      "/payments",
      { studentId: luis.id, chargeIds: [charge.id], method: "deposito" },
    );
    expect(missing.status).toBe(400);
    const future = await ctx.call(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [charge.id],
      method: "deposito",
      bank: "Banco Atlántida",
      reference: "998877",
      paidOn: "2026-12-01",
    });
    expect(future.status).toBe(400);
    const res = await ctx.call<PaymentDto>(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [charge.id],
      method: "deposito",
      bank: "Banco Atlántida",
      reference: "998877",
      paidOn: "2026-11-07",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "confirmado",
      bank: "Banco Atlántida",
      reference: "998877",
      paidOn: "2026-11-07",
      reported: false,
      hasProof: false,
    });
    // En efectivo no se pide nada más.
    const cash = await newFee("Uniforme", "300", luis.id);
    const paid = await ctx.call<PaymentDto>(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [cash.id],
      method: "efectivo",
    });
    expect(paid.body).toMatchObject({ bank: null, paidOn: null });
  });

  it("el mismo número de depósito del mismo banco no se registra dos veces (aunque cambien guiones o espacios)", async () => {
    const charge = await newFee("Mensualidad noviembre", "1,200", pedro.id);
    const dup = await ctx.call<{ error: { message: string } }>(secretary, "POST", "/payments", {
      studentId: pedro.id,
      chargeIds: [charge.id],
      method: "deposito",
      bank: "banco atlántida",
      reference: "99-88 77",
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.message).toMatch(/recibo 1 \(Luis López\)/);
    // Otro banco con el mismo número sí (son boletas distintas).
    const ok = await ctx.call(secretary, "POST", "/payments", {
      studentId: pedro.id,
      chargeIds: [charge.id],
      method: "transferencia",
      bank: "BAC Credomatic",
      reference: "998877",
    });
    expect(ok.status).toBe(201);
  });
});

describe("la familia avisa que pagó", () => {
  let report: PaymentDto;
  let charge: ChargeDto;

  it("con banco, fecha y referencia; el cobro queda «en revisión» y aparece en la lista de la oficina", async () => {
    charge = await newFee("Mensualidad diciembre", "1,200", luis.id);
    const bad = await ctx.call(mother, "POST", `/family/children/${luis.id}/report`, {
      chargeIds: [charge.id],
      method: "transferencia",
      paidOn: "2026-11-08",
    });
    expect(bad.status).toBe(400);
    const res = await ctx.call<PaymentDto>(mother, "POST", `/family/children/${luis.id}/report`, {
      chargeIds: [charge.id],
      method: "transferencia",
      bank: "Banco Ficohsa",
      reference: "TRF-55501",
      paidOn: "2026-11-08",
    });
    expect(res.status).toBe(201);
    report = res.body;
    expect(report).toMatchObject({
      status: "reportado",
      receiptNumber: null,
      amountCents: 120000,
      byName: "María López",
      reported: true,
    });
    const acct = await familyAccount();
    expect(acct.charges.find((c) => c.id === charge.id)).toMatchObject({
      status: "pendiente",
      inReview: true,
    });
    expect(acct.reports.map((r) => r.id)).toEqual([report.id]);
    const queue = await ctx.call<PaymentDto[]>(secretary, "GET", "/payments/reported");
    expect(queue.body.map((r) => r.id)).toEqual([report.id]);
    // Un aviso no es un recibo.
    expect((await ctx.call(mother, "GET", `/payments/${report.id}`)).status).toBe(404);
  });

  it("no se avisa dos veces del mismo cobro, ni se cobra en la oficina ni con tarjeta mientras se revisa", async () => {
    const again = await ctx.call(mother, "POST", `/family/children/${luis.id}/report`, {
      chargeIds: [charge.id],
      method: "deposito",
      bank: "Banco Atlántida",
      reference: "111222",
      paidOn: "2026-11-08",
    });
    expect(again.status).toBe(409);
    const office = await ctx.call<{ error: { message: string } }>(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [charge.id],
      method: "efectivo",
    });
    expect(office.status).toBe(409);
    expect(office.body.error.message).toMatch(/Pagos por confirmar/);
    // Otra familia no puede avisar por un alumno que no es suyo.
    expect(
      (
        await ctx.call(otherMother, "POST", `/family/children/${luis.id}/report`, {
          chargeIds: [charge.id],
          method: "deposito",
          bank: "Banco Atlántida",
          reference: "333444",
          paidOn: "2026-11-08",
        })
      ).status,
    ).toBe(404);
  });

  it("sube la foto del comprobante; la ve la oficina y su familia, no otra", async () => {
    expect((await uploadProof(otherMother, report.id)).statusCode).toBe(404);
    const up = await uploadProof(mother, report.id);
    expect(up.statusCode).toBe(201);
    const seen = await getProof(secretary, report.id);
    expect(seen.statusCode).toBe(200);
    expect(seen.headers["content-type"]).toBe("image/jpeg");
    expect(seen.rawPayload.length).toBe(JPEG.length);
    expect((await getProof(mother, report.id)).statusCode).toBe(200);
    expect((await getProof(otherMother, report.id)).statusCode).toBe(404);
    const queue = await ctx.call<PaymentDto[]>(secretary, "GET", "/payments/reported");
    expect(queue.body[0]?.hasProof).toBe(true);
  });

  it("la oficina lo confirma: recibo numerado, cobro pagado; la familia ya no puede cambiar el comprobante", async () => {
    const res = await ctx.call<PaymentDto>(secretary, "POST", `/payments/${report.id}/confirm`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "confirmado",
      receiptNumber: 4,
      reviewedByName: "Sofía Secretaria",
      bank: "Banco Ficohsa",
      reported: true,
      hasProof: true,
    });
    const acct = await familyAccount();
    expect(acct.charges.find((c) => c.id === charge.id)).toMatchObject({ status: "pagado", inReview: false });
    expect(acct.reports).toEqual([]);
    expect(acct.payments.some((p) => p.id === report.id)).toBe(true);
    expect((await uploadProof(mother, report.id)).statusCode).toBe(409);
    expect((await ctx.call(secretary, "POST", `/payments/${report.id}/confirm`)).status).toBe(404);
  });

  it("la oficina rechaza con motivo: la familia lo ve y el cobro vuelve a estar libre", async () => {
    const fee = await newFee("Excursión", "450", luis.id);
    const sent = await ctx.call<PaymentDto>(mother, "POST", `/family/children/${luis.id}/report`, {
      chargeIds: [fee.id],
      method: "deposito",
      bank: "Banpaís",
      reference: "445566",
      paidOn: "2026-11-09",
    });
    expect(
      (await ctx.call(secretary, "POST", `/payments/${sent.body.id}/reject`, { reason: "x" })).status,
    ).toBe(400);
    const res = await ctx.call<PaymentDto>(secretary, "POST", `/payments/${sent.body.id}/reject`, {
      reason: "No aparece en el estado de cuenta del banco",
    });
    expect(res.body).toMatchObject({
      status: "rechazado",
      rejectReason: "No aparece en el estado de cuenta del banco",
    });
    const acct = await familyAccount();
    expect(acct.reports.map((r) => [r.status, r.rejectReason])).toEqual([
      ["rechazado", "No aparece en el estado de cuenta del banco"],
    ]);
    expect(acct.charges.find((c) => c.id === fee.id)).toMatchObject({ status: "pendiente", inReview: false });
    // El número rechazado no bloquea volver a avisar con el correcto (ni con el mismo).
    const retry = await ctx.call<PaymentDto>(mother, "POST", `/family/children/${luis.id}/report`, {
      chargeIds: [fee.id],
      method: "deposito",
      bank: "Banpaís",
      reference: "445566",
      paidOn: "2026-11-09",
    });
    expect(retry.status).toBe(201);
    // Quien avisó puede quitar su aviso mientras no se revise; otra persona no.
    expect((await ctx.call(otherMother, "POST", `/payments/${retry.body.id}/withdraw`)).status).toBe(404);
    expect((await ctx.call(mother, "POST", `/payments/${retry.body.id}/withdraw`)).status).toBe(204);
    expect((await familyAccount()).charges.find((c) => c.id === fee.id)?.inReview).toBe(false);
  });

  it("si el cobro se pagó por otro lado, confirmar el aviso no lo cobra dos veces", async () => {
    const fee = await newFee("Libros", "900", pedro.id);
    const sent = await ctx.call<PaymentDto>(otherMother, "POST", `/family/children/${pedro.id}/report`, {
      chargeIds: [fee.id],
      method: "transferencia",
      bank: "Davivienda",
      reference: "DV-1",
      paidOn: "2026-11-09",
    });
    expect(sent.status).toBe(201);
    // La dirección anula el cobro pendiente desde «Cobros»: el aviso ya no se puede confirmar.
    const fees = await ctx.call<Array<{ id: string; name: string }>>(director, "GET", "/fees");
    const feeId = fees.body.find((f) => f.name === "Libros")?.id;
    await ctx.call(director, "POST", `/fees/${feeId}/cancel`);
    const res = await ctx.call<{ error: { message: string } }>(
      secretary,
      "POST",
      `/payments/${sent.body.id}/confirm`,
    );
    expect(res.status).toBe(409);
  });
});

describe("cuentas del centro y reporte de lo recibido", () => {
  it("la dirección escribe las cuentas para depositar y la familia las ve", async () => {
    const info = "BAC Credomatic · cuenta 123456789 · a nombre de Escuela Demo";
    expect((await ctx.call(secretary, "PUT", "/payment-settings/bank-info", { bankInfo: info })).status).toBe(
      403,
    );
    const res = await ctx.call<PaymentSettingsDto>(director, "PUT", "/payment-settings/bank-info", {
      bankInfo: info,
    });
    expect(res.body).toMatchObject({ bankInfo: info, enabled: false });
    expect((await familyAccount()).bankInfo).toBe(info);
  });

  it("totales por forma de pago y por banco en el rango; lo anulado aparte", async () => {
    const res = await ctx.call<ReceivedReportDto>(
      secretary,
      "GET",
      "/payments/received?from=2026-01-01&to=2035-12-31",
    );
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(4);
    expect(res.body.totalCents).toBe(120000 + 30000 + 120000 + 120000);
    expect(res.body.byMethod).toEqual(
      expect.arrayContaining([
        { method: "deposito", totalCents: 120000, count: 1 },
        { method: "transferencia", totalCents: 240000, count: 2 },
        { method: "efectivo", totalCents: 30000, count: 1 },
      ]),
    );
    expect(res.body.byBank).toEqual(
      expect.arrayContaining([
        { bank: "Banco Atlántida", totalCents: 120000, count: 1 },
        { bank: "Banco Ficohsa", totalCents: 120000, count: 1 },
      ]),
    );
    const onlyTransfers = await ctx.call<ReceivedReportDto>(
      secretary,
      "GET",
      "/payments/received?from=2026-01-01&to=2035-12-31&method=transferencia",
    );
    expect(onlyTransfers.body.count).toBe(2);
    const empty = await ctx.call<ReceivedReportDto>(
      secretary,
      "GET",
      "/payments/received?from=2020-01-01&to=2020-12-31",
    );
    expect(empty.body).toMatchObject({ count: 0, totalCents: 0 });
    expect((await ctx.call(mother, "GET", "/payments/received?from=2026-01-01&to=2035-12-31")).status).toBe(
      403,
    );
  });
});
