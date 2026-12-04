import type { TokenPairDto } from "@escolar/shared";
import { decodeJwt } from "jose";
import { type NextRequest, NextResponse } from "next/server";
import { identityUrl } from "./lib/config";
import { contentSecurityPolicy } from "./lib/csp";
import {
  ACCESS_COOKIE,
  ACCOUNT_COOKIE,
  ACCOUNT_HEADER,
  ACTIVITY_COOKIE,
  ACTIVITY_HEADER,
  ACTIVITY_MAX_AGE_SECONDS,
  accountCookie,
  cookieOptions,
  idleMinutes,
  MAX_ACCOUNTS,
  OPEN_ACCOUNTS_HEADER,
  parseAccount,
  REFRESH_COOKIE,
  SESSION_COOKIES,
} from "./lib/session-cookies";

/** Si al access token le quedan menos de estos segundos, se renueva antes de llegar a la página. */
const REFRESH_MARGIN_SECONDS = 30;

function isFresh(token: string | undefined): boolean {
  if (!token) return false;
  try {
    // Solo se lee la expiración; la firma la verifica el servicio de identidad en cada llamada.
    const { exp } = decodeJwt(token);
    return typeof exp === "number" && exp - Date.now() / 1000 > REFRESH_MARGIN_SECONDS;
  } catch {
    return false;
  }
}

async function refresh(refreshToken: string): Promise<TokenPairDto | null> {
  try {
    const res = await fetch(`${identityUrl()}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    return res.ok ? ((await res.json()) as TokenPairDto) : null;
  } catch {
    return null;
  }
}

function toLogin(request: NextRequest, account: number, reason: "expirada" | "inactiva" | null) {
  const url = new URL("/login", request.url);
  if (reason) url.searchParams.set(reason, "1");
  const response = NextResponse.redirect(url);
  response.cookies.delete(accountCookie(ACCESS_COOKIE, account));
  response.cookies.delete(accountCookie(REFRESH_COOKIE, account));
  response.cookies.delete(accountCookie(ACTIVITY_COOKIE, account));
  return response;
}

/**
 * La cuenta de esta pestaña (ver ACCOUNT_COOKIE): la que dice la consulta o, al abrir una página, la
 * cookie. Sus cookies pasan a la página con los nombres de siempre; las de las otras cuentas no.
 */
function accountOf(request: NextRequest): number {
  // «Abrir otra cuenta» abre /login?cuenta=N en una pestaña nueva.
  const asked = request.nextUrl.pathname.startsWith("/login")
    ? request.nextUrl.searchParams.get("cuenta")
    : null;
  const account = parseAccount(
    request.headers.get(ACCOUNT_HEADER) ?? asked ?? request.cookies.get(ACCOUNT_COOKIE)?.value,
  );
  // Qué cuentas tienen sesión en este navegador (para abrir otra en un lugar libre).
  const open: number[] = [];
  for (let n = 0; n < MAX_ACCOUNTS; n++) {
    if (
      request.cookies.has(accountCookie(REFRESH_COOKIE, n)) ||
      request.cookies.has(accountCookie(ACCESS_COOKIE, n))
    ) {
      open.push(n);
    }
  }
  request.headers.set(OPEN_ACCOUNTS_HEADER, open.join(","));
  if (account !== 0) {
    for (const name of SESSION_COOKIES) {
      const value = request.cookies.get(accountCookie(name, account))?.value;
      if (value) request.cookies.set(name, value);
      else request.cookies.delete(name);
    }
  }
  return account;
}

/** Cierra la sesión en identity (el refresh token deja de servir) sin esperar más de 3 s. */
async function revoke(refreshToken: string | undefined) {
  if (!refreshToken) return;
  await fetch(`${identityUrl()}/auth/logout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(3_000),
  }).catch(() => {});
}

/**
 * Consultas que hace la página sola (mensajes nuevos, chat de la clase, prefetch de enlaces): no son
 * la persona usando el panel, así que no alargan la sesión; solo informan la última actividad real.
 */
function isBackground(request: NextRequest): boolean {
  if (request.headers.get("next-router-prefetch") || request.headers.get("purpose") === "prefetch")
    return true;
  if (request.headers.get("x-conecta-latido")) return true;
  return request.method === "GET" && (request.headers.get("accept") ?? "").includes("application/json");
}

