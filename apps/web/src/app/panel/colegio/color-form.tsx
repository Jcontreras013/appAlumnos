"use client";

import {
  BRAND_COLOR_KEYS,
  BRAND_COLORS,
  type BrandColor,
  DEFAULT_BRAND_COLOR,
  isBrandColor,
} from "@escolar/shared";
import { useActionState, useEffect, useState } from "react";
import { FormAlert, SubmitButton } from "@/components/form-controls";
import { paintBrandColor } from "@/lib/brand-color";
import { initialFormState } from "@/lib/form-state";
import { setBrandColorAction } from "./actions";

/**
 * La dirección elige el color del colegio. Al tocar un color, la página se pinta con él para verlo
 * antes de guardar; si sale sin guardar, vuelve al color que tenía.
 */
export function BrandColorForm({ current }: { current: string | null }) {
  const [state, action] = useActionState(setBrandColorAction, initialFormState);
  const saved: BrandColor = isBrandColor(current) ? current : DEFAULT_BRAND_COLOR;
  const [picked, setPicked] = useState<BrandColor>(saved);
  useEffect(() => paintBrandColor(picked), [picked]);

  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <fieldset>
        <legend className="label">Color de los botones, el menú y los enlaces</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BRAND_COLOR_KEYS.map((key) => {
            const { label, shades } = BRAND_COLORS[key];
            return (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5 text-sm transition hover:border-slate-300 has-[:checked]:border-slate-900 has-[:checked]:ring-2 has-[:checked]:ring-slate-900/10"
              >
                <input
                  type="radio"
                  name="color"
                  value={key}
                  // Sin «checked» fijo: al terminar de guardar, el formulario se reinicia y debe quedar
                  // marcado el color guardado (que ya llega como `current`).
                  defaultChecked={saved === key}
                  onChange={() => setPicked(key)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 overflow-hidden rounded-full ring-1 ring-black/10"
                >
                  <span className="w-1/2" style={{ background: shades["600"] }} />
                  <span className="w-1/2" style={{ background: shades["100"] }} />
                </span>
                <span className="min-w-0 font-medium text-slate-800">{label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Así se ve</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="btn-primary pointer-events-none">Guardar asistencia</span>
          <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800">
            Matemáticas
          </span>
          <span className="text-sm font-semibold text-brand-700 underline underline-offset-2">
            Ver boleta
          </span>
        </div>
      </div>

      <SubmitButton pendingText="Guardando…">Guardar color</SubmitButton>
    </form>
  );
}
