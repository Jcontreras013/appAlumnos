"use client";

import { todayInHonduras } from "@escolar/shared";
import { useActionState, useState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import { receiveTransferAction, rejectTransferAction, sendTransferAction } from "./actions";

type Option = { value: string; label: string };

/** Valor de la lista para «otro centro que no usa CONECTA» (el mismo que espera la acción). */
const OTHER_SCHOOL = "otro";

// Estos formularios desaparecen al terminar (cambia la ficha o se va la tarjeta): el aviso sale igual.
const sendWithToast = toastOnSuccess(sendTransferAction);
const rejectWithToast = toastOnSuccess(rejectTransferAction);

export function SendTransferForm({ studentId, schools }: { studentId: string; schools: Option[] }) {
  const [state, action] = useActionState(sendWithToast, initialFormState);
  const [choice, setChoice] = useState(state.values?.toSchoolId ?? "");
  if (state.ok) return <FormAlert state={state} />;
  const external = choice === OTHER_SCHOOL;
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="studentId" value={studentId} />
      <FormAlert state={state} />
      <SelectField
        name="toSchoolId"
        label="Centro al que se traslada"
        options={[...schools, { value: OTHER_SCHOOL, label: "Otro centro (no usa CONECTA)" }]}
        placeholder="Elige…"
        onChange={(e) => setChoice(e.target.value)}
        state={state}
      />
      {external && (
        <Field
          name="externalSchoolName"
          label="Nombre del centro"
          placeholder="Por ejemplo: Instituto San José, Choluteca"
          maxLength={150}
          state={state}
        />
      )}
      <Field
        name="date"
        label="Fecha del traslado"
        type="date"
        max={todayInHonduras()}
        defaultValue={state.values?.date ?? todayInHonduras()}
        state={state}
      />
      <TextAreaField name="notes" label="Observaciones (opcional)" rows={2} state={state} />
      <p className="text-xs text-slate-500">
        {external
          ? "Se retira su matrícula aquí y queda lista la constancia de traslado con sus notas y asistencia del año, para que la familia la lleve al nuevo centro."
          : "Se retira su matrícula aquí y el otro centro recibe una copia de sus datos, responsables y notas del año. Si no lo recibe, el alumno vuelve a su sección."}
      </p>
      <SubmitButton pendingText="Registrando…">Registrar traslado</SubmitButton>
    </form>
  );
}

export function ReceiveTransferForm({ id, sections }: { id: string; sections: Option[] }) {
  const [state, action] = useActionState(receiveTransferAction, initialFormState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="min-w-48">
        <SelectField
          idPrefix={`recibir-${id}`}
          name="sectionId"
          label="Matricular en"
          options={sections}
          placeholder="Elige la sección…"
          state={state}
        />
      </div>
      <SubmitButton pendingText="Recibiendo…">Recibir</SubmitButton>
      <div className="w-full">
        <FormAlert state={state} />
      </div>
    </form>
  );
}

/** No recibirlo (le llegó por error, no hay cupo…): el motivo lo ve el centro de origen. */
export function RejectTransferForm({ id, fromSchoolName }: { id: string; fromSchoolName: string }) {
  const [state, action] = useActionState(rejectWithToast, initialFormState);
  if (state.ok) return <FormAlert state={state} />;
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="id" value={id} />
      <FormAlert state={state} />
      <Field
        idPrefix={`rechazar-${id}`}
        name="reason"
        label={`¿Por qué no se recibe? (lo verá ${fromSchoolName})`}
        placeholder="Por ejemplo: no tenemos cupo en ese grado"
        maxLength={300}
        state={state}
      />
      <button type="submit" className="btn-secondary text-red-700">
        No recibir
      </button>
    </form>
  );
}
