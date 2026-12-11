import type { CreatedUserDto, FamilyAccountDto, PushPayload } from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sendPendingNotices } from "../src/lib/messages";
import type { PushSender, PushTarget } from "../src/lib/push";
import { type IdentityTestContext, PASSWORD, setupIdentity } from "./helpers";

/**
 * Recordatorios de pago: academic los pide solo, cada mañana, por la ruta interna (con la llave entre
 * servicios, sin la sesión de nadie). La oficina también puede mandarlos a mano.
 */

const KEY = "llave-interna-de-prueba-con-mas-de-32-caracteres";
const WORKDAY = new Date("2026-11-10T16:00:00Z"); // martes 10:00 en Honduras
const NIGHT = new Date("2026-11-11T03:00:00Z"); // martes 21:00
const MORNING = new Date("2026-11-11T12:05:00Z"); // miércoles 6:05

let clock = WORKDAY;
const sent: { target: PushTarget; payload: PushPayload }[] = [];
const fakePush: PushSender = {
  publicKey: "llave-publica-de-prueba",
  async send(target, payload) {
    sent.push({ target, payload });
    return "sent";
  },
};

let ctx: IdentityTestContext;
let schoolId: string;
let secretary: { id: string; token: string };
let teacher: { id: string; token: string };
let parent: { id: string; token: string };
let otherParent: { id: string; token: string };
const phoneOf = new Map<string, string>();

async function staff(slug: string, adminToken: string, name: string, role: string) {
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}@${slug}.hn`;
  const res = await ctx.app.inject({
    method: "POST",
    url: "/users",
    headers: ctx.auth(adminToken),
    payload: { name, email, password: PASSWORD, role },
  });
  if (res.statusCode !== 201) throw new Error(res.body);
  return { id: (res.json() as CreatedUserDto).id, token: await ctx.tokenFor(email) };
}
async function family(officeToken: string, name: string, nationalId: string) {
  const account = (
    await ctx.app.inject({
      method: "POST",
      url: "/family-accounts",
      headers: ctx.auth(officeToken),
      payload: { name, nationalId },
    })
  ).json<FamilyAccountDto>();
  return { id: account.userId, token: await ctx.tokenFor(nationalId, account.temporaryPassword as string) };
}
async function phone(who: { token: string }, name: string) {
  const endpoint = `https://push.ejemplo.test/${name}`;
  phoneOf.set(endpoint, name);
  const res = await ctx.app.inject({
    method: "POST",
    url: "/push/subscriptions",
    headers: ctx.auth(who.token),
    payload: { endpoint, keys: { p256dh: "B", auth: "A" } },
  });
  expect(res.statusCode).toBe(204);
}
const internal = (payload: object, key: string | null = KEY) =>
  ctx.app.inject({
    method: "POST",
    url: "/internal/notices",
    headers: key === null ? {} : { "x-internal-key": key },
    payload,
  });
const reached = () => sent.map((s) => phoneOf.get(s.target.endpoint)).sort();

beforeAll(async () => {
  ctx = await setupIdentity({}, { push: fakePush, now: () => clock, internalApiKey: KEY });
  const school = await ctx.createSchool("escuela-cobros");
  schoolId = school.schoolId;
  secretary = await staff("escuela-cobros", school.adminToken, "Sara Secretaria", "secretaria");
  teacher = await staff("escuela-cobros", school.adminToken, "Ana Docente", "docente");
  parent = await family(secretary.token, "María López", "0801198501234");
  const other = await ctx.createSchool("otra-escuela-cobros");
  otherParent = await family(other.adminToken, "Juan Pérez", "0801198705678");
  await phone(parent, "familia");
  await phone(teacher, "maestra");
  await phone(otherParent, "otra-familia");
});
afterAll(() => ctx.close());

