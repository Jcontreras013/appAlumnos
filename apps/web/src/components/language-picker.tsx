"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LANG_COOKIE, LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/client";

function saveLocale(locale: Locale) {
  // biome-ignore lint/suspicious/noDocumentCookie: preferencia de idioma, sin datos personales
  document.cookie = `${LANG_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = locale;
}

/**
 * «Español · English». Se recuerda en este dispositivo; la página se vuelve a pintar en el otro idioma.
 * `tone="dark"` sobre la franja de color de la pantalla de entrada.
 */
export function LanguagePicker({ tone = "light", label }: { tone?: "light" | "dark"; label: string }) {
  const current = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const base =
    tone === "dark"
      ? "text-white/80 hover:text-white aria-pressed:bg-white/20 aria-pressed:text-white"
      : "text-slate-600 hover:text-slate-900 aria-pressed:bg-brand-50 aria-pressed:text-brand-800";
  return (
    // biome-ignore lint/a11y/useSemanticElements: un grupo de dos botones, no un formulario.
    <div role="group" aria-label={label} className={`inline-flex gap-1 ${pending ? "opacity-60" : ""}`}>
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={current === locale}
          disabled={pending}
          onClick={() => {
            if (locale === current) return;
            saveLocale(locale);
            start(() => router.refresh());
          }}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${base}`}
        >
          {LOCALE_NAMES[locale]}
        </button>
      ))}
    </div>
  );
}
