import type { AuditEventDto, LoginResponseDto, MeResponseDto, TokenPairDto, UserDto } from "@escolar/shared";
import { and, eq, isNull } from "drizzle-orm";
import { decodeJwt } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { refreshTokens } from "../src/db/schema";
import { type IdentityTestContext, PASSWORD, SUPERADMIN, setupIdentity } from "./helpers";

let ctx: IdentityTestContext;
let schoolId: string;
let adminToken: string;
let rootUserId: string;

beforeAll(async () => {
  // Con la verificación en dos pasos opcional: el caso que la exige va aparte, abajo.
  ctx = await setupIdentity({ requireMfa: false });
  ({ schoolId, adminToken } = await ctx.createSchool("colegio-soporte"));
  rootUserId = (await ctx.login(SUPERADMIN.email, SUPERADMIN.password)).body.user.id;
});
afterAll(() => ctx.close());

/** Una sesión de plataforma nueva (access y refresh). */
const rootSession = async () => (await ctx.login(SUPERADMIN.email, SUPERADMIN.password)).body;

const start = (token: string, payload: Record<string, unknown>) =>
  ctx.app.inject({ method: "POST", url: "/support/sessions", headers: ctx.auth(token), payload });

async function enterSupport(reason = "Configurar grados y cargar alumnos") {
  const root = await rootSession();
  const res = await start(root.accessToken, { schoolId, reason, refreshToken: root.refreshToken });
  expect(res.statusCode).toBe(200);
  return { root, support: res.json() as LoginResponseDto };
}

const auditOf = async () =>
  (
    await ctx.app.inject({ url: "/audit?limite=200", headers: ctx.auth(adminToken) })
  ).json() as AuditEventDto[];