describe("recordatorios de pago por la ruta interna", () => {
  it("sin la llave, o con otra, no se avisa a nadie", async () => {
    sent.length = 0;
    const body = { schoolId, kind: "pago_vencido", userIds: [parent.id] };
    expect((await internal(body, null)).statusCode).toBe(401);
    expect((await internal(body, "otra-llave-que-no-es-la-de-la-instalacion")).statusCode).toBe(401);
    // El token de una persona tampoco sirve para la ruta interna.
    const withToken = await ctx.app.inject({
      method: "POST",
      url: "/internal/notices",
      headers: ctx.auth(secretary.token),
      payload: body,
    });
    expect(withToken.statusCode).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it("solo llega a las cuentas de familia del centro indicado, con un texto sin montos", async () => {
    sent.length = 0;
    const res = await internal({
      schoolId,
      kind: "pago_vencido",
      userIds: [parent.id, teacher.id, otherParent.id],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ queued: 1, sent: 1 });
    expect(reached()).toEqual(["familia"]);
    expect(sent[0]?.payload).toEqual({
      title: "Pago vencido",
      body: "Tienes un pago pendiente que ya venció. Míralo en CONECTA.",
      url: "/panel/pagos/familia",
      tag: "aviso-pago_vencido",
    });
  });

  it("solo los recordatorios de pago: ningún otro aviso entra por aquí", async () => {
    expect((await internal({ schoolId, kind: "aviso", userIds: [parent.id] })).statusCode).toBe(400);
    expect((await internal({ schoolId, kind: "pago_proximo", userIds: [] })).statusCode).toBe(400);
  });

  it("quien apagó los recordatorios de pago no los recibe", async () => {
    const prefs = (muted: string[]) =>
      ctx.app.inject({
        method: "PUT",
        url: "/notifications/preferences",
        headers: ctx.auth(parent.token),
        payload: { muted, fromHour: 6, toHour: 19 },
      });
    expect((await prefs(["pagos"])).statusCode).toBe(200);
    sent.length = 0;
    clock = new Date(WORKDAY.getTime() + 10 * 60_000);
    expect((await internal({ schoolId, kind: "pago_proximo", userIds: [parent.id] })).json()).toEqual({
      queued: 0,
      sent: 0,
    });
    expect(sent).toHaveLength(0);
    expect((await prefs([])).statusCode).toBe(200);
  });

  it("de noche queda guardado y sale al empezar la jornada", async () => {
    clock = NIGHT;
    sent.length = 0;
    expect((await internal({ schoolId, kind: "pago_proximo", userIds: [parent.id] })).json()).toEqual({
      queued: 1,
      sent: 0,
    });
    expect(await sendPendingNotices(ctx.db, { web: fakePush, native: null }, MORNING)).toBe(1);
    expect(reached()).toEqual(["familia"]);
    expect(sent[0]?.payload.title).toBe("Pago por vencer");
  });

  it("la oficina también lo manda a mano; la maestra no", async () => {
    clock = new Date(WORKDAY.getTime() + 60 * 60_000);
    sent.length = 0;
    const notify = (token: string, kind: string) =>
      ctx.app.inject({
        method: "POST",
        url: "/notices",
        headers: ctx.auth(token),
        payload: { kind, userIds: [parent.id] },
      });
    expect((await notify(secretary.token, "pago_vencido")).statusCode).toBe(204);
    expect(reached()).toEqual(["familia"]);
    expect((await notify(teacher.token, "pago_vencido")).statusCode).toBe(403);
  });
});

describe("sin llave interna configurada", () => {
  it("la ruta no existe", async () => {
    const plain = await setupIdentity({}, { push: fakePush, now: () => WORKDAY });
    const res = await plain.app.inject({
      method: "POST",
      url: "/internal/notices",
      headers: { "x-internal-key": KEY },
      payload: { schoolId, kind: "pago_vencido", userIds: [parent.id] },
    });
    expect(res.statusCode).toBe(404);
    await plain.close();
  });
});
