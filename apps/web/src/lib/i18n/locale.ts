import type { Role } from "@escolar/shared";

/** Cookie con el idioma elegido (en la pantalla de entrada o en «Mi cuenta»). */
export const LANG_COOKIE = "conecta-idioma";

export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Cada idioma escrito en sí mismo, para el selector. */
export const LOCALE_NAMES: Record<Locale, string> = { es: "Español", en: "English" };

/** Para fechas y números con Intl. */
export const INTL_LOCALE: Record<Locale, string> = { es: "es-HN", en: "en-US" };

export const parseLocale = (value: string | null | undefined): Locale => (value === "en" ? "en" : "es");

/**
 * Cargos cuyas pantallas ya están en inglés: familias y alumnos (centros bilingües, familias de las
 * Islas de la Bahía). El personal sigue en español aunque haya elegido inglés en la pantalla de entrada.
 */
export const TRANSLATED_ROLES: readonly Role[] = ["padre", "estudiante"];

export const localeForRole = (role: Role, locale: Locale): Locale =>
  TRANSLATED_ROLES.includes(role) ? locale : "es";
