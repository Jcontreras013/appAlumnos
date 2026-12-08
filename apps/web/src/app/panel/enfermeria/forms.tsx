"use client";

import { BLOOD_TYPES, type HealthRecordDto, NURSE_OUTCOME_LABELS, NURSE_OUTCOMES } from "@escolar/shared";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import type { FormState } from "@/lib/form-state";
import { nurseVisitAction, saveHealthRecordAction } from "./actions";

/** Lo que la persona escribió (si hubo un error) o lo guardado. */
const savedOr = (state: FormState, name: string, saved: string | null | undefined) =>
  state.values?.[name] ?? saved ?? "";

export function HealthRecordForm({ record }: { record: HealthRecordDto }) {
  const [state, action] = useActionState(saveHealthRecordAction, {} as FormState);
  const text = (name: keyof HealthRecordDto) => savedOr(state, name, record[name] as string | null);
  return (
    <form action={action} className="space-y-4 p-4">
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={record.studentId} />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          name="bloodType"
          label="Tipo de sangre"
          state={state}
          defaultValue={text("bloodType")}
          placeholder="No se sabe"
          options={BLOOD_TYPES.map((t) => ({ value: t, label: t }))}
        />
        <Field name="insurance" label="Seguro médico" state={state} defaultValue={text("insurance")} />
        <Field name="doctor" label="Médico de la familia" state={state} defaultValue={text("doctor")} />
      </div>
      <TextAreaField
        name="allergies"
        label="Alergias"
        state={state}
        defaultValue={text("allergies")}
        hint="A medicamentos, alimentos, picaduras… Se resalta en la lista de enfermería."
        rows={2}
      />
      <TextAreaField
        name="conditions"
        label="Condiciones de salud"
        state={state}
        defaultValue={text("conditions")}
        hint="Asma, diabetes, epilepsia, lentes, alguna discapacidad…"
        rows={2}
      />
      <TextAreaField
        name="medications"
        label="Medicamentos que toma o que se le pueden dar"
        state={state}
        defaultValue={text("medications")}
        rows={2}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="emergencyName"
          label="En una emergencia, llamar a"
          state={state}
          defaultValue={text("emergencyName")}
          hint="Si no es su responsable principal"
        />
        <Field
          name="emergencyPhone"
          label="Teléfono de emergencia"
          state={state}
          defaultValue={text("emergencyPhone")}
          inputMode="tel"
        />
      </div>
      <TextAreaField name="notes" label="Otras notas" state={state} defaultValue={text("notes")} rows={2} />
      <SubmitButton pendingText="Guardando…">Guardar ficha</SubmitButton>
    </form>
  );
}

export function NurseVisitForm({ studentId }: { studentId: string }) {
  const [state, action] = useActionState(nurseVisitAction, {} as FormState);
  return (
    <form action={action} className="space-y-4 p-4">
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={studentId} />
      <Field
        name="reason"
        label="Motivo"
        state={state}
        placeholder="Dolor de cabeza, golpe en la rodilla…"
        required
      />
      <TextAreaField name="care" label="Qué se hizo" state={state} rows={2} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="medication" label="Medicamento que se le dio (si se le dio)" state={state} />
        <Field
          name="temperature"
          label="Temperatura (°C, opcional)"
          state={state}
          inputMode="decimal"
          placeholder="37.5"
        />
      </div>
      <SelectField
        name="outcome"
        label="Cómo terminó"
        state={state}
        defaultValue="regreso_a_clase"
        options={NURSE_OUTCOMES.map((o) => ({ value: o, label: NURSE_OUTCOME_LABELS[o] }))}
      />
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="notifyFamily" defaultChecked />
        Avisar a la familia en su teléfono
      </label>
      <SubmitButton pendingText="Guardando…">Anotar visita</SubmitButton>
    </form>
  );
}
