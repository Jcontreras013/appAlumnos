"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { THEME_COOKIE, THEMES, type Theme } from "@/lib/theme";

/** Cambia el tema al momento (sin recargar) y lo recuerda en este navegador por un año. */
export function applyTheme(theme: Theme) {
  document.getElementById("panel-raiz")?.setAttribute("data-tema", theme);
  // biome-ignore lint/suspicious/noDocumentCookie: preferencia de pantalla, sin datos personales
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}

/** En «Mi cuenta» → «Apariencia»: las tres opciones. */
export function ThemePicker({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState(initial);
  const t = useT().shell;
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">{t.theme}</legend>
      {THEMES.map((option) => (
        <label key={option} className="flex cursor-pointer items-center gap-3 text-sm text-slate-700">
          <input
            type="radio"
            name="tema"
            value={option}
            checked={theme === option}
            onChange={() => {
              applyTheme(option);
              setTheme(option);
            }}
            className="size-4 accent-brand-600"
          />
          {t.themes[option]}
        </label>
      ))}
    </fieldset>
  );
}
