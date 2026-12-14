"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/form-state";
import { useLocale } from "@/lib/i18n/client";
import { translateKnown } from "@/lib/i18n/known-texts";
import { toast } from "@/lib/toast";

/** Los errores de los servicios y de las validaciones llegan en español: se traducen los conocidos. */
function useKnown() {
  const locale = useLocale();
  return (text: string | undefined) => (text ? translateKnown(locale, text) : text);
}

export function SubmitButton({ children, pendingText }: { children: ReactNode; pendingText: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn-primary w-full sm:w-auto" disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

export function Field({
  name,
  label,
  state,
  hint,
  idPrefix = "campo",
  ...input
}: {
  name: string;
  label: string;
  state: FormState;
  hint?: string;
  /** Para que dos formularios en la misma página no repitan ids (por ejemplo, editar en línea). */
  idPrefix?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const error = useKnown()(state.fields?.[name]);
  const id = `${idPrefix}-${name}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        name={name}
        className="input"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        defaultValue={state.values?.[name]}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

/** Los mensajes cortos de «listo» solo van en el aviso flotante; los largos también quedan en la página. */
const SHORT_MESSAGE = 90;

/**
 * Resultado de un formulario. Lo bueno sale en un aviso flotante que se va solo (en el celular el
 * mensaje de arriba a veces no se ve); los errores quedan además en el formulario, junto a lo que hay
 * que corregir.
 */
export function FormAlert({ state: raw }: { state: FormState }) {
  const known = useKnown();
  const state = { ...raw, error: known(raw.error), message: known(raw.message) };
  // Algunos formularios pasan un objeto nuevo en cada render: el aviso sale solo cuando cambia el resultado.
  const last = useRef("");
  const key = state.error ? `e:${state.error}` : state.ok && state.message ? `o:${state.message}` : "";
  useEffect(() => {
    if (key === last.current) return;
    last.current = key;
    if (state.error) toast(state.error, "error");
    else if (state.ok && state.message) toast(state.message, "ok");
  }, [key, state.error, state.ok, state.message]);

  if (state.error) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {state.error}
      </div>
    );
  }
  if (state.ok && state.message && state.message.length > SHORT_MESSAGE) {
    return (
      <div className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-900">
        {state.message}
      </div>
    );
  }
  return null;
}

export function SelectField({
  name,
  label,
  state,
  options,
  placeholder,
  defaultValue,
  idPrefix = "campo",
  ...select
}: {
  name: string;
  label: string;
  state: FormState;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  idPrefix?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const error = useKnown()(state.fields?.[name]);
  const id = `${idPrefix}-${name}`;
  const value = state.values?.[name] ?? (defaultValue as string | undefined) ?? "";
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {/* La key vuelve a montar el select con el valor elegido cuando hay un error (React reinicia el form). */}
      <select
        key={value || "vacio"}
        id={id}
        name={name}
        className="input"
        defaultValue={value}
        aria-invalid={Boolean(error)}
        {...select}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function TextAreaField({
  name,
  label,
  state,
  hint,
  idPrefix = "campo",
  ...textarea
}: {
  name: string;
  label: string;
  state: FormState;
  hint?: string;
  idPrefix?: string;
} & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const error = useKnown()(state.fields?.[name]);
  const id = `${idPrefix}-${name}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        className="input min-h-20"
        aria-invalid={Boolean(error)}
        defaultValue={state.values?.[name]}
        {...textarea}
      />
      {error ? (
        <p className="mt-1 text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
