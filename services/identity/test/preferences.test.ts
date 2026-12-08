import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type FamilyAccountDto,
  type NotificationPreferencesDto,
  type PushPayload,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sendPendingNotices } from "../src/lib/messages";
import { sendWeeklyDigests } from "../src/lib/notices";
import type { PushSender, PushTarget } from "../src/lib/push";
import { type IdentityTestContext, setupIdentity } from "./helpers";

/** Qué avisos quiere cada quien y en qué horario, y el resumen de la semana de los viernes. */

const TUESDAY = new Date("2026-11-10T16:00:00Z"); // martes 10:00 en Honduras
const TUESDAY_NOON = new Date("2026-11-10T18:05:00Z"); // martes 12:05
const WEDNESDAY = new Date("2026-11-11T16:00:00Z"); // miércoles 10:00
const WEDNESDAY_NOON = new Date("2026-11-11T18:05:00Z"); // miércoles 12:05
const THURSDAY_AFTERNOON = new Date("2026-11-12T21:00:00Z"); // jueves 15:00
const FRIDAY_NOON = new Date("2026-11-13T19:00:00Z"); // viernes 13:00
const FRIDAY_AFTERNOON = new Date("2026-11-13T21:00:00Z"); // viernes 15:00
const FRIDAY_LATER = new Date("2026-11-13T21:30:00Z"); // viernes 15:30
const NEXT_FRIDAY = new Date("2026-11-20T21:00:00Z"); // el viernes siguiente, 15:00

let clock = TUESDAY;
const sent: { target: PushTarget; payload: PushPayload }[] = [];
const fakePush: PushSender = {
  publicKey: "llave-publica-de-prueba",
  async send(target, payload) {
    sent.push({ target, payload });
    return "sent";
  },
};
const notifier = { web: fakePush, native: null };

type Person = { id: string; token: string };
let ctx: IdentityTestContext;
let teacher: Person;
let family: Person; // con teléfono y sin preferencias
let quiet: Person; // apagó los avisos del centro y el resumen
let afternoon: Person; // recibe de 12:00 a 19:00
let morning: Person; // recibe de 6:00 a 12:00
let noPhone: Person; // sin avisos en el teléfono
const phoneOf = new Map<string, string>();

const request = async (token: string, method: "GET" | "PUT" | "POST", url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: ctx.auth(token), payload });
const prefs = async (who: Person) =>
  (await request(who.token, "GET", "/notifications/preferences")).json<NotificationPreferencesDto>();
const setPrefs = (who: Person, body: object) => request(who.token, "PUT", "/notifications/preferences", body);
const notify = async (who: Person, payload: object) =>
  (await request(who.token, "POST", "/notices", payload)).statusCode;
const reached = () => sent.map((s) => phoneOf.get(s.target.endpoint)).sort();

async function phone(who: Person, name: string) {
  const endpoint = `https://push.ejemplo.test/${name}`;
  phoneOf.set(endpoint, name);
  const res = await request(who.token, "POST", "/push/subscriptions", {
    endpoint,
    keys: { p256dh: "B", auth: "A" },
  });
  expect(res.statusCode).toBe(204);
}

beforeAll(async () => {
  ctx = await setupIdentity({}, { push: fakePush, now: () => clock });
  const school = await ctx.createSchool("escuela-preferencias");
  const res = await request(school.adminToken, "POST", "/users", {
    name: "Ana Docente",
    email: "ana.docente@escuela-preferencias.hn",
    password: "Una-clave-segura-2026",
    role: "docente",
  });
  if (res.statusCode !== 201) throw new Error(res.body);
  teacher = {
    id: res.json<{ id: string }>().id,
    token: await ctx.tokenFor("ana.docente@escuela-preferencias.hn", "Una-clave-segura-2026"),
  };
  const secretaryRes = await request(school.adminToken, "POST", "/users", {
    name: "Sara Secretaria",
    email: "sara@escuela-preferencias.hn",
    password: "Una-clave-segura-2026",
    role: "secretaria",
  });
  const secretary = await ctx.tokenFor("sara@escuela-preferencias.hn", "Una-clave-segura-2026");
  expect(secretaryRes.statusCode).toBe(201);
  const familyAccount = async (name: string, nationalId: string): Promise<Person> => {
    const account = (
      await request(secretary, "POST", "/family-accounts", { name, nationalId })
    ).json<FamilyAccountDto>();
    return { id: account.userId, token: await ctx.tokenFor(nationalId, account.temporaryPassword as string) };
  };
  family = await familyAccount("María López", "0801198500001");
  quiet = await familyAccount("Rosa Díaz", "0801198500002");
  afternoon = await familyAccount("Juan Pérez", "0801198500003");
  morning = await familyAccount("Lucía Mejía", "0801198500004");
  noPhone = await familyAccount("Pedro Cruz", "0801198500005");
  await phone(teacher, "maestra");
  await phone(family, "familia");
  await phone(quiet, "silencio");
  await phone(afternoon, "tarde");
  await phone(morning, "manana");
});
afterAll(() => ctx.close());

