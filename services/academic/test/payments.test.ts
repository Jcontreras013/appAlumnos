import { randomUUID } from "node:crypto";
import type {
  BalanceRowDto,
  FeeDto,
  MonthCollectionDto,
  PaymentDto,
  PaymentSettingsDto,
  PortalAccessDto,
  StudentAccountDto,
  StudentDetailDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "../src/lib/secret-box";
import { fakeTilopay, TEST_TILOPAY } from "./fake-tilopay";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

let ctx: AcademicTestContext;
const tilopay = fakeTilopay();
let director: TestUser;
let secretary: TestUser;
let teacher: TestUser;
let mother: TestUser;
let luis: StudentDetailDto; // 1A, hijo de la mamá
let pedro: StudentDetailDto; // 1B
let structure: Awaited<ReturnType<AcademicTestContext["seedStructure"]>>;
const schoolId = randomUUID();

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-11-09" });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  teacher = await ctx.user("docente", schoolId, "Ana Maestra");
  structure = await ctx.seedStructure(director);
  const create = async (firstNames: string, sectionId: string, mom?: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        guardians: [guardian(mom ? { nationalId: mom } : {})],
        sectionId,
      })
    ).body;
  luis = await create("Luis", structure.sectionA.id, "0801198501234");
  pedro = await create("Pedro", structure.sectionB.id);
  const access = (
    await ctx.call<PortalAccessDto>(
      secretary,
      "POST",
      `/guardians/${luis.guardians[0]?.id}/portal-access`,
      {},
    )
  ).body;
  mother = await ctx.user("padre", schoolId, "María López", access.userId);
});
afterAll(async () => {
  tilopay.restore();
  await ctx.close();
});

const account = (who: TestUser, studentId: string) =>
  ctx.call<StudentAccountDto>(who, "GET", `/students/${studentId}/account`);

