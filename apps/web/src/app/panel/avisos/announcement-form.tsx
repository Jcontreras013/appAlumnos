"use client";

import { ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_AUDIENCES } from "@escolar/shared";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { publishAnnouncementAction } from "./actions";

/**
 * Nuevo aviso. La oficina elige para quién; el maestro solo escribe a las familias de una de sus
 * secciones. Cualquiera puede pedir que las familias confirmen «Enterado».
 */
export function AnnouncementForm({
  sections,
  teacher = false,
}: {
  sections: Array<{ value: string; label: string }>;
  teacher?: boolean;
}) {
  const [state, action] = useActionState(publishAnnouncementAction, initialFormState);
  const v = state.ok ? undefined : state.values;
  return (
    <form action={action} className="space-y-3" noValidate key={state.ok ? state.message : "aviso"}>
      <FormAlert state={state} />
      <Field
        name="title"
        label="Título"
        required
        placeholder={teacher ? "Traer materiales el lunes" : "Reunión de padres"}
        state={state}
      />
      <TextAreaField
        name="body"
        label="Aviso"
        rows={5}
        placeholder="Qué, cuándo y dónde."
        defaultValue={v?.body}
        state={state}
      />
      {teacher ? (
        <>
          <input type="hidden" name="audience" value="familias" />
          <SelectField
            name="sectionId"
            label="Para las familias de"
            options={sections}
            placeholder="Elige la sección"
            defaultValue={v?.sectionId ?? (sections.length === 1 ? sections[0]?.value : undefined)}
            state={state}
          />
        </>
      ) : (
        <>
          <SelectField
            name="audience"
            label="Para"
            options={ANNOUNCEMENT_AUDIENCES.map((a) => ({
              value: a,
              label: ANNOUNCEMENT_AUDIENCE_LABELS[a],
            }))}
            defaultValue={v?.audience ?? "todos"}
            state={state}
          />
          <SelectField
            name="sectionId"
            label="Sección"
            options={sections}
            placeholder="Todo el centro"
            defaultValue={v?.sectionId}
            state={state}
          />
        </>
      )}
      <Field name="expiresOn" label="Se muestra hasta" type="date" hint="Vacío: 30 días." state={state} />
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          name="requiresAck"
          defaultChecked={v?.requiresAck === "on"}
          className="mt-0.5 size-4 rounded border-slate-300"
        />
        <span>
          Pedir que las familias confirmen «Enterado»
          <span className="block text-xs text-slate-500">Verás quién lo confirmó y a quién le falta.</span>
        </span>
      </label>
      {state.fields?.requiresAck && <p className="text-xs text-red-600">{state.fields.requiresAck}</p>}
      <SubmitButton pendingText="Publicando…">Publicar aviso</SubmitButton>
    </form>
  );
}
