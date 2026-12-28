import type {
  MyPlatformNoticeDto,
  PlatformNoticeDto,
  PlatformSchoolUsageDto,
  PlatformUsageSummaryDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type IdentityTestContext, PASSWORD, SUPERADMIN, setupIdentity } from "./helpers";

/** Uso de cada colegio (por sus sesiones) y avisos de la plataforma: lo del equipo de Jc-System. */

// Martes 15 de diciembre de 2026, 10:00 en Honduras.
const NOW = new Date("2026-12-15T16:00:00Z");

let ctx: IdentityTestContext;
let root: string;
let schoolA: { schoolId: string; adminToken: string };
let schoolB: { schoolId: string; adminToken: string };
let teacherA: string;
let familyA: string;

beforeAll(async () => {
  ctx = await setupIdentity({}, { now: () => NOW });
  root = await ctx.tokenFor(SUPERADMIN.email, SUPERADMIN.password);
  schoolA = await ctx.createSchool("uso-a");
  schoolB = await ctx.createSchool("uso-b");
  for (const [email, role] of [
    ["maestra@uso-a.hn", "docente"],
    ["maestro2@uso-a.hn", "docente"],
    ["mama@uso-a.hn", "padre"],
  ] as const) {
    const res = await ctx.app.inject({
      method: "POST",
      url: "/users",
      headers: ctx.auth(schoolA.adminToken),
      payload: { name: `Persona ${email}`, email, password: PASSWORD, role },
    });
    expect(res.statusCode).toBe(201);
  }
  teacherA = await ctx.tokenFor("maestra@uso-a.hn");
  familyA = await ctx.tokenFor("mama@uso-a.hn");
});
afterAll(() => ctx.close());

const get = <T>(url: string, token = root) =>
  ctx.app
    .inject({ url, headers: ctx.auth(token) })
    .then((r) => ({ status: r.statusCode, body: r.json() as T }));
const post = (url: string, payload: object = {}, token = root) =>
  ctx.app.inject({ method: "POST", url, headers: ctx.auth(token), payload });

describe("uso de cada colegio", () => {
  it("cuenta quién entró en la semana y cuándo fue la última vez", async () => {
    const { status, body } = await get<PlatformUsageSummaryDto[]>("/platform/usage");
    expect(status).toBe(200);
    const a = body.find((s) => s.schoolId === schoolA.schoolId);
    expect(a).toMatchObject({ active7d: 3, teachers: 2, teachersActive7d: 1 });
    expect(a?.lastActiveAt).not.toBeNull();
    // En el otro colegio solo entró su dirección.
    expect(body.find((s) => s.schoolId === schoolB.schoolId)).toMatchObject({ active7d: 1, teachers: 0 });
  });

  it("la ficha trae las cuentas por cargo y quién dirige", async () => {
    const { status, body } = await get<PlatformSchoolUsageDto>(`/platform/schools/${schoolA.schoolId}/usage`);
    expect(status).toBe(200);
    expect(body.roles.find((r) => r.role === "docente")).toMatchObject({ accounts: 2, active7d: 1 });
    expect(body.roles.find((r) => r.role === "padre")).toMatchObject({ accounts: 1, active7d: 1 });
    expect(body.directors).toEqual([
      expect.objectContaining({ name: "Admin", login: "admin@uso-a.hn", lastActiveAt: expect.any(String) }),
    ]);
  });

  it("solo el superadmin lo ve", async () => {
    expect((await get("/platform/usage", schoolA.adminToken)).status).toBe(403);
    expect((await get(`/platform/schools/${schoolA.schoolId}/usage`, teacherA)).status).toBe(403);
    expect((await get("/platform/schools/00000000-0000-4000-8000-000000000000/usage")).status).toBe(404);
  });
});

