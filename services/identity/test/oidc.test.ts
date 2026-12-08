import type { LinkedAccountDto, LoginResponseDto, OidcProvider } from "@escolar/shared";
import { eq } from "drizzle-orm";
import type { JWTPayload } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditEvents, userIdentities, users } from "../src/db/schema";
import { MICROSOFT_CONSUMERS_TENANT, type OidcClient } from "../src/lib/oidc";
import { type IdentityTestContext, setupIdentity } from "./helpers";

/**
 * Google y Microsoft de mentira: cada código de un solo uso devuelve los datos del ID token que la
 * prueba dejó preparados (la firma la revisa jose en el cliente real; aquí se prueba qué se hace con ellos).
 */
function fakeProviders() {
  const codes = new Map<string, { provider: OidcProvider; claims: JWTPayload }>();
  let n = 0;
  const client: OidcClient = {
    providers: () => [
      { id: "google", authorizeUrl: "https://accounts.google.test/auth", clientId: "g-client" },
      { id: "microsoft", authorizeUrl: "https://login.microsoft.test/auth", clientId: "m-client" },
    ],
    async exchange(provider, input) {
      const found = codes.get(input.code);
      codes.delete(input.code);
      if (!found || found.provider !== provider) throw new Error("código inválido");
      return found.claims;
    },
  };
  /** Prepara un regreso de Google o Microsoft con estos datos y devuelve lo que la web le manda a identity. */
  function callback(provider: OidcProvider, claims: JWTPayload, nonce = "nonce-de-la-prueba-123") {
    const code = `codigo-${++n}`;
    codes.set(code, { provider, claims: { nonce: "nonce-de-la-prueba-123", ...claims } });
    return {
      code,
      codeVerifier: "v".repeat(43),
      nonce,
      redirectUri: `https://conecta.test/oidc/${provider}/callback`,
    };
  }
  return { client, callback };
}

const microsoftClaims = (tid: string, oid: string, extra: JWTPayload = {}): JWTPayload => ({
  tid,
  oid,
  iss: `https://login.microsoftonline.com/${tid}/v2.0`,
  ...extra,
});

