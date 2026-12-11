import { INTERNAL_KEY_HEADER } from "@escolar/service-kit";
import {
  DEFAULT_PAYMENT_REMINDERS,
  type InternalNoticeRequest,
  MAX_NOTICE_TARGETS,
  OVERDUE_REMINDER_EVERY_DAYS,
  OVERDUE_REMINDER_MAX,
  OVERDUE_REMINDER_WINDOW_DAYS,
  type SystemNoticeKind,
} from "@escolar/shared";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "../db/client";
import {
  feeItems,
  guardians,
  paymentReminders,
  paymentSettings,
  studentCharges,
  studentGuardians,
} from "../db/schema";

/** Pide a identity un aviso a cuentas de familia, sin la sesión de nadie (ruta interna). */
export type InternalNotifier = (request: InternalNoticeRequest) => Promise<{ queued: number; sent: number }>;

export function httpInternalNotifier(identityUrl: string, key: string): InternalNotifier {
  return async (request) => {
    const response = await fetch(`${identityUrl}/internal/notices`, {
      method: "POST",
      headers: { "content-type": "application/json", [INTERNAL_KEY_HEADER]: key },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`identity respondió ${response.status} a los recordatorios de pago`);
    }
    return (await response.json()) as { queued: number; sent: number };
  };
}

/** Las cuentas de familia (encargados con cuenta en CONECTA) de cada alumno. */
export async function familyAccountsOf(
  tx: DbOrTx,
  schoolId: string,
  studentIds: string[],
): Promise<Map<string, string[]>> {
  const accounts = new Map<string, string[]>();
  if (!studentIds.length) return accounts;
  const rows = await tx
    .selectDistinct({ studentId: studentGuardians.studentId, userId: guardians.userId })
    .from(studentGuardians)
    .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
    .where(
      and(
        eq(studentGuardians.schoolId, schoolId),
        inArray(studentGuardians.studentId, studentIds),
        isNotNull(guardians.userId),
      ),
    );
  for (const { studentId, userId } of rows) {
    if (userId) accounts.set(studentId, [...(accounts.get(studentId) ?? []), userId]);
  }
  return accounts;
}

export interface StudentReminder {
  studentId: string;
  kind: SystemNoticeKind;
}

/**
 * A cada cuenta le llega un solo aviso por vuelta: «vencido» si alguno de sus hijos tiene algo vencido,
 * si no «por vencer». Devuelve las cuentas de cada tipo.
 */
export function accountsByKind(
  reminders: StudentReminder[],
  accounts: Map<string, string[]>,
): Map<SystemNoticeKind, string[]> {
  const kindOf = new Map<string, SystemNoticeKind>();
  for (const { studentId, kind } of reminders) {
    for (const userId of accounts.get(studentId) ?? []) {
      if (kindOf.get(userId) !== "pago_vencido") kindOf.set(userId, kind);
    }
  }
  const byKind = new Map<SystemNoticeKind, string[]>();
  for (const [userId, kind] of kindOf) byKind.set(kind, [...(byKind.get(kind) ?? []), userId]);
  return byKind;
}

/** Un alumno con dos cargos (uno vencido y otro por vencer) cuenta una vez, como «vencido». */
export function strongestPerStudent(reminders: StudentReminder[]): StudentReminder[] {
  const kindOf = new Map<string, SystemNoticeKind>();
  for (const { studentId, kind } of reminders) {
    if (kindOf.get(studentId) !== "pago_vencido") kindOf.set(studentId, kind);
  }
  return [...kindOf].map(([studentId, kind]) => ({ studentId, kind }));
}

export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Cargos por vuelta: los que falten salen en la siguiente (cada 5 minutos). */
const BATCH = 500;

/**
 * La revisión de cada mañana (la llama la tarea que corre cada 5 minutos en horario de avisos).
 *
 * Reclama los cargos que ya tocan, en una sola transacción:
 * - «por vencer»: vence dentro de los próximos `reminder_days_before` días (una vez por cargo);
 * - «vencido»: al día siguiente de vencer y luego cada semana, hasta tres veces, y solo si venció hace
 *   menos de 30 días cuando sale el primero (encender los recordatorios no despierta deudas viejas).
 *
 * Si identity no responde, la transacción se deshace y los mismos cargos se reclaman en la próxima
 * vuelta. Con varias copias del servicio, «skip locked» hace que cada cargo lo reclame una sola.
 */
