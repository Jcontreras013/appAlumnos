import type { Locale } from "./locale";
import { account } from "./messages/account";
import { auth } from "./messages/auth";
import { family } from "./messages/family";
import { inquiries } from "./messages/inquiries";
import { library } from "./messages/library";
import { pay } from "./messages/pay";
import { settings } from "./messages/settings";
import { shell } from "./messages/shell";

/** Todos los textos traducidos, por parte de la plataforma. */
const MESSAGES = { auth, shell, family, pay, account, inquiries, library, settings };

export type Messages = { [K in keyof typeof MESSAGES]: (typeof MESSAGES)[K]["es"] };

const BY_LOCALE = Object.fromEntries(
  (["es", "en"] as const).map((locale) => [
    locale,
    Object.fromEntries(Object.entries(MESSAGES).map(([key, value]) => [key, value[locale]])),
  ]),
) as Record<Locale, Messages>;

export function messagesFor(locale: Locale): Messages {
  return BY_LOCALE[locale];
}

export * from "./format";
export * from "./locale";
