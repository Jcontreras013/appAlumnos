"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { translateKnown } from "@/lib/i18n/known-texts";
import { TOAST_EVENT, type ToastDetail } from "@/lib/toast";

interface Item extends ToastDetail {
  id: number;
  leaving: boolean;
}

/** Tiempo en pantalla: los errores se quedan un poco más para poder leerlos. */
const DURATION = { ok: 3500, info: 4500, error: 6500 } as const;
const MAX = 3;

/**
 * Muestra los avisos de `toast()`: abajo al centro (encima de la barra de abajo en el celular), se van
 * solos o con la ✕, y el lector de pantalla los anuncia.
 */
export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(0);
  const texts = useT().shell;
  const locale = useLocale();

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    const onToast = (e: Event) => {
      const { message, kind } = (e as CustomEvent<ToastDetail>).detail;
      const id = ++next.current;
      setItems((list) =>
        [...list.filter((t) => t.message !== message), { id, message, kind, leaving: false }].slice(-MAX),
      );
      later(
        () => setItems((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t))),
        DURATION[kind],
      );
      later(() => setItems((list) => list.filter((t) => t.id !== id)), DURATION[kind] + 250);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      for (const t of timers) clearTimeout(t);
    };
  }, []);

  const close = (id: number) => setItems((list) => list.filter((t) => t.id !== id));

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 print:hidden"
    >
      {items.map((t) => (
        <div
          key={t.id}
          role={t.kind === "error" ? "alert" : "status"}
          className={`toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ring-1 ${
            t.leaving ? "toast--saliendo" : ""
          } ${
            t.kind === "error"
              ? "bg-red-600 text-white ring-red-700/20"
              : t.kind === "info"
                ? "bg-slate-900 text-slate-50 ring-black/10"
                : "bg-brand-700 text-white ring-black/10"
          }`}
        >
          <span aria-hidden="true" className="mt-px text-base leading-none">
            {t.kind === "error" ? "!" : t.kind === "info" ? "i" : "✓"}
          </span>
          <p className="min-w-0 flex-1 leading-snug">{translateKnown(locale, t.message)}</p>
          <button
            type="button"
            onClick={() => close(t.id)}
            className="-my-1 -mr-2 rounded-md px-2 py-1 text-slate-50/70 hover:bg-slate-50/10 hover:text-slate-50"
            aria-label={texts.closeToast}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
