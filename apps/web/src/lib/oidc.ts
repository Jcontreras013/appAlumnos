import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { OidcProvider } from "@escolar/shared";
import { headers } from "next/headers";
import { cookieOptions } from "./session-cookies";

/**
 * Entrar con Google o Microsoft: lo que la web guarda entre la salida a la página del proveedor y el
 * regreso. Una cookie httpOnly de 10 minutos, solo para /oidc, con el `state` (contra CSRF), el `nonce`
 * (contra repetir un token) y el verificador PKCE (el código no sirve sin él).
 */
export const OIDC_COOKIE = "esc_oidc";
export const OIDC_COOKIE_PATH = "/oidc";

export interface OidcPending {
  /** Proveedor. */
  p: OidcProvider;
  /** state */
  s: string;
  /** nonce */
  n: string;
  /** Verificador PKCE. */
  v: string;
  /** Lugar (cuenta) de la pestaña. */
  a: number;
  /** Entrar, o conectar la cuenta desde «Mi cuenta». */
  i: "login" | "link";
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export function newPending(provider: OidcProvider, account: number, intent: OidcPending["i"]): OidcPending {
  return {
    p: provider,
    s: b64url(randomBytes(32)),
    n: b64url(randomBytes(32)),
    v: b64url(randomBytes(48)),
    a: account,
    i: intent,
  };
}

export const codeChallenge = (verifier: string) => b64url(createHash("sha256").update(verifier).digest());

export const pendingCookieOptions = () => ({ ...cookieOptions(10 * 60), path: OIDC_COOKIE_PATH });

export function parsePending(raw: string | undefined): OidcPending | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as OidcPending;
    return typeof v.s === "string" && typeof v.n === "string" && typeof v.v === "string" ? v : null;
  } catch {
    return null;
  }
}

export function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** La dirección pública de CONECTA (detrás del balanceador): a ella vuelve la persona. */
export async function publicOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto.split(",")[0]}://${host.split(",")[0]}`;
}

export const callbackUrl = (origin: string, provider: OidcProvider) => `${origin}/oidc/${provider}/callback`;