/** Última actividad conocida: la de la cookie o la que informa el navegador (nunca en el futuro). */
function lastActivity(request: NextRequest, now: number) {
  const known = Number(request.cookies.get(ACTIVITY_COOKIE)?.value) || 0;
  const claimed = Number(request.headers.get(ACTIVITY_HEADER)) || 0;
  return { known, last: Math.max(known, claimed > 0 && claimed <= now ? claimed : 0) };
}

/**
 * Sigue hacia la página con la política de contenido de esta respuesta: un `nonce` nuevo por petición
 * que Next.js pone en sus propios scripts (lo lee del encabezado de la petición), así ningún script
 * inyectado en la página puede correr. Solo en producción: en desarrollo, React necesita `eval`.
 */
function pass(request: NextRequest, account: number): NextResponse {
  const headers = new Headers(request.headers);
  // La página y sus acciones saben así en qué cuenta escriben las cookies (lib/session.ts).
  headers.set(ACCOUNT_HEADER, String(account));
  const policy =
    process.env.NODE_ENV === "production" ? contentSecurityPolicy(btoa(crypto.randomUUID())) : null;
  if (policy) headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  if (policy) response.headers.set("content-security-policy", policy);
  return response;
}

/**
 * Renovación transparente de la sesión. El access token dura 15 minutos; cuando está por vencer,
 * se cambia el refresh token por uno nuevo (rotación) antes de renderizar, y los tokens nuevos se
 * pasan tanto al navegador (Set-Cookie) como a la petición en curso.
 */
export async function proxy(request: NextRequest) {
  const account = accountOf(request);
  const { pathname } = request.nextUrl;
  // Subidas y regreso del pago: solo necesitan la sesión de la cuenta de esta pestaña.
  if (!pathname.startsWith("/panel") && !pathname.startsWith("/login")) return pass(request, account);

  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  if (pathname.startsWith("/login")) {
    // Pestaña nueva: este lugar empieza en blanco. Si guardaba la sesión de una pestaña que ya se cerró,
    // esa sesión se cierra (nadie la está usando).
    if (request.method === "GET" && request.nextUrl.searchParams.get("nueva") === "1") {
      await revoke(refreshToken);
      const url = request.nextUrl.clone();
      url.searchParams.delete("nueva");
      const response = NextResponse.redirect(url);
      response.cookies.delete(accountCookie(ACCESS_COOKIE, account));
      response.cookies.delete(accountCookie(REFRESH_COOKIE, account));
      response.cookies.delete(accountCookie(ACTIVITY_COOKIE, account));
      return response;
    }
    const now = Date.now();
    const { known } = lastActivity(request, now);
    const idle = known > 0 && now - known > idleMinutes() * 60_000;
    return isFresh(access) && !idle
      ? NextResponse.redirect(new URL("/panel", request.url))
      : pass(request, account);
  }

  // Sin usar el panel más del límite: la sesión se cierra, aunque la app haya estado cerrada.
  const now = Date.now();
  const { known, last } = lastActivity(request, now);
  if ((access || refreshToken) && known > 0 && now - last > idleMinutes() * 60_000) {
    await revoke(refreshToken);
    return toLogin(request, account, "inactiva");
  }
  // Lo que la persona hace (abrir una página, guardar) es actividad; las consultas automáticas, no.
  const activity = isBackground(request) ? last : now;
  const touch = (response: NextResponse) => {
    if (activity !== known) {
      response.cookies.set(
        accountCookie(ACTIVITY_COOKIE, account),
        String(activity),
        cookieOptions(ACTIVITY_MAX_AGE_SECONDS),
      );
    }
    return response;
  };

  if (isFresh(access)) return touch(pass(request, account));
  if (!refreshToken) return toLogin(request, account, access ? "expirada" : null);

  const pair = await refresh(refreshToken);
  if (!pair) return toLogin(request, account, "expirada");

  request.cookies.set(ACCESS_COOKIE, pair.accessToken);
  request.cookies.set(REFRESH_COOKIE, pair.refreshToken);
  const response = pass(request, account);
  response.cookies.set(
    accountCookie(ACCESS_COOKIE, account),
    pair.accessToken,
    cookieOptions(pair.expiresIn),
  );
  response.cookies.set(
    accountCookie(REFRESH_COOKIE, account),
    pair.refreshToken,
    cookieOptions(pair.refreshExpiresIn),
  );
  return touch(response);
}

export const config = {
  matcher: ["/panel/:path*", "/login/:path*", "/api/:path*", "/pagos/:path*"],
};
