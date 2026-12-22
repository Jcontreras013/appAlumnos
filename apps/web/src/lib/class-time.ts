import type { TeacherTodayDto } from "@escolar/shared";

/**
 * La hora de las clases del maestro, en hora de Honduras: qué clase va ahora, cuál sigue y qué quedó
 * pendiente. Sin «use client»: lo usan el servidor (la hora al abrir la página) y el navegador (que la
 * va actualizando).
 */

const ZONE = "America/Tegucigalpa";

export type TodayClass = TeacherTodayDto["classes"][number];

/** Minutos desde la medianoche en Honduras (7:30 a. m. = 450). */
export function minutesNow(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
    timeZone: ZONE,
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/** «07:45» → 465. */
export function toMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
}

/** «13:05» → «1:05 p. m.»; sin la parte del día («1:05») si `short`. */
export function formatHour(time: string, short = false): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const clock = `${h % 12 || 12}:${String(m).padStart(2, "0")}`;
  return short ? clock : `${clock} ${h < 12 ? "a. m." : "p. m."}`;
}

/** 28 → «28 min»; 95 → «1 h 35 min». */
export function durationText(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const startOf = (c: TodayClass) => (c.startsAt ? toMinutes(c.startsAt) : null);
const endOf = (c: TodayClass) => (c.endsAt ? toMinutes(c.endsAt) : null);

/** Lo que el maestro tiene enfrente: la clase de ahora, una asistencia pendiente o la próxima clase. */
export type Focus =
  | { kind: "ahora"; cls: TodayClass; left: number; progress: number }
  | { kind: "pendiente"; cls: TodayClass }
  | { kind: "siguiente"; cls: TodayClass; inMinutes: number }
  | { kind: "listo"; finished: boolean };

export function focusOf(classes: TodayClass[], now: number): Focus {
  const current = classes.find((c) => {
    const start = startOf(c);
    const end = endOf(c);
    return start !== null && end !== null && start <= now && now < end;
  });
  if (current) {
    const start = startOf(current) as number;
    const end = endOf(current) as number;
    return { kind: "ahora", cls: current, left: end - now, progress: (now - start) / (end - start) };
  }
  // Una clase que ya pasó (o sin hora en el horario) y todavía no tiene asistencia.
  const missed = classes.find((c) => {
    const end = endOf(c);
    return !c.attendanceTaken && (end === null || end <= now);
  });
  if (missed) return { kind: "pendiente", cls: missed };
  const next = classes.find((c) => (startOf(c) ?? -1) > now);
  if (next) return { kind: "siguiente", cls: next, inMinutes: (startOf(next) as number) - now };
  const timed = classes.some((c) => c.endsAt);
  return { kind: "listo", finished: timed };
}

/** Cómo va cada clase del día, para la línea de tiempo. */
export type Moment = "ahora" | "hecha" | "siguiente" | "pendiente" | "luego";

export function momentsOf(classes: TodayClass[], now: number): Moment[] {
  const nextIndex = classes.findIndex((c) => (startOf(c) ?? -1) > now);
  return classes.map((c, i) => {
    const start = startOf(c);
    const end = endOf(c);
    if (start !== null && end !== null && start <= now && now < end) return "ahora";
    if (c.attendanceTaken) return "hecha";
    if (i === nextIndex) return "siguiente";
    if (end === null || end <= now) return "pendiente";
    return "luego";
  });
}