describe("cobros", () => {
  it("la secretaría crea un cobro para todo el centro: un cargo por alumno matriculado", async () => {
    const res = await ctx.call<{ students: number; scopeLabel: string }>(secretary, "POST", "/fees", {
      name: "Matrícula 2026",
      amount: "1,500.00",
      dueOn: "2026-11-01",
      scope: "centro",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ students: 2, scopeLabel: "Todo el centro" });
    const mine = await account(secretary, luis.id);
    expect(mine.body.charges).toMatchObject([{ name: "Matrícula 2026", amountCents: 150000, overdue: true }]);
    expect(mine.body).toMatchObject({ pendingCents: 150000, overdueCents: 150000 });
  });

  it("también por sección, y valida el monto y a quiénes se cobra", async () => {
    const res = await ctx.call<{ students: number; scopeLabel: string }>(secretary, "POST", "/fees", {
      name: "Mensualidad diciembre",
      amount: "800",
      dueOn: "2026-12-05",
      scope: "seccion",
      targetId: structure.sectionA.id,
    });
    expect(res.body).toMatchObject({ students: 1, scopeLabel: "Primer grado A" });
    expect(
      (
        await ctx.call(secretary, "POST", "/fees", {
          name: "X",
          amount: "1",
          dueOn: "2026-12-01",
          scope: "centro",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await ctx.call(secretary, "POST", "/fees", {
          name: "Uniforme",
          amount: "-5",
          dueOn: "2026-12-01",
          scope: "centro",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await ctx.call(secretary, "POST", "/fees", {
          name: "Uniforme",
          amount: "5",
          dueOn: "2026-12-01",
          scope: "grado",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await ctx.call(teacher, "POST", "/fees", {
          name: "Uniforme",
          amount: "5",
          dueOn: "2026-12-01",
          scope: "centro",
        })
      ).status,
    ).toBe(403);
  });

  it("la lista de cobros muestra lo cobrado y lo pendiente", async () => {
    const fees = await ctx.call<FeeDto[]>(director, "GET", "/fees");
    const matricula = fees.body.find((f) => f.name === "Matrícula 2026");
    expect(matricula).toMatchObject({ charges: 2, paid: 0, pendingCents: 300000, collectedCents: 0 });
  });

  it("quién debe: un renglón por alumno con su sección", async () => {
    const res = await ctx.call<BalanceRowDto[]>(secretary, "GET", "/payments/balances");
    expect(res.body.find((r) => r.studentId === luis.id)).toMatchObject({
      sectionLabel: "Primer grado A",
      pendingCents: 230000,
      overdueCents: 150000,
      pendingCharges: 2,
    });
    const onlyB = await ctx.call<BalanceRowDto[]>(
      secretary,
      "GET",
      `/payments/balances?sectionId=${structure.sectionB.id}`,
    );
    expect(onlyB.body.map((r) => r.studentId)).toEqual([pedro.id]);
  });

  it("el cobro del mes: lo que vence este mes y cuánto ya se pagó", async () => {
    const res = await ctx.call<MonthCollectionDto>(director, "GET", "/payments/month");
    expect(res.status).toBe(200);
    // Hoy es 2026-11-09: vence la matrícula de los dos alumnos de Primer grado A; diciembre no cuenta.
    expect(res.body).toEqual({
      month: "2026-11",
      dueCents: 300000,
      paidCents: 0,
      charges: 2,
      paidCharges: 0,
    });
    expect((await ctx.call(teacher, "GET", "/payments/month")).status).toBe(403);
  });
});

describe("pagos en la oficina", () => {
  let paymentId: string;

  it("registra el pago en efectivo con recibo numerado y los cobros quedan pagados", async () => {
    const before = await account(secretary, luis.id);
    const charge = before.body.charges.find((c) => c.name === "Matrícula 2026");
    const res = await ctx.call<PaymentDto>(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [charge?.id],
      method: "efectivo",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      receiptNumber: 1,
      amountCents: 150000,
      status: "confirmado",
      byName: "Sofía Secretaria",
      items: [{ name: "Matrícula 2026", amountCents: 150000 }],
    });
    paymentId = res.body.id;
    const after = await account(secretary, luis.id);
    expect(after.body.pendingCents).toBe(80000);
    // Pagar dos veces el mismo cobro no se puede.
    const again = await ctx.call(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [charge?.id],
      method: "efectivo",
    });
    expect(again.status).toBe(409);
  });

  it("solo la dirección anula un pago: el cobro vuelve a quedar pendiente", async () => {
    expect(
      (await ctx.call(secretary, "POST", `/payments/${paymentId}/void`, { reason: "Error" })).status,
    ).toBe(403);
    const res = await ctx.call<PaymentDto>(director, "POST", `/payments/${paymentId}/void`, {
      reason: "Se registró a otro alumno",
    });
    expect(res.body).toMatchObject({ status: "anulado", voidReason: "Se registró a otro alumno" });
    expect((await account(secretary, luis.id)).body.pendingCents).toBe(230000);
  });

  it("el recibo lo ve la familia de ese alumno, no otra", async () => {
    expect((await ctx.call<PaymentDto>(mother, "GET", `/payments/${paymentId}`)).status).toBe(200);
    expect((await ctx.call(mother, "GET", `/students/${pedro.id}/account`)).status).toBe(403);
    expect((await ctx.call(mother, "GET", `/family/children/${pedro.id}/account`)).status).toBe(404);
  });
});

describe("configuración de la pasarela", () => {
  it("sin activar, la familia no puede pagar con tarjeta", async () => {
    const mine = await ctx.call<StudentAccountDto>(mother, "GET", `/family/children/${luis.id}/account`);
    expect(mine.body.onlinePayments).toBe(false);
    const charge = mine.body.charges.find((c) => c.status === "pendiente");
    const res = await ctx.call(mother, "POST", `/family/children/${luis.id}/pay`, {
      chargeIds: [charge?.id],
      email: "maria@correo.hn",
      returnBase: "https://conecta.test",
    });
    expect(res.status).toBe(409);
  });

  it("la dirección la activa en modo de prueba; la contraseña nunca se devuelve", async () => {
    expect((await ctx.call(secretary, "GET", "/payment-settings")).status).toBe(403);
    const sinClave = await ctx.call(director, "PUT", "/payment-settings", {
      enabled: true,
      mode: "sandbox",
      apiKey: TEST_TILOPAY.apiKey,
      apiUser: TEST_TILOPAY.apiUser,
    });
    expect(sinClave.status).toBe(400);
    const res = await ctx.call<PaymentSettingsDto>(director, "PUT", "/payment-settings", {
      enabled: true,
      mode: "sandbox",
      ...TEST_TILOPAY,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      enabled: true,
      mode: "sandbox",
      apiKey: TEST_TILOPAY.apiKey,
      apiUser: TEST_TILOPAY.apiUser,
      hasPassword: true,
      canStoreSecrets: true,
      bankInfo: "",
      reminders: { enabled: true, daysBefore: 3 },
    });
    expect(JSON.stringify(res.body)).not.toContain(TEST_TILOPAY.apiPassword);
    // Guardar otra vez sin escribir la contraseña conserva la que ya estaba.
    const again = await ctx.call<PaymentSettingsDto>(director, "PUT", "/payment-settings", {
      enabled: true,
      mode: "sandbox",
      apiKey: TEST_TILOPAY.apiKey,
      apiUser: TEST_TILOPAY.apiUser,
      apiPassword: "",
    });
    expect(again.body.hasPassword).toBe(true);
  });
});

describe("pago con tarjeta (Tilopay)", () => {
  let orderId: string;
  const back = (id: string, body: Record<string, unknown>) =>
    ctx.call<{ status: string }>(mother, "POST", "/payments/online/complete", { orderId: id, ...body });

  it("la familia pide pagar: se crea la orden y Tilopay da el enlace de su página de pago", async () => {
    const mine = await ctx.call<StudentAccountDto>(mother, "GET", `/family/children/${luis.id}/account`);
    expect(mine.body.onlinePayments).toBe(true);
    const ids = mine.body.charges.filter((c) => c.status === "pendiente").map((c) => c.id);
    const res = await ctx.call<{ url: string; orderId: string }>(
      mother,
      "POST",
      `/family/children/${luis.id}/pay`,
      { chargeIds: ids, email: "maria@correo.hn", returnBase: "https://conecta.test/" },
    );
    expect(res.status).toBe(200);
    orderId = res.body.orderId;
    expect(orderId).toMatch(/^[A-Z0-9]+$/);
    expect(res.body.url).toBe(`https://secure.tilopay.com/htmls/${orderId}_prueba.html`);
    expect(tilopay.orders.get(orderId)).toEqual({
      amount: "2300.00",
      currency: "HNL",
      redirect: `https://conecta.test/pagos/volver/${schoolId}`,
      email: "maria@correo.hn",
      firstName: "María",
      lastName: "López",
    });
    expect(JSON.stringify(res.body)).not.toContain(TEST_TILOPAY.apiPassword);
    // Mientras no se confirme, sigue debiendo.
    expect((await account(secretary, luis.id)).body.pendingCents).toBe(230000);
  });

  it("volver diciendo «aprobado» sin que Tilopay lo haya cobrado no confirma nada", async () => {
    const res = await back(orderId, { code: "1" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("pendiente");
    expect((await account(secretary, luis.id)).body.pendingCents).toBe(230000);
  });

  it("cuando Tilopay lo aprueba, el pago se confirma (marcado como prueba), y repetirlo no lo duplica", async () => {
    tilopay.pay(orderId);
    expect((await back(orderId, { code: "1" })).body.status).toBe("confirmado");
    expect((await back(orderId, { code: "1" })).body.status).toBe("confirmado");
    const after = await account(secretary, luis.id);
    expect(after.body.pendingCents).toBe(0);
    const cards = after.body.payments.filter((p) => p.method === "tarjeta");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ status: "confirmado", receiptNumber: 2, amountCents: 230000 });
    expect(cards[0]?.reference).toMatch(/PAGO DE PRUEBA/);
  });

  it("otra familia u otro centro no pueden tocar la orden", async () => {
    const other = await ctx.user("padre", schoolId, "Otro Papá");
    expect((await ctx.call(other, "POST", "/payments/online/complete", { orderId })).status).toBe(404);
    const elsewhere = await ctx.app.inject({
      method: "POST",
      url: `/payments/online/return/${randomUUID()}`,
      payload: { orderId, code: "1" },
    });
    expect(elsewhere.statusCode).toBe(404);
  });

  it("si la familia cancela, el pago queda fallido y lo debido sigue pendiente", async () => {
    await ctx.call(secretary, "POST", "/fees", {
      name: "Uniforme",
      amount: "350",
      dueOn: "2026-12-10",
      scope: "alumno",
      targetId: luis.id,
    });
    const mine = await ctx.call<StudentAccountDto>(mother, "GET", `/family/children/${luis.id}/account`);
    const uniforme = mine.body.charges.find((c) => c.name === "Uniforme");
    const start = await ctx.call<{ orderId: string }>(mother, "POST", `/family/children/${luis.id}/pay`, {
      chargeIds: [uniforme?.id],
      email: "maria@correo.hn",
      returnBase: "https://conecta.test",
    });
    const res = await back(start.body.orderId, { cancelled: true });
    expect(res.body.status).toBe("cancelado");
    expect((await account(secretary, luis.id)).body.pendingCents).toBe(35000);
  });
});

describe("pago con tarjeta: sin cobrar dos veces y sin sesión al volver", () => {
  const start = async (chargeIds: string[]) =>
    (
      await ctx.call<{ orderId: string }>(mother, "POST", `/family/children/${luis.id}/pay`, {
        chargeIds,
        email: "maria@correo.hn",
        returnBase: "https://conecta.test",
      })
    ).body.orderId;
  const pending = async () =>
    (
      await ctx.call<StudentAccountDto>(mother, "GET", `/family/children/${luis.id}/account`)
    ).body.charges.filter((c) => c.status === "pendiente");
  const back = (orderId: string, body: Record<string, unknown>) =>
    ctx.app.inject({
      method: "POST",
      url: `/payments/online/return/${schoolId}`,
      payload: { orderId, ...body },
    });
  const newFee = async (name: string, amount: string) => {
    await ctx.call(secretary, "POST", "/fees", {
      name,
      amount,
      dueOn: "2026-12-12",
      scope: "alumno",
      targetId: luis.id,
    });
    const charge = (await pending()).find((c) => c.name === name);
    if (!charge) throw new Error("falta el cobro");
    return charge;
  };

  it("mientras la familia paga con tarjeta, la oficina no puede cobrar lo mismo", async () => {
    const excursion = await newFee("Excursión", "500");
    const orderId = await start([excursion.id]);
    const office = await ctx.call(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [excursion.id],
      method: "efectivo",
    });
    expect(office.status).toBe(409);
    // Vuelve sin sesión (en la app, el pago se hace en el navegador del teléfono): se confirma con la consulta.
    tilopay.pay(orderId);
    const res = await back(orderId, { code: "1" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "confirmado", duplicate: false, test: true });
    expect(res.json().receiptNumber).toBeGreaterThan(0);
  });

  it("un pago rechazado por el banco o por otro monto no se confirma", async () => {
    const libro = await newFee("Cuaderno", "120");
    const declined = await start([libro.id]);
    tilopay.pay(declined, { code: "0" });
    expect((await back(declined, { code: "0" })).json().status).toBe("cancelado");
    const wrong = await start([libro.id]);
    tilopay.pay(wrong, { amount: "1.00" });
    expect((await back(wrong, { code: "1" })).json().status).toBe("pendiente");
    expect((await pending()).some((c) => c.id === libro.id)).toBe(true);
  });

  it("un segundo intento cierra el anterior; si los dos se pagan, el último queda marcado como pago doble", async () => {
    const libro = await newFee("Libro de inglés", "420");
    const first = await start([libro.id]);
    const second = await start([libro.id]);
    expect(first).not.toBe(second);
    tilopay.pay(second);
    expect((await back(second, { code: "1" })).json().status).toBe("confirmado");
    // El primero también se pagó (dos pestañas): se registra (el banco cobró) y se marca.
    tilopay.pay(first);
    const late = await back(first, { code: "1" });
    expect(late.json()).toMatchObject({ status: "confirmado", duplicate: true });
    const receipt = await ctx.call<PaymentDto>(secretary, "GET", `/payments/${late.json().paymentId}`);
    expect(receipt.body.reference).toMatch(/PAGO DOBLE/);
  });

  it("cancelar sin sesión deja el intento como cancelado; lo debido sigue pendiente", async () => {
    const grad = await newFee("Graduación", "800");
    const orderId = await start([grad.id]);
    const res = await back(orderId, { cancelled: true });
    expect(res.json().status).toBe("cancelado");
    expect((await pending()).some((c) => c.id === grad.id)).toBe(true);
  });

  it("si Tilopay vence el token, CONECTA vuelve a entrar sola", async () => {
    const before = tilopay.logins;
    tilopay.expireToken();
    const bus = await newFee("Transporte", "300");
    const orderId = await start([bus.id]);
    expect(orderId).toBeTruthy();
    expect(tilopay.logins).toBe(before + 1);
  });

  it("en producción, un pago hecho en modo de prueba no se acepta", async () => {
    await ctx.call(director, "PUT", "/payment-settings", {
      enabled: true,
      mode: "produccion",
      apiKey: TEST_TILOPAY.apiKey,
      apiUser: TEST_TILOPAY.apiUser,
    });
    const tour = await newFee("Gira", "250");
    const orderId = await start([tour.id]);
    tilopay.pay(orderId, { environment: "Test" });
    expect((await back(orderId, { code: "1" })).statusCode).toBe(403);
    expect((await pending()).some((c) => c.id === tour.id)).toBe(true);
  });

  it("si Tilopay no acepta las credenciales, la familia ve el motivo y no queda nada apartado", async () => {
    const { db } = ctx;
    const { paymentSettings } = await import("../src/db/schema");
    const { eq } = await import("drizzle-orm");
    await db
      .update(paymentSettings)
      .set({ apiUser: "otro-usuario" })
      .where(eq(paymentSettings.schoolId, schoolId));
    const fee = await newFee("Feria", "100");
    const res = await ctx.call<{ error: { message: string } }>(
      mother,
      "POST",
      `/family/children/${luis.id}/pay`,
      {
        chargeIds: [fee.id],
        email: "maria@correo.hn",
        returnBase: "https://conecta.test",
      },
    );
    expect(res.status).toBe(502);
    expect(res.body.error.message).toMatch(/API User/);
    const office = await ctx.call(secretary, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [fee.id],
      method: "efectivo",
    });
    expect(office.status).toBe(201);
  });

  it("sin contraseña guardada no se ofrece la tarjeta", async () => {
    const { db } = ctx;
    const { paymentSettings } = await import("../src/db/schema");
    const { eq } = await import("drizzle-orm");
    await db
      .update(paymentSettings)
      .set({ passwordEncrypted: null })
      .where(eq(paymentSettings.schoolId, schoolId));
    const mine = await ctx.call<StudentAccountDto>(mother, "GET", `/family/children/${luis.id}/account`);
    expect(mine.body.onlinePayments).toBe(false);
  });
});

describe("contraseñas de la pasarela", () => {
  it("se guardan cifradas y solo se abren con la llave de la instalación", () => {
    const sealed = sealSecret("instalacion", "mi-llave-secreta");
    expect(sealed).not.toContain("mi-llave-secreta");
    expect(openSecret("instalacion", sealed)).toBe("mi-llave-secreta");
    expect(() => openSecret("otra", sealed)).toThrow();
  });
});