describe("preferencias de avisos", () => {
  it("sin elegir nada, recibe todo en el horario del centro", async () => {
    expect(await prefs(family)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("guarda lo que apaga y su horario, sin repetir temas", async () => {
    const res = await setPrefs(quiet, { muted: ["avisos", "resumen", "avisos"], fromHour: 6, toHour: 19 });
    expect(res.statusCode).toBe(200);
    expect(await prefs(quiet)).toEqual({ muted: ["avisos", "resumen"], fromHour: 6, toHour: 19 });
    expect((await setPrefs(afternoon, { muted: [], fromHour: 12, toHour: 19 })).statusCode).toBe(200);
    expect((await setPrefs(morning, { muted: [], fromHour: 6, toHour: 12 })).statusCode).toBe(200);
    // Las de una persona no cambian las de otra.
    expect(await prefs(family)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("rechaza horarios al revés, fuera del horario del centro o temas que no existen", async () => {
    const bad = [
      { muted: [], fromHour: 14, toHour: 14 },
      { muted: [], fromHour: 15, toHour: 9 },
      { muted: [], fromHour: 5, toHour: 12 },
      { muted: [], fromHour: 6, toHour: 22 },
      { muted: ["chismes"], fromHour: 6, toHour: 19 },
    ];
    for (const body of bad) expect((await setPrefs(family, body)).statusCode).toBe(400);
    expect(await prefs(family)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
    const anonymous = await ctx.app.inject({ method: "GET", url: "/notifications/preferences" });
    expect(anonymous.statusCode).toBe(401);
  });

  it("quien apagó los avisos del centro no los recibe", async () => {
    clock = TUESDAY;
    sent.length = 0;
    expect(await notify(teacher, { kind: "aviso", userIds: [family.id, quiet.id] })).toBe(204);
    expect(reached()).toEqual(["familia"]);
  });

  it("fuera de su horario se guarda y sale cuando empieza el suyo", async () => {
    clock = TUESDAY;
    sent.length = 0;
    expect(await notify(teacher, { kind: "aviso", userIds: [afternoon.id] })).toBe(204);
    expect(sent).toHaveLength(0);
    expect(await sendPendingNotices(ctx.db, notifier, new Date(TUESDAY.getTime() + 30 * 60_000))).toBe(0);
    expect(await sendPendingNotices(ctx.db, notifier, TUESDAY_NOON)).toBe(1);
    expect(reached()).toEqual(["tarde"]);
    // Ya salió: no se repite.
    expect(await sendPendingNotices(ctx.db, notifier, TUESDAY_NOON)).toBe(0);
  });

  it("si mientras esperaba apagó ese tema, ya no se le avisa", async () => {
    clock = WEDNESDAY;
    sent.length = 0;
    expect(await notify(teacher, { kind: "justificacion_revisada", userIds: [afternoon.id] })).toBe(204);
    expect(sent).toHaveLength(0);
    await setPrefs(afternoon, { muted: ["justificaciones"], fromHour: 12, toHour: 19 });
    expect(await sendPendingNotices(ctx.db, notifier, WEDNESDAY_NOON)).toBe(0);
    expect(sent).toHaveLength(0);
    await setPrefs(afternoon, { muted: [], fromHour: 12, toHour: 19 });
  });
});

describe("resumen de la semana", () => {
  it("solo sale el viernes en la tarde", async () => {
    sent.length = 0;
    expect(await sendWeeklyDigests(ctx.db, notifier, TUESDAY)).toBe(0);
    expect(await sendWeeklyDigests(ctx.db, notifier, THURSDAY_AFTERNOON)).toBe(0);
    expect(await sendWeeklyDigests(ctx.db, notifier, FRIDAY_NOON)).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("le llega a las familias con teléfono, en su horario y si no lo apagaron", async () => {
    sent.length = 0;
    expect(await sendWeeklyDigests(ctx.db, notifier, FRIDAY_AFTERNOON)).toBe(2);
    // No la maestra (no es familia), ni quien lo apagó, ni quien recibe solo en la mañana, ni quien no
    // tiene teléfono.
    expect(reached()).toEqual(["familia", "tarde"]);
    // El aviso no dice nada del alumno: se lee en la pantalla bloqueada.
    expect(sent[0]?.payload.title).toBe("Resumen de la semana");
    expect(JSON.stringify(sent[0]?.payload)).not.toMatch(/López|Pérez/);
    expect(noPhone.id).toBeTruthy();
  });

  it("una vez por semana", async () => {
    sent.length = 0;
    expect(await sendWeeklyDigests(ctx.db, notifier, FRIDAY_LATER)).toBe(0);
    expect(await sendWeeklyDigests(ctx.db, notifier, NEXT_FRIDAY)).toBe(2);
    expect(reached()).toEqual(["familia", "tarde"]);
  });
});
