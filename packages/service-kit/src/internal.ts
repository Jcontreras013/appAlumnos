import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { notFound, unauthorized } from "./errors";

/**
 * Llamadas entre servicios sin la sesión de nadie (por ejemplo, los recordatorios de pago que academic
 * le pide a identity cada mañana). Las dos partes comparten INTERNAL_API_KEY, que en AWS se genera sola
 * en Secrets Manager. Los tokens de las personas nunca sirven para estas rutas, ni esta llave para las
 * demás.
 */
export const INTERNAL_KEY_HEADER = "x-internal-key";

/** Largo mínimo de la llave: una llave corta se rechaza al arrancar. */
const MIN_KEY_LENGTH = 32;

/** INTERNAL_API_KEY, o null si la instalación no la tiene (las rutas internas quedan apagadas). */
export function internalKeyFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.INTERNAL_API_KEY?.trim();
  if (!key) return null;
  if (key.length < MIN_KEY_LENGTH) {
    throw new Error(`INTERNAL_API_KEY es muy corta: usa al menos ${MIN_KEY_LENGTH} caracteres.`);
  }
  return key;
}

/** Compara sin revelar por el tiempo de respuesta cuántos caracteres coinciden. */
function sameKey(expected: string, given: string): boolean {
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(given).digest();
  return timingSafeEqual(a, b);
}

/**
 * preHandler de una ruta interna. Sin llave configurada la ruta no existe (404); con una llave que no
 * coincide, 401.
 */
export function requireInternalKey(expected: string | null) {
  return async (request: FastifyRequest) => {
    if (!expected) throw notFound();
    const given = request.headers[INTERNAL_KEY_HEADER];
    if (typeof given !== "string" || !given || !sameKey(expected, given)) {
      throw unauthorized("Llave interna inválida");
    }
  };
}
