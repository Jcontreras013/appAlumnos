import type { Route } from "next";
import type { IconName } from "@/components/icons";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locale";

export type BannerTone = "ok" | "warn" | "bad" | "none";

/** Lo que pide atención hoy, en una pastilla de la tarjeta de arriba. */
export interface BannerChip {
  text: string;
  tone: BannerTone;
}

/** Un acceso directo de la tarjeta de arriba (el primero va resaltado). */
export interface BannerAction {
  href: Route;
  label: string;
  icon: IconName;
}

const ZONE = "America/Tegucigalpa";

/** «Jueves 27 de noviembre» / «Thursday, November 27», en hora de Honduras. */
export function todayLabel(locale: Locale = "es") {
  const text = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: ZONE,
  }).format(new Date());
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Título pequeño de cada bloque de Inicio («Tu día», «Mis clases»…). */
export function HomeSectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-sm font-semibold uppercase tracking-wide text-slate-500">
      {children}
    </h2>
  );
}
