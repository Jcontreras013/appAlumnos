import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  hondurasHour,
  type NoticeTopic,
  type NotificationPreferencesDto,
} from "@escolar/shared";
import { type AnyColumn, inArray, type SQL, sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { notificationPreferences } from "../db/schema";

export type PreferencesMap = Map<string, NotificationPreferencesDto>;

/** Las preferencias de esas personas (quien no eligió nada no aparece: recibe todo, en horario). */
export async function preferencesOf(db: DbOrTx, userIds: string[]): Promise<PreferencesMap> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select()
    .from(notificationPreferences)
    .where(inArray(notificationPreferences.userId, userIds));
  return new Map(rows.map((r) => [r.userId, { muted: r.muted, fromHour: r.fromHour, toHour: r.toHour }]));
}

export const prefsFor = (map: PreferencesMap, userId: string): NotificationPreferencesDto =>
  map.get(userId) ?? DEFAULT_NOTIFICATION_PREFERENCES;

/** En SQL: la persona de esa columna está ahora fuera del horario que eligió. */
export function outsidePersonalHours(userId: AnyColumn | SQL, now: Date): SQL {
  const hour = hondurasHour(now);
  return sql`exists (select 1 from ${notificationPreferences} np where np.user_id = ${userId} and (${hour} < np.from_hour or ${hour} >= np.to_hour))`;
}

/** En SQL: la persona de esa columna apagó ese tema. */
export function mutedTopic(userId: AnyColumn | SQL, topic: NoticeTopic): SQL {
  return sql`exists (select 1 from ${notificationPreferences} np where np.user_id = ${userId} and ${topic} = any(np.muted))`;
}
