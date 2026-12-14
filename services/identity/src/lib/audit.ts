import type { FastifyRequest } from "fastify";
import type { DbOrTx } from "../db/client";
import { auditEvents } from "../db/schema";

export interface AuditEvent {
  action: string;
  schoolId?: string | null;
  actorUserId?: string | null;
  entityType?: string;
  entityId?: string;
  data?: Record<string, unknown>;
}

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

/**
 * Registra un evento en la bitácora. Se llama dentro de la misma transacción que el cambio
 * auditado: o quedan guardados los dos, o ninguno.
 */
export async function audit(db: DbOrTx, request: FastifyRequest | null, event: AuditEvent): Promise<void> {
  await db.insert(auditEvents).values({
    action: event.action,
    schoolId: event.schoolId ?? null,
    actorUserId: event.actorUserId ?? null,
    entityType: event.entityType ?? null,
    entityId: event.entityId ?? null,
    data: withSupportMark(request, event.data),
    ip: request?.ip ?? null,
    requestId: request?.id ?? null,
  });
}
