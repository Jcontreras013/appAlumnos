"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { THEME_COOKIE, THEME_LABELS, THEMES, type Theme } from "@/lib/theme";

/** Cambia el tema al momento (sin recargar) y lo recuerda en este navegador por un año. */
export function applyTheme(theme: Theme) {
  document.getElementById("panel-raiz")?.setAttribute("data-tema", theme);
  // biome-ignore lint/suspicious/noDocumentCookie: preferencia de pantalla, sin datos personales
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}

const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** ¿Se ve oscuro ahora? (con «sistema», según el teléfono o la computadora). */
function useDarkNow(theme: Theme) {
  const [dark, setDark] = useState(theme === "oscuro");
  useEffect(() => {
    if (theme !== "sistema") {
      setDark(theme === "oscuro");
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [theme]);
  return dark;
}

/** Botón del encabezado: pasa de claro a oscuro y al revés. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState(initial);
  const dark = useDarkNow(theme);
  function toggle() {
    const next: Theme = dark ? "claro" : "oscuro";
    // Si con el cambio queda igual que el sistema, se vuelve a «sistema» (sigue al teléfono).
    const value: Theme = (next === "oscuro") === prefersDark() ? "sistema" : next;
    applyTheme(value);
    setTheme(value);
  }
  const label = dark ? "Usar el modo claro" : "Usar el modo oscuro";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="grid size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 print:hidden"
    >
      <Icon name={dark ? "sun" : "moon"} className="size-5" />
    </button>
  );
}

/** En «Mi cuenta»: las tres opciones. */
export function ThemePicker({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState(initial);
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">Tema</legend>
      {THEMES.map((t) => (
        <label key={t} className="flex cursor-pointer items-center gap-3 text-sm text-slate-700">
          <input
            type="radio"
            name="tema"
            value={t}
            checked={theme === t}
            onChange={() => {
              applyTheme(t);
              setTheme(t);
            }}
            className="size-4 accent-brand-600"
          />
          {THEME_LABELS[t]}
        </label>
      ))}
    </fieldset>
  );
}
