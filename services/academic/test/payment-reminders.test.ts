import { randomUUID } from "node:crypto";
import type {
  BalanceRowDto,
  InternalNoticeRequest,
  PaymentSettingsDto,
  PortalAccessDto,
  SendRemindersResultDto,
  StudentDetailDto,
} from "@escolar/shared";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { feeItems, paymentReminders, studentCharges } from "../src/db/schema";
import { type InternalNotifier, runPaymentReminders } from "../src/lib/payment-reminders";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

let ctx: AcademicTestContext;
const schoolA = randomUUID();
const schoolB = randomUUID();
let directorA: TestUser;
let secretaryA: TestUser;
let teacherA: TestUser;
let directorB: TestUser;
let luis: StudentDetailDto; // su mamá tiene cuenta
let pedro: StudentDetailDto; // nadie de su familia tiene cuenta
let rosa: StudentDetailDto; // centro B
let motherId: string;
let fatherBId: string;

/** Lo que academic le pidió a identity (en orden), como lo recibiría /internal/notices. */
const sent: InternalNoticeRequest[] = [];
const notify: InternalNotifier = async (request) => {
  sent.push(request);
  return { queued: 0, sent: request.userIds.length };
};
const run = (today: string, notifier: InternalNotifier = notify) =>
  runPaymentReminders(ctx.db, notifier, today);
/** Lo que se pidió para un centro desde la última llamada. */
function drain(schoolId: string) {
  const mine = sent.filter((s) => s.schoolId === schoolId);
  sent.length = 0;
  return mine;
}

async function student(secretary: TestUser, firstNames: string, nationalId?: string) {
  const sections = (await ctx.call<Array<{ id: string }>>(secretary, "GET", "/sections")).body;
  return (
    await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
      firstNames,
      lastNames: "López",
      guardians: [guardian(nationalId ? { nationalId } : {})],
      sectionId: sections[0]?.id,
    })
  ).body;
}
async function giveAccess(secretary: TestUser, s: StudentDetailDto) {
  return (
    await ctx.call<PortalAccessDto>(secretary, "POST", `/guardians/${s.guardians[0]?.id}/portal-access`, {})
  ).body.userId;
}
async function fee(who: TestUser, name: string, dueOn: string) {
  const res = await ctx.call<{ id: string }>(who, "POST", "/fees", {
    name,
    amount: "500",
    dueOn,
    scope: "centro",
  });
  expect(res.status).toBe(201);
  const [item] = await ctx.db.select().from(feeItems).where(eq(feeItems.name, name));
  return item?.id as string;
}
async function chargeOf(studentId: string, feeId: string) {
  const [charge] = await ctx.db
    .select()
    .from(studentCharges)
    .where(and(eq(studentCharges.studentId, studentId), eq(studentCharges.feeItemId, feeId)));
  if (!charge) throw new Error("cargo no encontrado");
  return charge;
}

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-11-09" });
  directorA = await ctx.user("admin", schoolA, "Directora");
  secretaryA = await ctx.user("secretaria", schoolA, "Sofía Secretaria");
  teacherA = await ctx.user("docente", schoolA, "Ana Maestra");
  await ctx.seedStructure(directorA);
  luis = await student(secretaryA, "Luis", "0801198501234");
  pedro = await student(secretaryA, "Pedro");
  motherId = await giveAccess(secretaryA, luis);

  directorB = await ctx.user("admin", schoolB, "Director B");
  await ctx.seedStructure(directorB);
  rosa = await student(directorB, "Rosa", "0801197700001");
  fatherBId = await giveAccess(directorB, rosa);
});
afterAll(async () => {
  await ctx.close();
});

describe("configuración de los recordatorios", () => {
  it("vienen encendidos, tres días antes", async () => {
    const res = await ctx.call<PaymentSettingsDto>(directorA, "GET", "/payment-settings");
    expect(res.body.reminders).toEqual({ enabled: true, daysBefore: 3 });
  });

  it("la dirección los apaga o cambia los días; la secretaría no", async () => {
    const off = await ctx.call<PaymentSettingsDto>(directorB, "PUT", "/payment-settings/reminders", {
      enabled: false,
      daysBefore: 5,
    });
    expect(off.status).toBe(200);
    expect(off.body.reminders).toEqual({ enabled: false, daysBefore: 5 });
    expect(
      (await ctx.call(directorB, "PUT", "/payment-settings/reminders", { enabled: true, daysBefore: 11 }))
        .status,
    ).toBe(400);
    expect(
      (await ctx.call(secretaryA, "PUT", "/payment-settings/reminders", { enabled: false, daysBefore: 3 }))
        .status,
    ).toBe(403);
    // Lo demás de la configuración no se toca.
    expect(
      (await ctx.call<PaymentSettingsDto>(directorB, "GET", "/payment-settings")).body.reminders,
    ).toEqual({
      enabled: false,
      daysBefore: 5,
    });
  });
});

