import { ERROR_LOG_LEVEL, type ErrorLogContext } from "@escolar/shared";
import { decodeJwt } from "jose";
import { ACCESS_COOKIE } from "./session-cookies";

/*
 * Registro de errores de la web en el mismo formato que los servicios (una línea JSON como las de
 * pino): el vigía de errores de AWS y el flujo «Buscar un error» la leen igual. Se usa desde
 * instrumentation.ts (errores del servidor) y desde /api/errores (errores del navegador).
 */

/**
 * Centro y cargo de quien vio el error, leídos del token de la cookie. No se verifica la firma: solo
 * sirve para el registro, nunca para dar permisos. Nada de nombre ni correo.
 */
export function sessionContext(
  cookieHeader: string | string[] | null | undefined,
): Pick<ErrorLogContext, "centro" | "cargo"> {
  const header = Array.isArray(cookieHeader) ? cookieHeader.join("; ") : (cookieHeader ?? "");
  const raw = header
    .split(/;\s*/)
    .find((cookie) => cookie.startsWith(`${ACCESS_COOKIE}=`))
    ?.slice(ACCESS_COOKIE.length + 1);
  if (!raw) return { centro: null, cargo: null };
  try {
    const claims = decodeJwt(decodeURIComponent(raw));
    return {
      centro: typeof claims.school_id === "string" ? claims.school_id : null,
      cargo: typeof claims.role === "string" ? claims.role : null,
    };
  } catch {
    return { centro: null, cargo: null };
  }
}

/** Escribe un error en los logs del contenedor (CloudWatch en AWS). */
export function writeErrorLog(msg: string, fields: ErrorLogContext & Record<string, unknown>): void {
  console.error(JSON.stringify({ level: ERROR_LOG_LEVEL, time: Date.now(), service: "web", msg, ...fields }));
}
