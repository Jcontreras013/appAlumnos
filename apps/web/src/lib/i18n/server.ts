import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { getSession } from "@/lib/dal";
import { LANG_COOKIE, type Locale, localeForRole, type Messages, messagesFor, parseLocale } from ".";

/** El idioma que eligió esta persona en este dispositivo (pantallas sin sesión). */
export const getLocale = cache(async (): Promise<Locale> => {
  const jar = await cookies();
  return parseLocale(jar.get(LANG_COOKIE)?.value);
});

/** En el panel: el idioma elegido si su cargo ya está traducido; si no, español. */
export const getPanelLocale = cache(async (): Promise<Locale> => {
  const [{ user }, locale] = await Promise.all([getSession(), getLocale()]);
  return localeForRole(user.role, locale);
});

export async function getT(): Promise<Messages> {
  return messagesFor(await getLocale());
}

export async function getPanelT(): Promise<Messages> {
  return messagesFor(await getPanelLocale());
}
