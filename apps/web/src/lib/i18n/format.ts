import { addDays, DEFAULT_CLASS_DAYS, formatWeekRange } from "@escolar/shared";
import { INTL_LOCALE, type Locale } from "./locale";

const ZONE = "America/Tegucigalpa";
const cache = new Map<string, Intl.DateTimeFormat>();
function formatter(locale: Locale, key: string, options: Intl.DateTimeFormatOptions) {
  const id = `${locale}:${key}`;
  let f = cache.get(id);
  if (!f) {
    f = new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: ZONE, ...options });
    cache.set(id, f);
  }
  return f;
}

/** Instante (ISO) => «08 de nov de 2026» / «Nov 08, 2026». */
export function formatDateIn(locale: Locale, iso: string): string {
  return formatter(locale, "date", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso));
}

/** Fecha de calendario AAAA-MM-DD, sin desfase por zona horaria. */
export function formatDayIn(locale: Locale, isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  return formatDateIn(locale, `${isoDate}T12:00:00Z`);
}

/** «lunes 9 de noviembre» / «Monday, November 9». */
export function formatWeekdayIn(locale: Locale, isoDate: string): string {
  return formatter(locale, "weekday", { weekday: "long", day: "numeric", month: "long" }).format(
    new Date(`${isoDate}T12:00:00Z`),
  );
}

/** Instante => «9 nov, 14:05» / «Nov 9, 2:05 PM». */
export function formatDateTimeIn(locale: Locale, iso: string): string {
  return formatter(locale, "datetime", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** «mié, 11 nov, 9:40 a. m.» / «Wed, Nov 11, 9:40 AM». */
export function formatVisitTimeIn(locale: Locale, iso: string): string {
  return formatter(locale, "visit", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Días de clase de una semana: «9 al 13 de nov de 2026» / «Nov 9–13, 2026». En español sale igual que
 * `formatWeekRange` de shared.
 */
export function formatWeekRangeIn(
  locale: Locale,
  weekStart: string,
  classDays: readonly number[] = DEFAULT_CLASS_DAYS,
): string {
  if (locale === "es") return formatWeekRange(weekStart, classDays);
  const days = classDays.length ? [...classDays].sort((a, b) => a - b) : [...DEFAULT_CLASS_DAYS];
  const start = addDays(weekStart, (days[0] ?? 1) - 1);
  const end = addDays(weekStart, (days[days.length - 1] ?? 5) - 1);
  const md = formatter(locale, "monthDay", { month: "short", day: "numeric" });
  const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const year = end.slice(0, 4);
  if (start === end) return `${md.format(at(start))}, ${year}`;
  const endText = start.slice(5, 7) === end.slice(5, 7) ? end.slice(8).replace(/^0/, "") : md.format(at(end));
  return `${md.format(at(start))}–${endText}, ${year}`;
}

/** Del primer al último día: «12 de nov al 15 de nov» / «Nov 12 to Nov 15»; un solo día, la fecha. */
export function formatRangeIn(locale: Locale, from: string, to: string | null | undefined): string {
  if (!to || to === from) return formatDayIn(locale, from);
  return `${formatDayIn(locale, from)} ${locale === "es" ? "al" : "to"} ${formatDayIn(locale, to)}`;
}

/** Nombre del mes (1-12). */
export function monthNameIn(locale: Locale, month: number): string {
  return formatter(locale, "month", { month: "long" }).format(new Date(Date.UTC(2026, month - 1, 15)));
}