describe("avisos de la plataforma", () => {
  const mine = async (token: string) =>
    (await get<MyPlatformNoticeDto[]>("/me/platform-notices", token)).body;

  it("un aviso para la dirección de todos los colegios solo le sale a la dirección", async () => {
    const res = await post("/platform/notices", {
      title: "Mantenimiento el sábado",
      body: "CONECTA no estará disponible el sábado de 6 a 8 de la mañana.",
      kind: "mantenimiento",
      audience: "direccion",
      endsOn: "2026-12-19",
    });
    expect(res.statusCode).toBe(201);
    const notice = res.json<PlatformNoticeDto>();
    expect(notice).toMatchObject({ status: "activo", startsOn: "2026-12-15", schoolId: null, reads: 0 });

    expect((await mine(schoolA.adminToken)).map((n) => n.title)).toContain("Mantenimiento el sábado");
    expect((await mine(schoolB.adminToken)).map((n) => n.title)).toContain("Mantenimiento el sábado");
    expect(await mine(teacherA)).toEqual([]);
    expect(await mine(root)).toEqual([]);
  });

  it("«Entendido» lo quita para esa persona y suma en el aviso", async () => {
    const [notice] = await mine(schoolA.adminToken);
    expect(notice).toBeDefined();
    const read = await post(`/me/platform-notices/${notice?.id}/read`, {}, schoolA.adminToken);
    expect(read.statusCode).toBe(204);
    // Dos veces no falla ni cuenta doble.
    expect((await post(`/me/platform-notices/${notice?.id}/read`, {}, schoolA.adminToken)).statusCode).toBe(
      204,
    );
    expect(await mine(schoolA.adminToken)).toEqual([]);
    expect(await mine(schoolB.adminToken)).toHaveLength(1);
    const list = (await get<PlatformNoticeDto[]>("/platform/notices")).body;
    expect(list.find((n) => n.id === notice?.id)?.reads).toBe(1);
  });

  it("un aviso para un colegio no les sale a los otros; «todos» incluye familias", async () => {
    const res = await post("/platform/notices", {
      title: "Bienvenidos a CONECTA",
      body: "Ya pueden entrar con su usuario.",
      kind: "novedad",
      audience: "todos",
      schoolId: schoolA.schoolId,
      endsOn: "2026-12-31",
    });
    expect(res.statusCode).toBe(201);
    expect(res.json<PlatformNoticeDto>().schoolName).toBe("Colegio uso-a");
    expect((await mine(familyA)).map((n) => n.title)).toEqual(["Bienvenidos a CONECTA"]);
    expect((await mine(teacherA)).map((n) => n.title)).toEqual(["Bienvenidos a CONECTA"]);
    expect((await mine(schoolB.adminToken)).map((n) => n.title)).not.toContain("Bienvenidos a CONECTA");
  });

  it("uno programado no sale hasta su día; terminarlo lo quita de hoy", async () => {
    const scheduled = (
      await post("/platform/notices", {
        title: "Novedades de enero",
        body: "Llegan las boletas nuevas.",
        kind: "novedad",
        audience: "personal",
        startsOn: "2027-01-04",
        endsOn: "2027-01-10",
      })
    ).json<PlatformNoticeDto>();
    expect(scheduled.status).toBe("programado");
    expect((await mine(teacherA)).map((n) => n.title)).not.toContain("Novedades de enero");

    const active = (
      await post("/platform/notices", {
        title: "Encuesta",
        body: "Cuéntennos cómo les va.",
        kind: "importante",
        audience: "personal",
        endsOn: "2026-12-20",
      })
    ).json<PlatformNoticeDto>();
    expect((await mine(teacherA)).map((n) => n.title)).toContain("Encuesta");
    const ended = await post(`/platform/notices/${active.id}/end`);
    expect(ended.statusCode).toBe(200);
    expect(ended.json<PlatformNoticeDto>().status).toBe("terminado");
    expect((await mine(teacherA)).map((n) => n.title)).not.toContain("Encuesta");
    expect((await post(`/platform/notices/${active.id}/end`)).statusCode).toBe(400);

    const removed = await ctx.app.inject({
      method: "DELETE",
      url: `/platform/notices/${scheduled.id}`,
      headers: ctx.auth(root),
    });
    expect(removed.statusCode).toBe(204);
  });

  it("valida las fechas y solo el superadmin publica", async () => {
    const base = { title: "Aviso", body: "Mensaje del aviso", kind: "novedad", audience: "todos" };
    expect((await post("/platform/notices", { ...base, endsOn: "2026-12-01" })).statusCode).toBe(400);
    expect(
      (await post("/platform/notices", { ...base, startsOn: "2026-12-20", endsOn: "2026-12-18" })).statusCode,
    ).toBe(400);
    expect(
      (await post("/platform/notices", { ...base, endsOn: "2026-12-20" }, schoolA.adminToken)).statusCode,
    ).toBe(403);
    expect((await get("/platform/notices", schoolA.adminToken)).status).toBe(403);
  });
});
