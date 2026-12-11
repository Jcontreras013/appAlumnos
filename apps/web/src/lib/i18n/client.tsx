"use client";

import { createContext, type ReactNode, useContext } from "react";
import { type Locale, type Messages, messagesFor } from ".";

const LocaleContext = createContext<Locale>("es");

/** El layout dice en qué idioma va lo que está adentro (el panel lo ajusta según el cargo). */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useT(): Messages {
  return messagesFor(useContext(LocaleContext));
}