describe("modo soporte", () => {
  it("el equipo de la plataforma entra a un centro como la dirección, con el motivo en la bitácora", async () => {
    const { root, support } = await enterSupport();
    expect(support.user.role).toBe("admin");
    expect(support.user.schoolId).toBe(schoolId);

    const claims = decodeJwt(support.accessToken);
    expect(claims.role).toBe("admin");
    expect(claims.school_id).toBe(schoolId);
    expect(typeof claims.support_until).toBe("number");
    // El access token nunca dura más que el soporte (2 horas).
    expect(claims.exp ?? 0).toBeLessThanOrEqual(claims.support_until as number);

    // La sesión de plataforma que dejó queda cerrada.
    const old = await ctx.app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken: root.refreshToken },
    });
    expect(old.statusCode).toBe(401);

    const started = (await auditOf()).find((e) => e.action === "support.started");
    expect(started?.actorUserId).toBe(rootUserId);
    expect(started?.data).toMatchObject({
      reason: "Configurar grados y cargar alumnos",
      support: true,
      supportBy: "Root",
    });
  });

  it("/me dice que es modo soporte, con el centro y hasta cuándo", async () => {
    const { support } = await enterSupport();
    const res = await ctx.app.inject({ url: "/me", headers: ctx.auth(support.accessToken) });
    expect(res.statusCode).toBe(200);
    const me = res.json() as MeResponseDto;
    expect(me.user.role).toBe("admin");
    expect(me.school?.id).toBe(schoolId);
    expect(me.current).toMatchObject({ role: "admin", scopeType: "centro", scopeId: schoolId });
    expect(me.current.scopeName).toBe("Colegio colegio-soporte");
    expect(me.support?.until).toBeTruthy();
    expect(new Date(me.support?.until ?? 0).getTime()).toBeGreaterThan(Date.now() + 110 * 60_000);

    // Una sesión normal no está en modo soporte.
    const normal = (
      await ctx.app.inject({ url: "/me", headers: ctx.auth(adminToken) })
    ).json() as MeResponseDto;
    expect(normal.support).toBeNull();
  });

  it("trabaja como la dirección, queda marcado en la bitácora y no aparece en el personal", async () => {
    const { support } = await enterSupport();
    const created = await ctx.app.inject({
      method: "POST",
      url: "/users",
      headers: ctx.auth(support.accessToken),
      payload: {
        name: "Sara Secretaria",
        email: "sara@colegio-soporte.hn",
        password: PASSWORD,
        role: "secretaria",
      },
    });
    expect(created.statusCode).toBe(201);

    const staff = (
      await ctx.app.inject({ url: "/users", headers: ctx.auth(adminToken) })
    ).json() as UserDto[];
    expect(staff.map((u) => u.email)).toContain("sara@colegio-soporte.hn");
    expect(staff.map((u) => u.email)).not.toContain(SUPERADMIN.email);

    const event = (await auditOf()).find((e) => e.action === "user.created");
    expect(event?.actorUserId).toBe(rootUserId);
    expect(event?.data).toMatchObject({ support: true, supportBy: "Root" });

    // Lo que hace la dirección del centro no queda marcado como soporte.
    await ctx.app.inject({
      method: "POST",
      url: "/users",
      headers: ctx.auth(adminToken),
      payload: {
        name: "Dario Docente",
        email: "dario@colegio-soporte.hn",
        password: PASSWORD,
        role: "docente",
      },
    });
    const own = (await auditOf()).find((e) => e.action === "user.created" && e.actorUserId !== rootUserId);
    expect(own?.data?.support).toBeUndefined();
  });

  it("no puede usar los mensajes ni las rutas de la plataforma, ni volver a entrar en otro centro", async () => {
    const { support } = await enterSupport();
    const messages = await ctx.app.inject({
      url: "/messages/conversations",
      headers: ctx.auth(support.accessToken),
    });
    expect(messages.statusCode).toBe(403);
    expect(messages.json().error.message).toContain("modo soporte");

    expect(
      (await ctx.app.inject({ url: "/schools", headers: ctx.auth(support.accessToken) })).statusCode,
    ).toBe(403);
    const nested = await start(support.accessToken, { schoolId, reason: "Otra vez" });
    expect(nested.statusCode).toBe(403);
  });

  it("solo la plataforma entra, siempre con motivo, y solo a centros activos", async () => {
    const root = await rootSession();
    expect((await start(adminToken, { schoolId, reason: "Ayudar al centro" })).statusCode).toBe(403);
    expect((await start(root.accessToken, { schoolId, reason: "ok" })).statusCode).toBe(400);
    expect(
      (
        await start(root.accessToken, {
          schoolId: "00000000-0000-4000-8000-000000000000",
          reason: "Ayudar al centro",
        })
      ).statusCode,
    ).toBe(404);

    const other = await ctx.createSchool("colegio-inactivo-soporte");
    await ctx.app.inject({
      method: "POST",
      url: `/schools/${other.schoolId}/status`,
      headers: ctx.auth(root.accessToken),
      payload: { active: false },
    });
    expect(
      (await start(root.accessToken, { schoolId: other.schoolId, reason: "Ayudar al centro" })).statusCode,
    ).toBe(409);
  });

  it("al salir vuelve a la plataforma y queda anotado en la bitácora", async () => {
    const { support } = await enterSupport();
    const res = await ctx.app.inject({
      method: "POST",
      url: "/support/end",
      headers: ctx.auth(support.accessToken),
      payload: { refreshToken: support.refreshToken },
    });
    expect(res.statusCode).toBe(200);
    const back = res.json() as LoginResponseDto;
    expect(back.user.role).toBe("superadmin");
    expect(decodeJwt(back.accessToken).support_until).toBeUndefined();

    const ended = (await auditOf()).find((e) => e.action === "support.ended");
    expect(ended?.actorUserId).toBe(rootUserId);
    expect(ended?.data).toMatchObject({ how: "Salió del modo soporte", support: true, supportBy: "Root" });

    // El token del modo soporte ya no se renueva.
    const again = await ctx.app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken: support.refreshToken },
    });
    expect(again.statusCode).toBe(401);

    // Una sesión normal no puede «salir» del modo soporte.
    const normal = await ctx.app.inject({
      method: "POST",
      url: "/support/end",
      headers: ctx.auth(back.accessToken),
      payload: {},
    });
    expect(normal.statusCode).toBe(400);
  });

  it("mientras dura, la sesión se renueva en modo soporte; al vencer sigue como plataforma", async () => {
    const { support } = await enterSupport();
    const refresh = (refreshToken: string) =>
      ctx.app.inject({ method: "POST", url: "/auth/refresh", payload: { refreshToken } });

    const renewed = await refresh(support.refreshToken);
    expect(renewed.statusCode).toBe(200);
    const pair = renewed.json() as TokenPairDto;
    expect(decodeJwt(pair.accessToken)).toMatchObject({ role: "admin", school_id: schoolId });

    // Se vence el tiempo del soporte.
    await ctx.db
      .update(refreshTokens)
      .set({ supportUntil: new Date(Date.now() - 60_000) })
      .where(and(eq(refreshTokens.userId, rootUserId), isNull(refreshTokens.revokedAt)));
    const before = (await auditOf()).filter((e) => e.action === "support.ended").length;
    const expired = await refresh(pair.refreshToken);
    expect(expired.statusCode).toBe(200);
    const claims = decodeJwt((expired.json() as TokenPairDto).accessToken);
    expect(claims.role).toBe("superadmin");
    expect(claims.school_id).toBeNull();
    expect(claims.support_until).toBeUndefined();

    const ended = (await auditOf()).filter((e) => e.action === "support.ended");
    expect(ended.length).toBe(before + 1);
    expect(ended[0]?.data).toMatchObject({ how: "Terminó el tiempo del modo soporte" });
  });

  it("cerrar sesión en modo soporte también lo anota en la bitácora del centro", async () => {
    const { support } = await enterSupport();
    const before = (await auditOf()).filter((e) => e.action === "support.ended").length;
    const res = await ctx.app.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { refreshToken: support.refreshToken },
    });
    expect(res.statusCode).toBe(204);
    const ended = (await auditOf()).filter((e) => e.action === "support.ended");
    expect(ended.length).toBe(before + 1);
    expect(ended[0]?.data).toMatchObject({ how: "Cerró sesión" });
  });
});

describe("modo soporte con la verificación en dos pasos obligatoria", () => {
  let strict: IdentityTestContext;
  beforeAll(async () => {
    strict = await setupIdentity();
  });
  afterAll(() => strict.close());

  it("sin la verificación activada, la plataforma no puede entrar a un centro", async () => {
    const { schoolId: id } = await strict.createSchool("colegio-estricto");
    const token = await strict.tokenFor(SUPERADMIN.email, SUPERADMIN.password);
    const res = await strict.app.inject({
      method: "POST",
      url: "/support/sessions",
      headers: strict.auth(token),
      payload: { schoolId: id, reason: "Configurar el centro" },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toContain("verificación en dos pasos");
  });
});
