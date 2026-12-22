/**
 * Registro de errores para el vigía (ver infra/lambda/vigia-errores): cada error inesperado que se
 * guarda en los logs lleva una «huella», un código corto que es igual para el mismo error aunque
 * cambien los ids, los números o el usuario. Así el vigía junta las repeticiones en un solo aviso.
 *
 * Los mismos campos salen de los servicios (service-kit), del servidor de la web y del navegador.
 */

/** Nivel de pino para «error»: el vigía avisa de toda línea con `level` >= 50. */
export const ERROR_LOG_LEVEL = 50;

/** Campos de contexto que acompañan a un error en los logs. Nunca nombres, correos ni identidades. */
export interface ErrorLogContext {
  huella: string;
  /** Ruta con sus partes variables como patrón: «POST /students/:id», «/panel/alumnos/[id]». */
  ruta: string;
  /** «servidor» (servicios y servidor de la web) o «navegador». */
  origen: "servidor" | "navegador";
  centro: string | null;
  cargo: string | null;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g;

/**
 * Deja un texto de error sin lo que cambia de una vez a otra (ids, números, correos), para agrupar.
 * También sirve para no mostrar correos ni números de identidad en los avisos.
 */
export function normalizeErrorText(text: string): string {
  return text
    .replace(UUID, ":id")
    .replace(EMAIL, "<correo>")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** FNV-1a de 32 bits: sin dependencias, igual en Node, en el navegador y en el runtime Edge. */
function fnv1a(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Huella de 12 caracteres hexadecimales a partir de las partes del error (ruta, tipo, mensaje). */
export function errorFingerprint(...parts: (string | null | undefined)[]): string {
  const text = parts.map((part) => normalizeErrorText(part ?? "")).join("|");
  const a = fnv1a(text, 0x811c9dc5).toString(16).padStart(8, "0");
  const b = fnv1a(text, 0x01000193).toString(16).padStart(8, "0");
  return `${a}${b}`.slice(0, 12);
}

/** Una ruta concreta con sus ids y números como patrón (para agrupar las de la misma pantalla). */
export function routePattern(path: string): string {
  const withoutQuery = path.split(/[?#]/)[0] ?? "";
  return withoutQuery
    .replace(UUID, ":id")
    .replace(/\/\d+(?=\/|$)/g, "/:n")
    .slice(0, 200);
}
