import {
  type InternalNoticeRequest,
  isWeeklyDigestTime,
  NOTICE_TEXTS,
  NOTICE_TOPIC_OF,
  type NoticeKind,
  type NoticeRequest,
  PUSH_ROLES,
  type SchoolRole,
  withinNotifyHours,
  withinPersonalHours,
} from "@escolar/shared";
import { and, eq, gt, inArray, isNull, not, or, sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { memberships, pushDevices, pushNotices, pushSubscriptions, schools, users } from "../db/schema";
import { pushToUsers } from "./messages";
import { mutedTopic, outsidePersonalHours, preferencesOf, prefsFor } from "./preferences";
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
  /** Solo a estos roles (por ejemplo, los recordatorios de pago solo a cuentas de familia). */
  options: { roles?: readonly SchoolRole[] } = {},
): Promise<{ queued: number; sent: number }> {
  const allowedRoles = options.roles ?? (sender.role === "padre" ? FAMILY_MAY_NOTIFY : PUSH_ROLES);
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
        or(
          input.userIds.length > 0 ? inArray(memberships.userId, input.userIds) : undefined,
          input.direction ? inArray(memberships.role, ["admin", "coordinador"]) : undefined,
          input.psychology ? eq(memberships.role, "psicologia") : undefined,
        ),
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
  // Quien apagó ese tema en sus preferencias no recibe nada.
  const prefs = await preferencesOf(db, targets);
  const topic = NOTICE_TOPIC_OF[input.kind];
  targets = targets.filter((id) => !quiet.has(id) && !prefsFor(prefs, id).muted.includes(topic));
  if (targets.length === 0) return { queued: 0, sent: 0 };

  const [school] = await db
    .select({ weekendNotices: schools.weekendNotices })
    .from(schools)
    .where(eq(schools.id, sender.schoolId));
  const schoolHours = withinNotifyHours(now, { weekends: school?.weekendNotices ?? false });
  // Sale ya a quien está en su horario; a los demás, cuando empiece el suyo.
  const deliverNow = new Set(
    schoolHours ? targets.filter((id) => withinPersonalHours(now, prefsFor(prefs, id))) : [],
  );
  await db.insert(pushNotices).values(
    targets.map((userId) => ({
      schoolId: sender.schoolId,
      userId,
      kind: input.kind,
      // La misma hora con la que se compara «dos avisos iguales seguidos».
      createdAt: now,
      sentAt: deliverNow.has(userId) ? now : null,
    })),
  );
  const sent = deliverNow.size ? await pushToUsers(db, notifier, [...deliverNow], payloadOf(input.kind)) : 0;
  return { queued: targets.length, sent };
}

/** Nadie pidió el aviso: lo pidió el propio sistema (no coincide con ninguna cuenta). */
const SYSTEM_SENDER = "00000000-0000-0000-0000-000000000000";

/**
 * Recordatorios de pago que academic pide solo (ruta interna). Mismas reglas que los demás avisos
 * (preferencias, horario del centro y de cada persona, sin repetir en dos minutos), pero solo llegan a
 * cuentas de familia activas del centro indicado: aunque academic mandara otro id, nadie más lo recibe.
 */
export function requestSystemNotices(
  db: DbOrTx,
  notifier: Notifier,
  input: InternalNoticeRequest,
  now: Date,
): Promise<{ queued: number; sent: number }> {
  return requestNotices(
    db,
    notifier,
    { userId: SYSTEM_SENDER, schoolId: input.schoolId, role: "admin" },
    { kind: input.kind, userIds: input.userIds, direction: false, psychology: false },
    now,
    { roles: ["padre"] },
  );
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
        // Quien eligió un horario más corto lo recibe cuando empiece el suyo.
        not(outsidePersonalHours(pushNotices.userId, now)),
      ),
    )
    .returning({ userId: pushNotices.userId, kind: pushNotices.kind });
  // Si mientras esperaba apagó ese tema, ya no se le avisa.
  const prefs = await preferencesOf(db, [...new Set(claimed.map((c) => c.userId))]);
  const byKind = new Map<NoticeKind, Set<string>>();
  for (const { userId, kind } of claimed) {
    if (prefsFor(prefs, userId).muted.includes(NOTICE_TOPIC_OF[kind])) continue;
    byKind.set(kind, (byKind.get(kind) ?? new Set()).add(userId));
  }
  let sent = 0;
  for (const [kind, userIds] of byKind)
    sent += await pushToUsers(db, notifier, [...userIds], payloadOf(kind));
  return sent;
}

/** Familias por vuelta: las que falten salen en la siguiente (cada 5 minutos). */
const DIGEST_BATCH = 2000;

/**
 * El viernes en la tarde, a cada familia con avisos en el teléfono: «Resumen de la semana». El aviso
 * no dice nada del alumno (se lee en la pantalla bloqueada); el resumen se ve al abrir CONECTA. Una
 * vez por semana y persona; con varias copias del servicio, solo una lo manda (candado en la base).
 */
export async function sendWeeklyDigests(db: DbOrTx, notifier: Notifier, now: Date): Promise<number> {
  if (!isWeeklyDigestTime(now)) return 0;
  const targets = await db.transaction(async (tx) => {
    const lock = await tx.execute<{ ok: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext('resumen-semanal')) as ok`,
    );
    if (!lock.rows[0]?.ok) return [];
    const rows = await tx
      .selectDistinctOn([memberships.userId], { userId: memberships.userId, schoolId: memberships.schoolId })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.role, "padre"),
          eq(memberships.active, true),
          eq(users.active, true),
          sql`${memberships.schoolId} is not null`,
          sql`(exists (select 1 from ${pushSubscriptions} ps where ps.user_id = ${memberships.userId}) or exists (select 1 from ${pushDevices} pd where pd.user_id = ${memberships.userId}))`,
          sql`not exists (select 1 from ${pushNotices} pn where pn.user_id = ${memberships.userId} and pn.kind = 'resumen_semanal' and pn.created_at > ${new Date(now.getTime() - 5 * 86_400_000)})`,
          not(mutedTopic(memberships.userId, "resumen")),
          not(outsidePersonalHours(memberships.userId, now)),
        ),
      )
      .limit(DIGEST_BATCH);
    const valid = rows.filter((r): r is { userId: string; schoolId: string } => r.schoolId !== null);
    if (valid.length)
      await tx.insert(pushNotices).values(
        valid.map((r) => ({
          schoolId: r.schoolId,
          userId: r.userId,
          kind: "resumen_semanal" as const,
          // La misma hora con la que se compara «una vez por semana».
          createdAt: now,
          sentAt: now,
        })),
      );
    return valid.map((r) => r.userId);
  });
  return targets.length ? pushToUsers(db, notifier, targets, payloadOf("resumen_semanal")) : 0;
}
