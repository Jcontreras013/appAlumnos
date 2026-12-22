import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { SchoolLogo } from "@/components/school-logo";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locale";

export type BannerTone = "ok" | "warn" | "bad" | "none";

/** Lo que pide atención hoy, en una píldora del banner. */
export interface BannerChip {
  text: string;
  tone: BannerTone;
}

/** Un acceso directo del banner (el primero va resaltado). */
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

/** «Buenos días», «Buenas tardes» o «Buenas noches» (o en inglés), según la hora en Honduras. */
export function greetingNow(locale: Locale = "es") {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: ZONE }).format(
      new Date(),
    ),
  );
  const part = hour < 12 ? 0 : hour < 18 ? 1 : 2;
  return locale === "en"
    ? ["Good morning", "Good afternoon", "Good evening"][part]
    : ["Buenos días", "Buenas tardes", "Buenas noches"][part];
}

// En el banner el blanco es fijo (#fff): en modo oscuro «white» pasa a ser la superficie oscura.
// Solo las alertas llevan color; lo demás va en blanco, que se ve sobre cualquier color del centro.
const DOTS: Record<BannerTone, string> = {
  ok: "bg-[#fff]",
  warn: "bg-amber-400",
  bad: "bg-red-400",
  none: "bg-[#fff]",
};

/**
 * La bienvenida de Inicio, igual para todos los cargos: el color y el logo del centro, el saludo según
 * la hora, quién es y dónde, lo que pide atención hoy en una línea y los accesos directos.
 */
export function HomeBanner({
  firstName,
  subtitle,
  school,
  summary,
  actions,
  locale = "es",
  highlightFirst = true,
  children,
}: {
  firstName: string;
  /** «Docente · Centro Educativo…», «Séptimo grado A · Centro…». */
  subtitle: string;
  school: Parameters<typeof SchoolLogo>[0]["school"] | null;
  summary: BannerChip[];
  actions: BannerAction[];
  locale?: Locale;
  /** El primer acceso directo, resaltado (no cuando el banner ya trae su propio botón principal). */
  highlightFirst?: boolean;
  /** Algo propio de ese cargo bajo el saludo (al maestro, la clase que le toca ahora). */
  children?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-500 to-brand-600 p-5 text-[#fff] shadow-sm sm:p-7 print:hidden">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-[#fff]/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-32 size-56 rounded-full bg-[#fff]/[0.07]"
      />
      <div className="relative flex items-center gap-4">
        {school && (
          <span className="shrink-0 rounded-2xl bg-[#fff] p-1.5 shadow-sm">
            <SchoolLogo school={school} className="size-12 sm:size-14" />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#fff]/80">{todayLabel(locale)}</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {greetingNow(locale)}, {firstName}
          </h1>
          <p className="truncate text-sm text-[#fff]/85">{subtitle}</p>
        </div>
      </div>
      {children}
      {summary.length > 0 && (
        <ul className="relative mt-5 flex flex-wrap gap-2" aria-label={locale === "en" ? "Today" : "Hoy"}>
          {summary.map((chip) => (
            <li
              key={chip.text}
              className="inline-flex items-center gap-2 rounded-full bg-[#fff]/15 px-3 py-1 text-xs font-medium ring-1 ring-[#fff]/20 sm:text-sm"
            >
              <span aria-hidden="true" className={`size-2 rounded-full ${DOTS[chip.tone]}`} />
              {chip.text}
            </li>
          ))}
        </ul>
      )}
      {actions.length > 0 && (
        // En el celular los botones van en una sola fila que se desliza de lado, para que el saludo no ocupe toda la pantalla.
        <div className="relative -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {actions.map((a, i) => (
            <Link
              key={a.href}
              href={a.href}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                i === 0 && highlightFirst
                  ? "bg-[#fff] text-brand-600 shadow-sm hover:bg-[#fff]/90"
                  : "bg-[#fff]/15 text-[#fff] ring-1 ring-[#fff]/25 hover:bg-[#fff]/25"
              }`}
            >
              <Icon name={a.icon} className="size-4" />
              {a.label}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/** Título pequeño de cada bloque bajo el banner («Tu día», «Mis clases»…). */
export function HomeSectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-sm font-semibold uppercase tracking-wide text-slate-500">
      {children}
    </h2>
  );
}
