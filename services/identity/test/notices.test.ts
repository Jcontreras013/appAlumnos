import type { CreatedUserDto, FamilyAccountDto, PushPayload } from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sendPendingNotices } from "../src/lib/messages";
import type { PushSender, PushTarget } from "../src/lib/push";
import { type IdentityTestContext, PASSWORD, setupIdentity } from "./helpers";

/** Avisos al teléfono de las consultas de familias y de los avisos del centro (los pide academic). */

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
let admin: string;
let teacher: { id: string; token: string };
let secretary: { id: string; token: string };
let parent: { id: string; token: string };
let psychologist: { id: string; token: string };
let otherAdmin: { id: string; token: string };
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
const call = async (token: string, url: string, payload: object) =>
  (await ctx.app.inject({ method: "POST", url, headers: ctx.auth(token), payload })).statusCode;
async function phone(who: { id: string; token: string }, name: string) {
  const endpoint = `https://push.ejemplo.test/${name}`;
  phoneOf.set(endpoint, name);
  expect(await call(who.token, "/push/subscriptions", { endpoint, keys: { p256dh: "B", auth: "A" } })).toBe(
    204,
  );
}
const notify = (token: string, payload: object) => call(token, "/notices", payload);
const reached = () => sent.map((s) => phoneOf.get(s.target.endpoint)).sort();

beforeAll(async () => {
  ctx = await setupIdentity({}, { push: fakePush, now: () => clock });
  const school = await ctx.createSchool("escuela-avisos");
  admin = school.adminToken;
  teacher = await staff("escuela-avisos", admin, "Ana Docente", "docente");
  secretary = await staff("escuela-avisos", admin, "Sara Secretaria", "secretaria");
  psychologist = await staff("escuela-avisos", admin, "Pedro Orientador", "psicologia");
  const account = (
    await ctx.app.inject({
      method: "POST",
      url: "/family-accounts",
      headers: ctx.auth(secretary.token),
      payload: { name: "María López", nationalId: "0801198501234" },
    })
  ).json<FamilyAccountDto>();
  parent = {
    id: account.userId,
    token: await ctx.tokenFor("0801198501234", account.temporaryPassword as string),
  };
  const other = await ctx.createSchool("otra-escuela-avisos");
  otherAdmin = await staff("otra-escuela-avisos", other.adminToken, "Otra Docente", "docente");
  const adminMe = (await ctx.app.inject({ method: "GET", url: "/me", headers: ctx.auth(admin) })).json<{
    user: { id: string };
  }>();
  await phone({ id: adminMe.user.id, token: admin }, "direccion");
  await phone(teacher, "maestra");
  await phone(secretary, "secretaria");
  await phone(parent, "familia");
  await phone(psychologist, "psicologia");
  await phone(otherAdmin, "otro-centro");
});
afterAll(() => ctx.close());

describe("avisos de consultas y del centro", () => {
  it("la familia activa los avisos y avisa a la maestra de su consulta, con un texto fijo", async () => {
    clock = WORKDAY;
    sent.length = 0;
    expect(await notify(parent.token, { kind: "consulta_nueva", userIds: [teacher.id] })).toBe(204);
    expect(reached()).toEqual(["maestra"]);
    expect(sent[0]?.payload).toEqual({
      title: "Consulta de una familia",
      body: "Una familia te escribió. Respóndele en CONECTA.",
      url: "/panel/consultas",
      tag: "aviso-consulta_nueva",
    });
  });

  it("dos consultas seguidas no suenan dos veces", async () => {
    sent.length = 0;
    expect(await notify(parent.token, { kind: "consulta_nueva", userIds: [teacher.id] })).toBe(204);
    expect(sent).toHaveLength(0);
  });

  it("a la dirección se le avisa sin saber quiénes son", async () => {
    sent.length = 0;
    expect(await notify(teacher.token, { kind: "consulta_nueva", direction: true })).toBe(204);
    expect(reached()).toEqual(["direccion"]);
  });

  it("la derivación de un maestro llega a psicología sin saber quiénes son; la familia no puede pedirla", async () => {
    sent.length = 0;
    expect(await notify(teacher.token, { kind: "derivacion_nueva", psychology: true })).toBe(204);
    expect(reached()).toEqual(["psicologia"]);
    expect(sent[0]?.payload.url).toBe("/panel/psicologia");
    expect(await notify(parent.token, { kind: "derivacion_nueva", psychology: true })).toBe(403);
  });

  it("una familia no puede avisar a otras familias, a la secretaría ni a otro centro", async () => {
    sent.length = 0;
    clock = new Date(WORKDAY.getTime() + 10 * 60 * 1000);
    expect(
      await notify(parent.token, {
        kind: "cita_cancelada",
        userIds: [parent.id, secretary.id, otherAdmin.id],
      }),
    ).toBe(204);
    expect(sent).toHaveLength(0);
    // Ni pedir un aviso que no le toca.
    expect(await notify(parent.token, { kind: "aviso", userIds: [teacher.id] })).toBe(403);
    expect(await notify(parent.token, { kind: "consulta_respondida", userIds: [teacher.id] })).toBe(403);
  });

  it("el personal avisa a las familias de su centro; el otro centro no recibe nada", async () => {
    sent.length = 0;
    expect(await notify(admin, { kind: "aviso", userIds: [parent.id, otherAdmin.id] })).toBe(204);
    expect(reached()).toEqual(["familia"]);
  });

  it("de noche se guarda y sale al empezar la jornada, una vez", async () => {
    clock = NIGHT;
    sent.length = 0;
    expect(await notify(teacher.token, { kind: "consulta_respondida", userIds: [parent.id] })).toBe(204);
    expect(sent).toHaveLength(0);
    expect(await sendPendingNotices(ctx.db, { web: fakePush, native: null }, NIGHT)).toBe(0);
    expect(await sendPendingNotices(ctx.db, { web: fakePush, native: null }, MORNING)).toBe(1);
    expect(reached()).toEqual(["familia"]);
    expect(sent[0]?.payload.title).toBe("Te respondieron");
    expect(await sendPendingNotices(ctx.db, { web: fakePush, native: null }, MORNING)).toBe(0);
  });

  it("la secretaría no avisa de consultas, y el pedido tiene que decir a quién", async () => {
    expect(await notify(secretary.token, { kind: "consulta_nueva", userIds: [teacher.id] })).toBe(403);
    expect(await notify(admin, { kind: "aviso" })).toBe(400);
  });
});
