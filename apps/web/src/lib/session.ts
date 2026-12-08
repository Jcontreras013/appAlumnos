import "server-only";
import type { TokenPairDto } from "@escolar/shared";
import { cookies, headers } from "next/headers";
import {
  ACCESS_COOKIE,
  ACCOUNT_HEADER,
  ACTIVITY_COOKIE,
  ACTIVITY_MAX_AGE_SECONDS,
  accountCookie,
  cookieOptions,
  MAX_ACCOUNTS,
  MFA_COOKIE,
  OPEN_ACCOUNTS_HEADER,
  parseAccount,
  REFRESH_COOKIE,
} from "./session-cookies";

/** La cuenta de esta pestaña (0 a MAX_ACCOUNTS-1), como la resolvió el proxy. */
export async function currentAccount(): Promise<number> {
  return parseAccount((await headers()).get(ACCOUNT_HEADER));
}

/** `forAccount`: el lugar de la pestaña cuando no pasa por el proxy (el regreso de Google o Microsoft). */
export async function setSessionCookies(pair: TokenPairDto, forAccount?: number) {
  const [jar, account] = await Promise.all([cookies(), forAccount ?? currentAccount()]);
  jar.set(accountCookie(ACCESS_COOKIE, account), pair.accessToken, cookieOptions(pair.expiresIn));
  jar.set(accountCookie(REFRESH_COOKIE, account), pair.refreshToken, cookieOptions(pair.refreshExpiresIn));
  // Entrar cuenta como actividad: empieza de cero el conteo de inactividad.
  jar.set(
    accountCookie(ACTIVITY_COOKIE, account),
    String(Date.now()),
    cookieOptions(ACTIVITY_MAX_AGE_SECONDS),
  );
}

export async function clearSessionCookies() {
  const [jar, account] = await Promise.all([cookies(), currentAccount()]);
  jar.delete(accountCookie(ACCESS_COOKIE, account));
  jar.delete(accountCookie(REFRESH_COOKIE, account));
  jar.delete(accountCookie(ACTIVITY_COOKIE, account));
}

/** Segundo paso del inicio de sesión: el desafío vive en la cuenta de esta pestaña. */
export async function setMfaChallenge(challenge: string, forAccount?: number) {
  const [jar, account] = await Promise.all([cookies(), forAccount ?? currentAccount()]);
  jar.set(accountCookie(MFA_COOKIE, account), challenge, { ...cookieOptions(5 * 60), path: "/login" });
}

export async function clearMfaChallenge() {
  const [jar, account] = await Promise.all([cookies(), currentAccount()]);
  jar.delete({ name: accountCookie(MFA_COOKIE, account), path: "/login" });
}

/** Las cuentas con sesión guardada en este navegador (las anota el proxy). */
export async function openAccounts(): Promise<number[]> {
  return ((await headers()).get(OPEN_ACCOUNTS_HEADER) ?? "")
    .split(",")
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n < MAX_ACCOUNTS);
}

/** El `nonce` de esta respuesta (lo pone el proxy en producción), para un script propio en la página. */
export async function scriptNonce(): Promise<string | undefined> {
  const policy = (await headers()).get("content-security-policy") ?? "";
  return /'nonce-([^']+)'/.exec(policy)?.[1];
}