describe("recordatorios automáticos", () => {
  let mensualidad: string;
  let excursion: string;
  let libros: string;

  it("«por vencer»: una vez, solo a las familias con cuenta, y no despierta deudas viejas", async () => {
    mensualidad = await fee(secretaryA, "Mensualidad noviembre", "2026-11-11");
    excursion = await fee(secretaryA, "Excursión", "2026-12-30");
    libros = await fee(secretaryA, "Libros", "2026-09-01"); // venció hace más de 30 días
    await fee(directorB, "Mensualidad B", "2026-11-10"); // el centro B los tiene apagados

    expect(await run("2026-11-09")).toEqual({ students: 1, accounts: 1 });
    expect(drain(schoolA)).toEqual([{ schoolId: schoolA, kind: "pago_proximo", userIds: [motherId] }]);
    expect(drain(schoolB)).toEqual([]);
    // Pedro no tiene a quién avisar, pero su cargo queda marcado: no se reintenta cada 5 minutos.
    expect((await chargeOf(pedro.id, mensualidad)).reminderBeforeOn).toBe("2026-11-09");
    expect((await chargeOf(luis.id, libros)).reminderOverdueOn).toBeNull();

    // La siguiente vuelta del día no repite nada.
    expect(await run("2026-11-09")).toEqual({ students: 0, accounts: 0 });
    expect(sent).toEqual([]);
  });

  it("la oficina ve quién recibe recordatorios y cuándo fue el último", async () => {
    const rows = (await ctx.call<BalanceRowDto[]>(secretaryA, "GET", "/payments/balances")).body;
    const luisRow = rows.find((r) => r.studentId === luis.id);
    const pedroRow = rows.find((r) => r.studentId === pedro.id);
    expect(luisRow?.reachable).toBe(true);
    expect(luisRow?.lastReminderAt).not.toBeNull();
    expect(pedroRow).toMatchObject({ reachable: false, lastReminderAt: null });
  });

  it("«vencido»: al día siguiente de vencer y luego cada semana, hasta tres veces", async () => {
    const vencidos = async (today: string) => {
      await run(today);
      return drain(schoolA).filter((s) => s.kind === "pago_vencido").length;
    };
    expect(await vencidos("2026-11-12")).toBe(1);
    expect(await vencidos("2026-11-13")).toBe(0);
    expect(await vencidos("2026-11-18")).toBe(0);
    expect(await vencidos("2026-11-19")).toBe(1);
    expect(await vencidos("2026-11-26")).toBe(1);
    expect(await vencidos("2026-12-03")).toBe(0);
    expect(await vencidos("2026-12-10")).toBe(0);
    expect(await chargeOf(luis.id, mensualidad)).toMatchObject({
      overdueReminders: 3,
      reminderOverdueOn: "2026-11-26",
    });
    expect((await chargeOf(luis.id, excursion)).reminderBeforeOn).toBeNull();
  });

  it("si en la misma vuelta hay uno vencido y otro por vencer, la familia recibe un solo aviso: el vencido", async () => {
    const uniforme = await fee(secretaryA, "Uniforme", "2026-12-12");
    const deportes = await fee(secretaryA, "Deportes", "2026-12-11");
    expect(await run("2026-12-12")).toEqual({ students: 1, accounts: 1 });
    expect(drain(schoolA)).toEqual([{ schoolId: schoolA, kind: "pago_vencido", userIds: [motherId] }]);
    expect((await chargeOf(luis.id, uniforme)).reminderBeforeOn).toBe("2026-12-12");
    expect((await chargeOf(luis.id, deportes)).overdueReminders).toBe(1);
  });

  it("lo pagado y los cobros anulados no se recuerdan", async () => {
    const gira = await fee(secretaryA, "Gira", "2026-12-28");
    const graduacion = await fee(secretaryA, "Graduación", "2026-12-29");
    expect((await ctx.call(directorA, "POST", `/fees/${gira}/cancel`)).status).toBe(200);
    const charge = await chargeOf(luis.id, graduacion);
    const paid = await ctx.call(secretaryA, "POST", "/payments", {
      studentId: luis.id,
      chargeIds: [charge.id],
      method: "efectivo",
    });
    expect(paid.status).toBe(201);
    await run("2026-12-27");
    drain(schoolA);
    // La excursión (30/12) sigue pendiente y sí entra; la gira y la graduación no.
    expect((await chargeOf(luis.id, excursion)).reminderBeforeOn).toBe("2026-12-27");
    expect((await chargeOf(luis.id, gira)).reminderBeforeOn).toBeNull();
    expect((await chargeOf(luis.id, graduacion)).reminderBeforeOn).toBeNull();
  });

  it("si identity no responde, nada queda marcado y se manda en la próxima vuelta", async () => {
    await ctx.call(directorB, "PUT", "/payment-settings/reminders", { enabled: true, daysBefore: 5 });
    const [mensualidadB] = await ctx.db.select().from(feeItems).where(eq(feeItems.name, "Mensualidad B"));
    const failing: InternalNotifier = async () => {
      throw new Error("identity caído");
    };
    await expect(run("2026-11-09", failing)).rejects.toThrow("identity caído");
    expect((await chargeOf(rosa.id, mensualidadB?.id as string)).reminderBeforeOn).toBeNull();

    expect(await run("2026-11-09")).toEqual({ students: 1, accounts: 1 });
    expect(drain(schoolB)).toEqual([{ schoolId: schoolB, kind: "pago_proximo", userIds: [fatherBId] }]);
  });

  it("con los recordatorios apagados no sale nada", async () => {
    await ctx.call(directorB, "PUT", "/payment-settings/reminders", { enabled: false, daysBefore: 3 });
    await run("2026-11-11"); // la mensualidad B venció ayer
    expect(drain(schoolB)).toEqual([]);
  });
});

