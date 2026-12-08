import type { OidcCallbackInput, OidcProvider, OidcProviderDto } from "@escolar/shared";
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from "jose";

/**
 * Entrar con Google o Microsoft (OpenID Connect, flujo de código con PKCE). La web manda a la persona a
 * la página del proveedor y, al volver, identity cambia el código por el ID token directamente con el
 * proveedor (por TLS), revisa su firma, el emisor, la audiencia, la vigencia y el nonce, y con eso sabe
 * qué cuenta de Google o Microsoft es. Los secretos de la aplicación solo los conoce identity.
 */

export interface OidcProviderConfig {
  id: OidcProvider;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUrl: string;
}

/** Cuentas personales de Microsoft (outlook.com, hotmail.com): Microsoft verifica su correo. */
export const MICROSOFT_CONSUMERS_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

/** Los proveedores configurados con GOOGLE_CLIENT_ID/SECRET y MICROSOFT_CLIENT_ID/SECRET. */
export function oidcProvidersFromEnv(env: NodeJS.ProcessEnv = process.env): OidcProviderConfig[] {
  const out: OidcProviderConfig[] = [];
  const google = { id: env.GOOGLE_CLIENT_ID?.trim(), secret: env.GOOGLE_CLIENT_SECRET?.trim() };
  if (google.id && google.secret) {
    out.push({
      id: "google",
      clientId: google.id,
      clientSecret: google.secret,
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      jwksUrl: "https://www.googleapis.com/oauth2/v3/certs",
    });
  }
  const microsoft = { id: env.MICROSOFT_CLIENT_ID?.trim(), secret: env.MICROSOFT_CLIENT_SECRET?.trim() };
  if (microsoft.id && microsoft.secret) {
    // «common»: cuentas del trabajo o escuela (Microsoft 365) y cuentas personales.
    const tenant = env.MICROSOFT_TENANT?.trim() || "common";
    out.push({
      id: "microsoft",
      clientId: microsoft.id,
      clientSecret: microsoft.secret,
      authorizeUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
      jwksUrl: `https://login.microsoftonline.com/${tenant}/discovery/v2.0/keys`,
    });
  }
  return out;
}

/** Lo que identity necesita de Google o Microsoft (las pruebas usan uno falso). */
export interface OidcClient {
  providers(): OidcProviderDto[];
  /** Cambia el código por el ID token y devuelve sus datos, ya con la firma, el emisor y la audiencia revisados. */
  exchange(provider: OidcProvider, input: Omit<OidcCallbackInput, "nonce">): Promise<JWTPayload>;
}

export class OidcError extends Error {}

export function createOidcClient(configs: OidcProviderConfig[]): OidcClient | null {
  if (configs.length === 0) return null;
  const jwks = new Map(configs.map((c) => [c.id, createRemoteJWKSet(new URL(c.jwksUrl))]));
  return {
    providers: () => configs.map((c) => ({ id: c.id, authorizeUrl: c.authorizeUrl, clientId: c.clientId })),
    async exchange(provider, input) {
      const config = configs.find((c) => c.id === provider);
      const keys = jwks.get(provider);
      if (!config || !keys) throw new OidcError(`${provider} no está configurado`);
      const res = await fetch(config.tokenUrl, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          redirect_uri: input.redirectUri,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code_verifier: input.codeVerifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
      if (!res.ok || typeof body.id_token !== "string") {
        throw new OidcError(
          `${provider} no devolvió el ID token (${res.status} ${String(body.error ?? "")})`,
        );
      }
      const { payload } = await jwtVerify(body.id_token, keys, {
        audience: config.clientId,
        // Google tiene un emisor fijo; el de Microsoft lleva el inquilino y se revisa en identityFromClaims.
        ...(provider === "google" ? { issuer: ["https://accounts.google.com", "accounts.google.com"] } : {}),
      });
      return payload;
    },
  };
}

export interface ExternalIdentity {
  /** Identificador estable de la cuenta en el proveedor. */
  subject: string;
  email: string | null;
  /**
   * El proveedor responde por ese correo: solo entonces se puede conectar sola con la cuenta de
   * CONECTA que tiene el mismo correo. En otro caso hay que conectarla desde «Mi cuenta».
   */
  emailAuthoritative: boolean;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Qué cuenta es, a partir del ID token ya verificado. */
export function identityFromClaims(
  provider: OidcProvider,
  claims: JWTPayload,
  nonce: string,
): ExternalIdentity {
  if (claims.nonce !== nonce) throw new OidcError("El nonce no coincide");
  const email = text(claims.email)?.toLowerCase() ?? null;
  if (provider === "google") {
    const subject = text(claims.sub);
    if (!subject) throw new OidcError("Google no dio el identificador de la cuenta");
    // Google responde por el correo si es de Gmail o de un dominio de Google Workspace (hd).
    const hd = text(claims.hd)?.toLowerCase();
    const authoritative =
      claims.email_verified === true &&
      email !== null &&
      (email.endsWith("@gmail.com") || (hd !== undefined && email.endsWith(`@${hd}`)));
    return { subject, email, emailAuthoritative: authoritative };
  }
  const tid = text(claims.tid);
  const oid = text(claims.oid);
  if (!tid || !oid) throw new OidcError("Microsoft no dio el inquilino o el identificador de la cuenta");
  if (claims.iss !== `https://login.microsoftonline.com/${tid}/v2.0`) {
    throw new OidcError("El emisor del token de Microsoft no corresponde");
  }
  // Microsoft responde por el correo en las cuentas personales y cuando el dominio está verificado
  // por el inquilino (xms_edov); en otro caso, cualquiera con su propio inquilino podría ponerse
  // el correo de otra persona.
  const authoritative =
    email !== null &&
    (tid === MICROSOFT_CONSUMERS_TENANT || claims.xms_edov === true || claims.xms_edov === "1");
  return { subject: `${tid}:${oid}`, email, emailAuthoritative: authoritative };
}
