import { type ExcuseStatus, formatDay } from "@escolar/shared";
import { formatRangeIn, type Locale } from "@/lib/i18n";

/** Colores del estado de una justificación (en la ficha de la familia y en la página de revisión). */
export const EXCUSE_STATUS_STYLES: Record<ExcuseStatus, string> = {
  pendiente: "bg-amber-50 text-amber-800 ring-amber-200",
  aceptada: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  rechazada: "bg-red-50 text-red-700 ring-red-200",
};

export const excuseRange = (e: { fromDate: string; toDate: string }, locale: Locale = "es") =>
  locale === "es"
    ? e.fromDate === e.toDate
      ? formatDay(e.fromDate)
      : `${formatDay(e.fromDate)} al ${formatDay(e.toDate)}`
    : formatRangeIn(locale, e.fromDate, e.toDate);
