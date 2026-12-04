/*
 * Fallas de los asistentes con IA (planificación y exámenes), iguales con cualquier proveedor: el
 * mensaje es el que ve el docente y la causa queda para los registros.
 */

/** Por qué no salió un borrador, con el mensaje para el docente (y la causa, para los registros). */
export class PlanDraftError extends Error {
  constructor(
    readonly reason: "refused" | "unavailable" | "incomplete",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/**
 * El motivo de una falla con sus causas encadenadas: "fetch failed" solo no dice nada, el porqué
 * (p. ej. "getaddrinfo ENOTFOUND api.groq.com") viene en la causa de la causa.
 */
export function causeChain(cause: unknown): unknown {
  if (!(cause instanceof Error)) return cause;
  const parts: string[] = [];
  let current: unknown = cause;
  for (let depth = 0; current instanceof Error && depth < 4; depth++) {
    const code = (current as { code?: unknown }).code;
    parts.push(
      typeof code === "string" && !current.message.includes(code)
        ? `${current.message} (${code})`
        : current.message,
    );
    current = current.cause;
  }
  return parts.join(" ← ");
}

/** Lo que ve el docente cuando no sale el borrador (igual con cualquier proveedor). */
export const DRAFT_MESSAGES = {
  refused:
    "El asistente no pudo preparar este borrador. Prueba con otra forma de escribir el tema o escríbela tú.",
  incomplete: "El borrador salió incompleto. Intenta de nuevo.",
  busy: "El asistente no responde en este momento. Intenta en unos minutos.",
  limit: "El asistente llegó a su límite de uso por ahora. Intenta en unos minutos.",
  misconfigured: "El asistente no está bien configurado en este servidor. Avisa al equipo de la plataforma.",
} as const;
