/**
 * La sesión vive en dos cookies httpOnly: el navegador nunca puede leer los tokens con
 * JavaScript (protege contra XSS). Next.js actúa como BFF y es el único que habla con los servicios.
 * Este archivo no usa APIs de servidor para poder importarse también desde `proxy.ts`.
 */
export const ACCESS_COOKIE = "esc_access";
export const REFRESH_COOKIE = "esc_refresh";
/** Desafío del segundo paso del inicio de sesión (verificación en dos pasos): dura 5 minutos. */
export const MFA_COOKIE = "esc_mfa";
/** La dirección ocultó la lista «Para empezar» del inicio (en este navegador). */
export const SETUP_COOKIE = "conecta-arranque";

/*
 * Cierre por inactividad. La última actividad de la persona (milisegundos) vive en una cookie httpOnly
 * que revisa el proxy en cada página del panel: si pasó más del límite, la sesión se cierra aunque la
 * app o la pestaña hayan estado cerradas (un temporizador en la página solo no basta: al volver a
 * abrirla empezaría de cero). Las peticiones del navegador informan en ACTIVITY_HEADER la última vez
 * que la persona tocó la pantalla, así las consultas automáticas no cuentan como actividad y un maestro
 * que trabajó sin señal en el cuaderno no pierde la sesión al reconectarse.
 */
export const ACTIVITY_COOKIE = "esc_activity";
export const ACTIVITY_HEADER = "x-conecta-actividad";
/** La guarda el navegador (compartida entre pestañas). */
export const ACTIVITY_STORAGE_KEY = "conecta-ultima-actividad";
/** La cookie dura más que la sesión: lo que manda es la hora guardada adentro. */
export const ACTIVITY_MAX_AGE_SECONDS = 30 * 24 * 3600;

/** Minutos sin usar el panel antes de cerrar la sesión (SESSION_IDLE_MINUTES, 30 por defecto). */
export function idleMinutes(): number {
  const value = Number(process.env.SESSION_IDLE_MINUTES ?? 30);
  return Number.isFinite(value) && value >= 2 ? value : 30;
}

export function cookieOptions(maxAgeSeconds: number) {
  const secure = process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === "true"
    : process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // En producción siempre HTTPS. COOKIE_SECURE=false solo para probar `next start` en local.
    secure,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/*
 * Varias cuentas en el mismo navegador, una por pestaña (para presentar CONECTA con la dirección en
 * una pestaña y una familia en otra, o para quien atiende dos cuentas). Cada cuenta abierta ocupa un
 * «lugar» (0 a MAX_ACCOUNTS-1) con sus propias cookies: el lugar 0 usa los nombres de siempre y los
 * demás llevan el número al final (esc_access_1…). Cada pestaña recuerda su lugar en sessionStorage y
 * lo dice en cada consulta (ACCOUNT_HEADER); al abrir una página, lo dice la cookie ACCOUNT_COOKIE, que
 * la pestaña escribe cuando la persona la usa. El proxy elige así las cookies del lugar y las pasa a
 * la página con los nombres de siempre: el resto del código no sabe de lugares.
 */
export const ACCOUNT_COOKIE = "esc_cuenta";
export const ACCOUNT_HEADER = "x-conecta-cuenta";
/** Lo pone el proxy: los lugares que tienen una sesión abierta en este navegador («0,2»). */
export const OPEN_ACCOUNTS_HEADER = "x-conecta-cuentas-abiertas";
export const ACCOUNT_STORAGE_KEY = "conecta-cuenta";
export const MAX_ACCOUNTS = 5;

/** Lugar válido (0 a MAX_ACCOUNTS-1); cualquier otra cosa es el lugar 0. */
export function parseAccount(value: string | null | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < MAX_ACCOUNTS ? n : 0;
}

/** Nombre de una cookie de sesión en un lugar: el 0 conserva el nombre de siempre. */
export function accountCookie(name: string, account: number): string {
  return account === 0 ? name : `${name}_${account}`;
}

/** Las cookies que forman una sesión (cada lugar tiene las suyas). */
export const SESSION_COOKIES = [ACCESS_COOKIE, REFRESH_COOKIE, ACTIVITY_COOKIE, MFA_COOKIE] as const;