describe("recordar a mano desde la oficina", () => {
  it("si ya le llegó el automático hoy, no se le vuelve a recordar", async () => {
    const res = await ctx.call<{ error: { message: string } }>(secretaryA, "POST", "/payments/reminders", {
      studentId: luis.id,
    });
    expect(res.status).toBe(409);
    // Para lo que sigue, como si los automáticos hubieran salido ayer.
    await ctx.db.delete(paymentReminders);
  });

  it("a una familia: le llega el aviso y queda anotado", async () => {
    ctx.notices.length = 0;
    const res = await ctx.call<SendRemindersResultDto>(secretaryA, "POST", "/payments/reminders", {
      studentId: luis.id,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ students: 1, accounts: 1, skipped: 0 });
    // Hoy (9/11) tiene los libros vencidos.
    expect(ctx.notices).toEqual([{ kind: "pago_vencido", userIds: [motherId] }]);
    const row = (await ctx.call<BalanceRowDto[]>(secretaryA, "GET", "/payments/balances")).body.find(
      (r) => r.studentId === luis.id,
    );
    expect(row?.lastReminderAt).not.toBeNull();
  });

  it("no se le recuerda dos veces el mismo día", async () => {
    const res = await ctx.call<{ error: { message: string } }>(secretaryA, "POST", "/payments/reminders", {
      studentId: luis.id,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain("ya se le recordó hoy");
  });

  it("sin cuenta en CONECTA o sin pagos pendientes, explica por qué", async () => {
    const noAccount = await ctx.call<{ error: { message: string } }>(
      secretaryA,
      "POST",
      "/payments/reminders",
      {
        studentId: pedro.id,
      },
    );
    expect(noAccount.status).toBe(400);
    expect(noAccount.body.error.message).toContain("cuenta en CONECTA");

    const nuevo = await student(secretaryA, "Mario");
    const nothing = await ctx.call<{ error: { message: string } }>(
      secretaryA,
      "POST",
      "/payments/reminders",
      {
        studentId: nuevo.id,
      },
    );
    expect(nothing.status).toBe(400);
    expect(nothing.body.error.message).toContain("no tiene pagos pendientes");
  });

  it("a todos los que tienen saldo vencido: cuenta a quiénes no se pudo", async () => {
    ctx.notices.length = 0;
    const res = await ctx.call<SendRemindersResultDto>(secretaryA, "POST", "/payments/reminders", {});
    // Luis ya recibió hoy y Pedro no tiene cuenta.
    expect(res.body).toEqual({ students: 0, accounts: 0, skipped: 2 });
    expect(ctx.notices).toEqual([]);
  });

  it("los maestros no pueden", async () => {
    expect((await ctx.call(teacherA, "POST", "/payments/reminders", { studentId: luis.id })).status).toBe(
      403,
    );
  });
});
