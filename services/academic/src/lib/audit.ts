import type { FastifyRequest } from "fastify";
import type { DbOrTx } from "../db/client";
import { auditEvents } from "../db/schema";

/**
 * Lo que hace el equipo de la plataforma en modo soporte queda marcado como tal en la bitácora del
 * centro, con su nombre: así la dirección distingue sus cambios de los de su propio personal.
 */
export function withSupportMark(
  request: FastifyRequest | null,
  data: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  const auth = request?.auth;
  if (!auth?.supportUntil) return data ?? null;
  return { ...data, support: true, supportBy: auth.name };
}

/** Se llama dentro de la misma transacción que el cambio: o quedan los dos, o ninguno. */
export async function audit(
  db: DbOrTx,
  request: FastifyRequest,
  event: { action: string; entityType?: string; entityId?: string; data?: Record<string, unknown> },
): Promise<void> {
  await db.insert(auditEvents).values({
    schoolId: request.auth.schoolId,
    actorUserId: request.auth.userId,
    action: event.action,
    entityType: event.entityType ?? null,
    entityId: event.entityId ?? null,
    data: withSupportMark(request, event.data),
    requestId: request.id,
  });
}
