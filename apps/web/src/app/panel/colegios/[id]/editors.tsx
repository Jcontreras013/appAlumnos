"use client";

import type { PlatformSchoolContactDto } from "@escolar/shared";
import { useActionState, useRef } from "react";
import { Field, FormAlert, SubmitButton, TextAreaField } from "@/components/form-controls";
import { InlineEditor } from "@/components/inline-editor";
import { initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import { addNoteAction, saveContactAction } from "./actions";

export function ContactEditor({
  schoolId,
  schoolName,
  contact,
}: {
  schoolId: string;
  schoolName: string;
  contact: PlatformSchoolContactDto | null;
}) {
  const value = (state: { values?: Record<string, string> }, key: keyof PlatformSchoolContactDto) =>
    state.values?.[key] ?? contact?.[key] ?? "";
  return (
    <InlineEditor
      id={schoolId}
      what={`el contacto de ${schoolName}`}
      trigger={contact ? "Cambiar" : "Agregar contacto"}
      update={saveContactAction}
      fields={(state, idPrefix) => (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            A quién le escribimos por los cobros. Puede ser otra persona que la que dirige en CONECTA. El
            colegio no ve estos datos.
          </p>
          <Field
            idPrefix={idPrefix}
            name="contactName"
            label="Nombre"
            placeholder="Lic. María Bodden"
            state={state}
            defaultValue={value(state, "contactName")}
            autoFocus
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              idPrefix={idPrefix}
              name="contactPhone"
              label="WhatsApp"
              inputMode="tel"
              placeholder="9988-7766"
              state={state}
              defaultValue={value(state, "contactPhone")}
            />
            <Field
              idPrefix={idPrefix}
              name="city"
              label="Ciudad"
              placeholder="Roatán"
              state={state}
              defaultValue={value(state, "city")}
            />
          </div>
          <Field
            idPrefix={idPrefix}
            name="contactEmail"
            label="Correo"
            type="email"
            placeholder="direccion@colegio.edu.hn"
            state={state}
            defaultValue={value(state, "contactEmail")}
          />
        </div>
      )}
    />
  );
}

export function NoteForm({ schoolId }: { schoolId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(
    toastOnSuccess(async (prev: typeof initialFormState, formData: FormData) => {
      const result = await addNoteAction(prev, formData);
      if (result.ok) form.current?.reset();
      return result;
    }),
    initialFormState,
  );
  return (
    <form ref={form} action={action} className="space-y-3">
      <input type="hidden" name="id" value={schoolId} />
      <FormAlert state={state} />
      <TextAreaField
        idPrefix="nota"
        name="body"
        label="Nueva nota"
        placeholder="Llamé a la directora: paga la otra semana."
        maxLength={2000}
        rows={3}
        state={state}
        required
      />
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">Guardar nota</SubmitButton>
      </div>
    </form>
  );
}
