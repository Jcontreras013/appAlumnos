"use client";

import { BRAND_COLOR_KEYS, BRAND_COLORS, LOGO_MAX_BYTES, type ShiftDto } from "@escolar/shared";
import { useActionState } from "react";
import { UploadBox } from "@/app/panel/aula/[id]/class-editor";
import { FormAlert, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { removeShiftLogoAction, setShiftBrandAction } from "./actions";

/** Logo y color de una jornada: lo que ven las familias en sus documentos (boletas, constancias). */
export function ShiftIdentity({ shift }: { shift: ShiftDto }) {
  const [state, action] = useActionState(setShiftBrandAction, initialFormState);
  const current = shift.brandColor && shift.brandColor in BRAND_COLORS ? shift.brandColor : "";
  return (
    <div className="card space-y-4 p-4">
      <div className="flex items-center gap-3">
        {shift.logoVersion ? (
          // biome-ignore lint/performance/noImgElement: imagen privada servida por el BFF (requiere sesión)
          <img
            src={`/panel/jornadas/logo/${shift.id}?v=${shift.logoVersion}`}
            alt={`Logo de la jornada ${shift.name}`}
            className="size-16 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
          />
        ) : (
          <span
            className="grid size-16 shrink-0 place-items-center rounded-lg text-xs text-white"
            style={{
              backgroundColor: current
                ? BRAND_COLORS[current as keyof typeof BRAND_COLORS].shades[600]
                : undefined,
            }}
          >
            {shift.name.slice(0, 2).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{shift.name}</p>
          <p className="text-xs text-slate-500">
            {shift.logoVersion ? "Con logo propio" : "Usa el logo del colegio"} ·{" "}
            {current
              ? `Color ${BRAND_COLORS[current as keyof typeof BRAND_COLORS].label.toLowerCase()}`
              : "Color del colegio"}
          </p>
        </div>
      </div>

      <form action={action} className="space-y-3" noValidate>
        <input type="hidden" name="id" value={shift.id} />
        <FormAlert state={state} />
        <div>
          <label htmlFor={`color-${shift.id}`} className="label">
            Color
          </label>
          <select id={`color-${shift.id}`} name="color" defaultValue={current} className="input">
            <option value="">El del colegio</option>
            {BRAND_COLOR_KEYS.map((key) => (
              <option key={key} value={key}>
                {BRAND_COLORS[key].label}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton pendingText="Guardando…">Guardar color</SubmitButton>
      </form>

      <UploadBox
        url={`/api/jornadas/${shift.id}/logo`}
        max={LOGO_MAX_BYTES}
        label={shift.logoVersion ? "Cambiar logo" : "Subir logo"}
        keepImages
      />
      {shift.logoVersion && (
        <form action={removeShiftLogoAction}>
          <input type="hidden" name="id" value={shift.id} />
          <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-red-700">
            Quitar logo (usar el del colegio)
          </button>
        </form>
      )}
    </div>
  );
}
