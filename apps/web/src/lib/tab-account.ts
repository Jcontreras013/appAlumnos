"use client";

import { ACCOUNT_COOKIE, ACCOUNT_HEADER, ACCOUNT_STORAGE_KEY, parseAccount } from "./session-cookies";

/*
 * La cuenta de esta pestaña (ver ACCOUNT_COOKIE en session-cookies.ts). Vive en sessionStorage, que es
 * de cada pestaña: así la dirección puede quedar abierta en una pestaña y una familia en otra.
 */

/** La cuenta que esta pestaña ya eligió, o null si todavía no tiene. */
export function tabAccount(): number | null {
  try {
    const value = sessionStorage.getItem(ACCOUNT_STORAGE_KEY);
    return value === null ? null : parseAccount(value);
  } catch {
    return null;
  }
}

export function saveTabAccount(account: number) {
  try {
    sessionStorage.setItem(ACCOUNT_STORAGE_KEY, String(account));
  } catch {
    // Sin almacenamiento: la pestaña usa la cuenta de la cookie, como antes.
  }
}

/** Las páginas que se abren desde esta pestaña llegan con su cuenta. */
export function claimAccountCookie(account: number) {
  const secure = location.protocol === "https:" ? "; secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: cookie simple y no sensible (solo el número de cuenta).
  document.cookie = `${ACCOUNT_COOKIE}=${account}; path=/; max-age=${30 * 24 * 3600}; samesite=lax${secure}`;
}

/** Encabezado con la cuenta de esta pestaña, para las consultas que no pasan por `fetch` (subidas). */
export function accountHeaders(): Record<string, string> {
  const account = tabAccount();
  return account === null ? {} : { [ACCOUNT_HEADER]: String(account) };
}

const PATCHED = Symbol.for("conecta.cuenta");

/**
 * Toda consulta de la página al propio sitio (navegar, acciones, consultas automáticas de mensajes)
 * dice la cuenta de esta pestaña: una pestaña en segundo plano no recibe los datos de la cuenta de
 * otra aunque la cookie diga la otra.
 */
export function sendAccountWithFetch() {
  const w = window as typeof window & { [PATCHED]?: boolean };
  if (w[PATCHED]) return;
  w[PATCHED] = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const account = tabAccount();
    if (account === null) return original(input, init);
    const raw = input instanceof Request ? input.url : String(input);
    let sameSite = false;
    try {
      sameSite = new URL(raw, location.href).origin === location.origin;
    } catch {
      sameSite = false;
    }
    if (!sameSite) return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(ACCOUNT_HEADER, String(account));
    return original(input, { ...init, headers });
  };
}
