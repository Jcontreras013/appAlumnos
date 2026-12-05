"use client";

import { type InquiryDto, MEETING_PLACE_LABELS, MEETING_PLACES } from "@escolar/shared";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import { answerInquiryAction, forwardInquiryAction } from "./actions";

/** Responder una consulta. En un pedido de cita, los datos de la cita van abiertos. */
export function AnswerForm({ q, today, maxDay }: { q: InquiryDto; today: string; maxDay: string }) {
  const [state, action] = useActionState(toastOnSuccess(answerInquiryAction), initialFormState);
  const p = `responder-${q.id}`;
  const v = state.ok ? undefined : state.values;
  const meetingOpen = q.kind === "cita" || Boolean(v?.meetingDate || v?.meetingTime || v?.meetingPlace);
  return (
    <form action={action} className="space-y-3 border-t border-slate-100 pt-3" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="id" value={q.id} />
      <TextAreaField
        name="answer"
        label="Tu respuesta"
        idPrefix={p}
        rows={3}
        maxLength={1500}
        placeholder={q.kind === "cita" ? "La espero en el aula 3." : "Escribe la respuesta para la familia."}
        state={state}
      />
      <details open={meetingOpen} className="rounded-lg bg-slate-50 px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">
          {q.kind === "cita" ? "Datos de la cita" : "Poner una cita (opcional)"}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field
            name="meetingDate"
            label="Día"
            type="date"
            min={today}
            max={maxDay}
            idPrefix={p}
            state={state}
          />
          <Field name="meetingTime" label="Hora" type="time" idPrefix={p} state={state} />
          <SelectField
            name="meetingPlace"
            label="Dónde"
            idPrefix={p}
            options={MEETING_PLACES.map((m) => ({ value: m, label: MEETING_PLACE_LABELS[m] }))}
            placeholder="Elige"
            state={state}
          />
        </div>
        {q.kind === "cita" && (
          <p className="mt-2 text-xs text-slate-500">
            Si no puedes darla, deja la cita vacía y explícale a la familia en la respuesta.
          </p>
        )}
      </details>
      <SubmitButton pendingText="Enviando…">Enviar respuesta</SubmitButton>
    </form>
  );
}

/** El maestro se la pasa a la dirección (con una nota para la dirección, que la familia no ve). */
export function ForwardForm({ id }: { id: string }) {
  const [state, action] = useActionState(toastOnSuccess(forwardInquiryAction), initialFormState);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-900">
        Pasarla a la dirección
      </summary>
      <form action={action} className="mt-2 space-y-2">
        <FormAlert state={state} />
        <input type="hidden" name="id" value={id} />
        <Field
          name="note"
          label="Nota para la dirección (la familia no la ve)"
          idPrefix={`pasar-${id}`}
          maxLength={500}
          state={state}
        />
        <button type="submit" className="btn-secondary">
          Pasar a la dirección
        </button>
      </form>
    </details>
  );
}