describe("entrar con Google o Microsoft", () => {
  let ctx: IdentityTestContext;
  const fake = fakeProviders();
  let adminToken: string;

  beforeAll(async () => {
    ctx = await setupIdentity({}, { oidc: fake.client });
    ({ adminToken } = await ctx.createSchool("roatan"));
  });
  afterAll(() => ctx.close());

  const loginWith = (provider: OidcProvider, body: Record<string, string>) =>
    ctx.app.inject({ method: "POST", url: `/auth/oidc/${provider}/login`, payload: body });

  it("dice qué proveedores están activos (y ninguno sin configurar)", async () => {
    const res = await ctx.app.inject({ method: "GET", url: "/auth/oidc/providers" });
    expect(res.statusCode).toBe(200);
    expect(res.json().providers.map((p: { id: string }) => p.id)).toEqual(["google", "microsoft"]);

    const bare = await setupIdentity();
    try {
      const none = await bare.app.inject({ method: "GET", url: "/auth/oidc/providers" });
      expect(none.json()).toEqual({ providers: [] });
      const login = await bare.app.inject({
        method: "POST",
        url: "/auth/oidc/google/login",
        payload: fake.callback("google", { sub: "x" }),
      });
      expect(login.statusCode).toBe(404);
    } finally {
      await bare.close();
    }
  });

  it("Google responde por el correo del dominio (hd): entra y queda conectada", async () => {
    const res = await loginWith(
      "google",
      fake.callback("google", {
        sub: "google-admin",
        email: "Admin@roatan.hn",
        email_verified: true,
        hd: "roatan.hn",
      }),
    );
    expect(res.statusCode).toBe(200);
    const body = res.json() as LoginResponseDto;
    expect(body.accessToken).toBeTruthy();
    expect(body.user.email).toBe("admin@roatan.hn");

    const links = await ctx.db.select().from(userIdentities);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ provider: "google", subject: "google-admin" });
    const events = await ctx.db.select().from(auditEvents).where(eq(auditEvents.action, "auth.oidc_linked"));
    expect(events.at(-1)?.data).toEqual({ provider: "google", automatic: true });
    const logins = await ctx.db.select().from(auditEvents).where(eq(auditEvents.action, "auth.login"));
    expect(logins.at(-1)?.data).toEqual({ via: "google" });

    // Ya conectada: entra aunque Google ahora diga otro correo.
    const again = await loginWith(
      "google",
      fake.callback("google", { sub: "google-admin", email: "otro@gmail.com", email_verified: true }),
    );
    expect(again.statusCode).toBe(200);
  });

  it("no conecta sola si Google no responde por el correo, ni con el nonce cambiado", async () => {
    // Correo verificado pero de otro dominio (cuenta de Google con correo ajeno): no basta.
    const foreign = await loginWith(
      "google",
      fake.callback("google", { sub: "google-ajeno", email: "admin@roatan.hn", email_verified: true }),
    );
    expect(foreign.statusCode).toBe(401);
    expect(foreign.json().error.message).toContain("no está conectada");

    const unverified = await loginWith(
      "google",
      fake.callback("google", {
        sub: "google-x",
        email: "admin@roatan.hn",
        email_verified: false,
        hd: "roatan.hn",
      }),
    );
    expect(unverified.statusCode).toBe(401);

    const replay = await loginWith(
      "google",
      fake.callback("google", { sub: "google-admin" }, "otro-nonce-distinto-999"),
    );
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.message).toContain("No se pudo comprobar");

    const bad = await loginWith("google", {
      code: "x",
      codeVerifier: "corto",
      nonce: "n",
      redirectUri: "nada",
    });
    expect(bad.statusCode).toBe(400);
  });

  it("Microsoft del trabajo sin dominio verificado: hay que conectarla desde «Mi cuenta»", async () => {
    const tenant = "11111111-2222-3333-4444-555555555555";
    const first = await loginWith(
      "microsoft",
      fake.callback("microsoft", microsoftClaims(tenant, "oid-admin", { email: "admin@roatan.hn" })),
    );
    expect(first.statusCode).toBe(401);

    // Emisor de otro inquilino: no se acepta.
    const forged = await loginWith(
      "microsoft",
      fake.callback("microsoft", {
        ...microsoftClaims(tenant, "oid-admin"),
        iss: "https://login.microsoftonline.com/otro/v2.0",
      }),
    );
    expect(forged.statusCode).toBe(401);

    const link = await ctx.app.inject({
      method: "POST",
      url: "/auth/oidc/microsoft/link",
      headers: ctx.auth(adminToken),
      payload: fake.callback("microsoft", microsoftClaims(tenant, "oid-admin", { email: "admin@roatan.hn" })),
    });
    expect(link.statusCode).toBe(200);
    expect((link.json() as LinkedAccountDto[]).map((l) => l.provider)).toEqual(["google", "microsoft"]);

    const after = await loginWith(
      "microsoft",
      fake.callback("microsoft", microsoftClaims(tenant, "oid-admin")),
    );
    expect(after.statusCode).toBe(200);
    const [row] = await ctx.db
      .select()
      .from(userIdentities)
      .where(eq(userIdentities.subject, `${tenant}:oid-admin`));
    expect(row?.lastUsedAt).not.toBeNull();
  });

  it("una cuenta personal de Microsoft sí responde por su correo", async () => {
    const res = await ctx.app.inject({
      method: "POST",
      url: "/users",
      headers: ctx.auth(adminToken),
      payload: { name: "Lucía Paz", email: "lucia@outlook.com", role: "docente" },
    });
    expect(res.statusCode).toBe(201);
    const login = await loginWith(
      "microsoft",
      fake.callback(
        "microsoft",
        microsoftClaims(MICROSOFT_CONSUMERS_TENANT, "oid-lucia", { email: "lucia@outlook.com" }),
      ),
    );
    expect(login.statusCode).toBe(200);
    expect((login.json() as LoginResponseDto).user.email).toBe("lucia@outlook.com");
  });

  it("no deja conectar una cuenta ajena ni dos del mismo proveedor, y se puede quitar", async () => {
    const lucia = (
      await loginWith(
        "microsoft",
        fake.callback("microsoft", microsoftClaims(MICROSOFT_CONSUMERS_TENANT, "oid-lucia")),
      )
    ).json() as LoginResponseDto;

    // La cuenta de Google del director no se puede conectar a Lucía.
    const stolen = await ctx.app.inject({
      method: "POST",
      url: "/auth/oidc/google/link",
      headers: ctx.auth(lucia.accessToken),
      payload: fake.callback("google", { sub: "google-admin" }),
    });
    expect(stolen.statusCode).toBe(409);

    // El director ya tiene una de Google: otra no, hasta quitar la primera.
    const second = await ctx.app.inject({
      method: "POST",
      url: "/auth/oidc/google/link",
      headers: ctx.auth(adminToken),
      payload: fake.callback("google", { sub: "google-admin-2" }),
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.message).toContain("Quítala primero");

    // Volver a conectar la misma no falla.
    const same = await ctx.app.inject({
      method: "POST",
      url: "/auth/oidc/google/link",
      headers: ctx.auth(adminToken),
      payload: fake.callback("google", { sub: "google-admin" }),
    });
    expect(same.statusCode).toBe(200);

    const removed = await ctx.app.inject({
      method: "DELETE",
      url: "/auth/linked-accounts/google",
      headers: ctx.auth(adminToken),
    });
    expect(removed.statusCode).toBe(200);
    expect((removed.json() as LinkedAccountDto[]).map((l) => l.provider)).toEqual(["microsoft"]);
    const events = await ctx.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "auth.oidc_unlinked"));
    expect(events).toHaveLength(1);

    // Quitada: con un correo que no es de Google ya no entra.
    const gone = await loginWith("google", fake.callback("google", { sub: "google-admin" }));
    expect(gone.statusCode).toBe(401);

    const list = await ctx.app.inject({
      method: "GET",
      url: "/auth/linked-accounts",
      headers: ctx.auth(adminToken),
    });
    expect((list.json() as LinkedAccountDto[])[0]).toMatchObject({
      provider: "microsoft",
      email: "admin@roatan.hn",
    });
  });

  it("pide el código si tiene la verificación en dos pasos; bloqueada o desactivada no entra", async () => {
    const tenant = "11111111-2222-3333-4444-555555555555";
    const claims = microsoftClaims(tenant, "oid-admin");
    const [admin] = await ctx.db.select().from(users).where(eq(users.email, "admin@roatan.hn"));
    if (!admin) throw new Error("sin director");

    await ctx.db
      .update(users)
      .set({ totpSecret: "JBSWY3DPEHPK3PXP", totpEnabledAt: new Date() })
      .where(eq(users.id, admin.id));
    const mfa = await loginWith("microsoft", fake.callback("microsoft", claims));
    expect(mfa.statusCode).toBe(200);
    expect(mfa.json()).toMatchObject({ mfaRequired: true });
    await ctx.db.update(users).set({ totpSecret: null, totpEnabledAt: null }).where(eq(users.id, admin.id));

    await ctx.db
      .update(users)
      .set({ lockedUntil: new Date(Date.now() + 60_000) })
      .where(eq(users.id, admin.id));
    const locked = await loginWith("microsoft", fake.callback("microsoft", claims));
    expect(locked.statusCode).toBe(401);
    expect(locked.json().error.message).toContain("bloqueada");

    await ctx.db.update(users).set({ lockedUntil: null, active: false }).where(eq(users.id, admin.id));
    const inactive = await loginWith("microsoft", fake.callback("microsoft", claims));
    expect(inactive.statusCode).toBe(401);
    await ctx.db.update(users).set({ active: true }).where(eq(users.id, admin.id));
  });
});
