"use client";

import {
  INQUIRY_KIND_LABELS,
  INQUIRY_KINDS,
  INQUIRY_REPLY_DAYS,
  INQUIRY_TO_DIRECTION,
  INQUIRY_TOPIC_LABELS,
  INQUIRY_TOPICS,
  type InquiryTargetsDto,
} from "@escolar/shared";
import { useActionState, useEffect, useState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import { askInquiryAction, cancelInquiryAction, markInquiriesSeenAction } from "./actions";

/** Nueva consulta: a qué maestro de cuál hijo (o a la dirección), pregunta o cita, tema y el texto. */
export function NewInquiryForm({ targets }: { targets: InquiryTargetsDto[] }) {
  const [state, action] = useActionState(askInquiryAction, initialFormState);
  const v = state.ok ? undefined : state.values;
  const [studentId, setStudentId] = useState(v?.studentId ?? targets[0]?.studentId ?? "");
  const child = targets.find((t) => t.studentId === studentId);
  const recipients = [
    ...(child?.teachers ?? []),
    { value: INQUIRY_TO_DIRECTION, label: "Dirección del centro" },
  ];
  return (
    <form action={action} className="space-y-3" noValidate key={state.ok ? state.message : "consulta"}>
      <FormAlert state={state} />
      {targets.length > 1 ? (
        <SelectField
          name="studentId"
          label="Sobre"
          options={targets.map((t) => ({
            value: t.studentId,
            label: t.sectionLabel ? `${t.studentName} (${t.sectionLabel})` : t.studentName,
          }))}
          defaultValue={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          state={state}
        />
      ) : (
        <input type="hidden" name="studentId" value={studentId} />
      )}
      <SelectField
        key={studentId}
        name="to"
        label="Para"
        options={recipients}
        placeholder="Elige al maestro o la dirección"
        defaultValue={v?.studentId === studentId ? v?.to : undefined}
        state={state}
      />
      <fieldset>
        <legend className="label">Es</legend>
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          {INQUIRY_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input
                type="radio"
                name="kind"
                value={k}
                defaultChecked={(v?.kind ?? "pregunta") === k}
                className="size-4 accent-brand-600"
              />
              {INQUIRY_KIND_LABELS[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <SelectField
        name="topic"
        label="Tema"
        options={INQUIRY_TOPICS.map((t) => ({ value: t, label: INQUIRY_TOPIC_LABELS[t] }))}
        defaultValue={v?.topic ?? "notas"}
        state={state}
      />
      <TextAreaField
        name="body"
        label="Tu consulta"
        rows={5}
        maxLength={1500}
        placeholder="Escribe tu pregunta. Si pides una cita, di qué días y horas te quedan bien."
        defaultValue={v?.body}
        state={state}
      />
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Te responden en un máximo de {INQUIRY_REPLY_DAYS} días hábiles. Para algo urgente, llama al centro.
      </p>
      <SubmitButton pendingText="Enviando…">Enviar</SubmitButton>
    </form>
  );
}

export function CancelInquiryForm({ id, kind }: { id: string; kind: "pregunta" | "cita" }) {
  const [state, action] = useActionState(toastOnSuccess(cancelInquiryAction), initialFormState);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-red-700">
        {kind === "cita" ? "Cancelar la cita" : "Cancelar la consulta"}
      </summary>
      <form action={action} className="mt-2 space-y-2">
        <FormAlert state={state} />
        <input type="hidden" name="id" value={id} />
        <Field
          name="reason"
          label="Motivo (opcional)"
          idPrefix={`cancelar-${id}`}
          maxLength={300}
          placeholder="Me surgió un compromiso"
          state={state}
        />
        <button type="submit" className="btn-secondary text-red-700">
          Sí, cancelar
        </button>
      </form>
    </details>
  );
}

/** Al abrir la página, las respuestas nuevas dejan de contar en el menú (se siguen viendo marcadas). */
export function MarkSeen() {
  useEffect(() => {
    void markInquiriesSeenAction();
  }, []);
  return null;
}
