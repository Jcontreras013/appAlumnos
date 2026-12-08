"use client";

import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_RESPONSE_LABELS,
  ANNOUNCEMENT_RESPONSES,
  type AnnouncementResponse,
} from "@escolar/shared";
import Link from "next/link";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { publishAnnouncementAction } from "./actions";

/** Aviso para la familia de un alumno (desde «Avisar a la familia» o «Pedir cita»). */
export interface AnnouncementPreset {
  studentId: string;
  studentName: string;
  title?: string;
  body?: string;
  response?: AnnouncementResponse;
}

/**
 * Nuevo aviso. La oficina elige para quién; el maestro solo escribe a las familias de una de sus
 * secciones o de uno de sus alumnos. Cualquiera puede pedir que las familias respondan: «Enterado»,
 * autorizo / no autorizo, o si asisten.
 */
export function AnnouncementForm({
  sections,
  teacher = false,
  preset,
}: {
  sections: Array<{ value: string; label: string }>;
  teacher?: boolean;
  preset?: AnnouncementPreset;
}) {
  const [state, action] = useActionState(publishAnnouncementAction, initialFormState);
  const v = state.ok ? undefined : state.values;
  // Después de enviar el aviso de una sola familia, el formulario vuelve a ser el general.
  const forStudent = preset && !state.ok ? preset : undefined;
  return (
    <form action={action} className="space-y-3" noValidate key={state.ok ? state.message : "aviso"}>
      <FormAlert state={state} />
      <Field
        name="title"
        label="Título"
        required
        placeholder={teacher ? "Traer materiales el lunes" : "Reunión de padres"}
        defaultValue={v?.title ?? forStudent?.title}
        state={state}
      />
      <TextAreaField
        name="body"
        label="Aviso"
        rows={5}
        placeholder="Qué, cuándo y dónde."
        defaultValue={v?.body ?? forStudent?.body}
        state={state}
      />
      {forStudent ? (
        <div className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
          <input type="hidden" name="studentId" value={forStudent.studentId} />
          <input type="hidden" name="audience" value="familias" />
          Solo para la familia de <strong>{forStudent.studentName}</strong>.{" "}
          <Link href="/panel/avisos" className="font-semibold text-brand-700 hover:underline">
            Escribir a todos
          </Link>
        </div>
      ) : teacher ? (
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
      <SelectField
        name="response"
        label="Respuesta de las familias"
        options={ANNOUNCEMENT_RESPONSES.map((r) => ({
          value: r,
          label: ANNOUNCEMENT_RESPONSE_LABELS[r].option,
        }))}
        placeholder="No pedir respuesta"
        defaultValue={v?.response ?? forStudent?.response}
        state={state}
      />
      <p className="-mt-2 text-xs text-slate-500">
        Verás cuántas respondieron, qué dijeron y a quién le falta. Solo para avisos a las familias.
      </p>
      {state.fields?.requiresAck && <p className="text-xs text-red-600">{state.fields.requiresAck}</p>}
      <SubmitButton pendingText="Publicando…">Publicar aviso</SubmitButton>
    </form>
  );
}