export async function runPaymentReminders(
  db: Db,
  notify: InternalNotifier,
  today: string,
): Promise<{ students: number; accounts: number }> {
  return db.transaction(async (tx) => {
    const before = await tx.execute<{ school_id: string; student_id: string }>(sql`
      with eligible as (
        select sc.id
        from ${studentCharges} sc
        join ${feeItems} fi on fi.id = sc.fee_item_id
        left join ${paymentSettings} ps on ps.school_id = sc.school_id
        where sc.status = 'pendiente'
          and fi.cancelled_at is null
          and coalesce(ps.reminders_enabled, true)
          and sc.reminder_before_on is null
          and sc.due_on >= ${today}::date
          and sc.due_on <= ${today}::date + coalesce(ps.reminder_days_before, ${DEFAULT_PAYMENT_REMINDERS.daysBefore}::int)
        order by sc.due_on
        limit ${BATCH}
        for update of sc skip locked
      )
      update ${studentCharges} sc
      set reminder_before_on = ${today}::date
      from eligible
      where sc.id = eligible.id
      returning sc.school_id, sc.student_id`);
    const overdue = await tx.execute<{ school_id: string; student_id: string }>(sql`
      with eligible as (
        select sc.id
        from ${studentCharges} sc
        join ${feeItems} fi on fi.id = sc.fee_item_id
        left join ${paymentSettings} ps on ps.school_id = sc.school_id
        where sc.status = 'pendiente'
          and fi.cancelled_at is null
          and coalesce(ps.reminders_enabled, true)
          and sc.due_on < ${today}::date
          and sc.overdue_reminders < ${OVERDUE_REMINDER_MAX}::int
          and (
            (sc.reminder_overdue_on is null and sc.due_on >= ${today}::date - ${OVERDUE_REMINDER_WINDOW_DAYS}::int)
            or sc.reminder_overdue_on <= ${today}::date - ${OVERDUE_REMINDER_EVERY_DAYS}::int
          )
        order by sc.due_on
        limit ${BATCH}
        for update of sc skip locked
      )
      update ${studentCharges} sc
      set reminder_overdue_on = ${today}::date, overdue_reminders = sc.overdue_reminders + 1
      from eligible
      where sc.id = eligible.id
      returning sc.school_id, sc.student_id`);

    const bySchool = new Map<string, StudentReminder[]>();
    const add = (rows: Array<{ school_id: string; student_id: string }>, kind: SystemNoticeKind) => {
      for (const r of rows) {
        bySchool.set(r.school_id, [...(bySchool.get(r.school_id) ?? []), { studentId: r.student_id, kind }]);
      }
    };
    add(before.rows, "pago_proximo");
    add(overdue.rows, "pago_vencido");

    let students = 0;
    let accounts = 0;
    for (const [schoolId, all] of bySchool) {
      const reminders = strongestPerStudent(all);
      const accountsOf = await familyAccountsOf(
        tx,
        schoolId,
        reminders.map((r) => r.studentId),
      );
      for (const [kind, userIds] of accountsByKind(reminders, accountsOf)) {
        for (const part of chunks(userIds, MAX_NOTICE_TARGETS)) {
          await notify({ schoolId, kind, userIds: part });
        }
        accounts += userIds.length;
      }
      // Solo queda registrado donde había a quién avisar (la oficina lo ve en la lista de saldos).
      const reached = reminders.filter((r) => accountsOf.get(r.studentId)?.length);
      if (reached.length) {
        await tx.insert(paymentReminders).values(
          reached.map((r) => ({
            schoolId,
            studentId: r.studentId,
            kind: r.kind,
            automatic: true,
            accounts: accountsOf.get(r.studentId)?.length ?? 0,
          })),
        );
      }
      students += reached.length;
    }
    return { students, accounts };
  });
}
