/*
 * Errores del navegador: se mandan a /api/errores, que los deja en los logs con el mismo formato que
 * los del servidor. Así el vigía de errores también avisa cuando una pantalla se rompe en el celular
 * de un papá, aunque el servidor haya respondido bien.
 */

export type ClientErrorKind = "error" | "promesa" | "pantalla";

export const CLIENT_ERROR_ENDPOINT = "/api/errores";

/** Lo que llega a /api/errores. */
export interface ClientErrorReport {
  tipo: ClientErrorKind;
  nombre: string;
  mensaje: string;
  pila?: string;
  /** La referencia que la pantalla muestra; con ella «Buscar un error» encuentra el detalle. */
  referencia: string;
  pagina: string;
}

/**
 * Errores que no son de CONECTA o que no sirven para avisar: conexión que se cae (el cuaderno sin
 * internet ya lo maneja), código viejo después de publicar una versión, extensiones del navegador.
 */
const NOISE_MESSAGES = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Failed to fetch|NetworkError|Load failed|Network request failed|network error/i,
  /ChunkLoadError|Loading (CSS )?chunk|Failed to load chunk|dynamically imported module/i,
  /AbortError|The (operation|user) aborted|signal is aborted/i,
];
const EXTENSION_STACK = /(chrome|moz|safari(-web)?|ms-browser)-extension:\/\//i;

export function isNoiseError(message: string, stack?: string): boolean {
  if (!message.trim()) return true;
  if (NOISE_MESSAGES.some((pattern) => pattern.test(message))) return true;
  return stack ? EXTENSION_STACK.test(stack) : false;
}

export function newErrorReference(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Sin contexto seguro (http en una red local): una referencia con el mismo formato.
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ ((Math.random() * 16) >> (Number(c) / 4))).toString(16),
  );
}

/** Para no llenar los logs si una pantalla repite el mismo error en un bucle. */
const MAX_REPORTS_PER_PAGE = 5;
/** Error ya mandado → su referencia (el mismo error repetido muestra la misma referencia). */
const reported = new Map<string, string>();

/**
 * Manda un error del navegador y devuelve la referencia para mostrarla, o null si no se mandó
 * (ruido o demasiados errores distintos en esta página).
 */
export function reportClientError(tipo: ClientErrorKind, value: unknown): string | null {
  if (typeof window === "undefined") return null;
  const error = value instanceof Error ? value : null;
  const mensaje = (error ? error.message : String(value ?? "")).slice(0, 1000);
  const pila = error?.stack?.slice(0, 8000);
  if (isNoiseError(mensaje, pila)) return null;
  const key = `${tipo}|${mensaje}`;
  const already = reported.get(key);
  if (already) return already;
  if (reported.size >= MAX_REPORTS_PER_PAGE) return null;

  const report: ClientErrorReport = {
    tipo,
    nombre: (error?.name ?? typeof value).slice(0, 100),
    mensaje,
    pila,
    referencia: newErrorReference(),
    pagina: window.location.pathname,
  };
  reported.set(key, report.referencia);
  const body = JSON.stringify(report);
  try {
    const queued = navigator.sendBeacon?.(
      CLIENT_ERROR_ENDPOINT,
      new Blob([body], { type: "application/json" }),
    );
    if (!queued) {
      void fetch(CLIENT_ERROR_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Reportar nunca debe romper la página.
  }
  return report.referencia;
}
