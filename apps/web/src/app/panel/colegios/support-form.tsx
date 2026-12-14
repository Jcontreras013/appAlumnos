"use client";

import { SUPPORT_SESSION_MINUTES } from "@escolar/shared";
import { useActionState } from "react";
import { FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { startSupportAction } from "./actions";

/** Entrar a un centro en modo soporte: con los permisos de la dirección, por tiempo limitado. */
export function SupportForm({
  schools,
  selected,
}: {
  schools: Array<{ value: string; label: string }>;
  selected?: string;
}) {
  const [state, action] = useActionState(startSupportAction, initialFormState);
  const hours = SUPPORT_SESSION_MINUTES / 60;

  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <SelectField
        name="schoolId"
        label="Centro"
        placeholder="Elige el centro"
        options={schools}
        defaultValue={selected}
        idPrefix="soporte"
        required
        state={state}
      />
      <TextAreaField
        name="reason"
        label="Motivo"
        placeholder="Ej.: Dejar lista la estructura y cargar los alumnos"
        hint="Queda en la bitácora del centro."
        idPrefix="soporte"
        maxLength={300}
        required
        state={state}
      />
      <p className="text-xs text-slate-500">
        Trabajas con los permisos de la dirección durante {hours} horas. Todo lo que hagas queda en la
        bitácora del centro con tu nombre, marcado como soporte. No apareces en su personal ni recibes sus
        avisos, y los mensajes no están disponibles.
      </p>
      {state.ok ? (
        <p className="text-sm font-medium text-brand-700">Entrando al centro…</p>
      ) : (
        <SubmitButton pendingText="Entrando…">Entrar como soporte</SubmitButton>
      )}
    </form>
  );
}
