import {
  NOTICE_TEXTS,
  type NoticeKind,
  type NoticeRequest,
  PUSH_ROLES,
  type SchoolRole,
  withinNotifyHours,
} from "@escolar/shared";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { memberships, pushNotices, schools, users } from "../db/schema";
import { pushToUsers } from "./messages";
import type { Notifier } from "./push";

/** A las familias solo se les deja avisar al personal que les responde. */
const FAMILY_MAY_NOTIFY: readonly SchoolRole[] = ["admin", "coordinador", "docente"];
/** Dos avisos iguales seguidos a la misma persona no suenan dos veces (por ejemplo, tres consultas juntas). */
const QUIET_MS = 2 * 60 * 1000;

const payloadOf = (kind: NoticeKind) => ({ ...NOTICE_TEXTS[kind], tag: `aviso-${kind}` });

/**
 * Lo que pide el servicio académico en nombre de quien tiene la sesión (consulta nueva, respuesta,
 * aviso del centro). Solo llega a personas activas de su mismo centro; el texto es fijo. En horario de
 * atención sale al momento; fuera, queda guardado y sale al empezar la jornada.
 */
export async function requestNotices(
  db: DbOrTx,
  notifier: Notifier,
  sender: { userId: string; schoolId: string; role: SchoolRole },
  input: Required<NoticeRequest>,
  now: Date,
): Promise<{ queued: number; sent: number }> {
  const allowedRoles = sender.role === "padre" ? FAMILY_MAY_NOTIFY : PUSH_ROLES;
  const rows = await db
    .selectDistinct({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.schoolId, sender.schoolId),
        eq(memberships.active, true),
        eq(users.active, true),
        inArray(memberships.role, [...allowedRoles]),
        input.direction
          ? input.userIds.length > 0
            ? sql`(${inArray(memberships.userId, input.userIds)} or ${inArray(memberships.role, ["admin", "coordinador"])})`
            : inArray(memberships.role, ["admin", "coordinador"])
          : inArray(memberships.userId, input.userIds),
      ),
    );
  let targets = rows.map((r) => r.userId).filter((id) => id !== sender.userId);
  if (targets.length === 0) return { queued: 0, sent: 0 };

  const recent = await db
    .selectDistinct({ userId: pushNotices.userId })
    .from(pushNotices)
    .where(
      and(
        inArray(pushNotices.userId, targets),
        eq(pushNotices.kind, input.kind),
        gt(pushNotices.createdAt, new Date(now.getTime() - QUIET_MS)),
      ),
    );
  const quiet = new Set(recent.map((r) => r.userId));
  targets = targets.filter((id) => !quiet.has(id));
  if (targets.length === 0) return { queued: 0, sent: 0 };

  const [school] = await db
    .select({ weekendNotices: schools.weekendNotices })
    .from(schools)
    .where(eq(schools.id, sender.schoolId));
  const notifyNow = withinNotifyHours(now, { weekends: school?.weekendNotices ?? false });
  await db.insert(pushNotices).values(
    targets.map((userId) => ({
      schoolId: sender.schoolId,
      userId,
      kind: input.kind,
      sentAt: notifyNow ? now : null,
    })),
  );
  const sent = notifyNow ? await pushToUsers(db, notifier, targets, payloadOf(input.kind)) : 0;
  return { queued: targets.length, sent };
}

/**
 * Al empezar la jornada: los avisos que quedaron guardados salen, uno por persona y tipo. Marcar y
 * mandar es una sola operación, así que con varias copias del servicio nadie lo recibe dos veces.
 */
export async function sendQueuedNotices(
  db: DbOrTx,
  notifier: Notifier,
  onlyWeekendSchools: boolean,
  now: Date,
): Promise<number> {
  const claimed = await db
    .update(pushNotices)
    .set({ sentAt: now })
    .where(
      and(
        isNull(pushNotices.sentAt),
        onlyWeekendSchools
          ? sql`${pushNotices.schoolId} in (select ${schools.id} from ${schools} where ${schools.weekendNotices})`
          : undefined,
      ),
    )
    .returning({ userId: pushNotices.userId, kind: pushNotices.kind });
  const byKind = new Map<NoticeKind, Set<string>>();
  for (const { userId, kind } of claimed) byKind.set(kind, (byKind.get(kind) ?? new Set()).add(userId));
  let sent = 0;
  for (const [kind, userIds] of byKind)
    sent += await pushToUsers(db, notifier, [...userIds], payloadOf(kind));
  return sent;
}
