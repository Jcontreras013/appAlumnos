"use client";

import {
  INQUIRY_KINDS,
  INQUIRY_REPLY_DAYS,
  INQUIRY_TO_DIRECTION,
  INQUIRY_TOPICS,
  type InquiryTargetsDto,
} from "@escolar/shared";
import { useActionState, useEffect, useState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { useT } from "@/lib/i18n/client";
import { toastOnSuccess } from "@/lib/toast";
import { askInquiryAction, cancelInquiryAction, markInquiriesSeenAction } from "./actions";

/** Nueva consulta: a qué maestro de cuál hijo (o a la dirección), pregunta o cita, tema y el texto. */
export function NewInquiryForm({ targets }: { targets: InquiryTargetsDto[] }) {
  const [state, action] = useActionState(askInquiryAction, initialFormState);
  const all = useT().inquiries;
  const t = all.form;
  const v = state.ok ? undefined : state.values;
  const [studentId, setStudentId] = useState(v?.studentId ?? targets[0]?.studentId ?? "");
  const child = targets.find((t) => t.studentId === studentId);
  const recipients = [...(child?.teachers ?? []), { value: INQUIRY_TO_DIRECTION, label: t.direction }];
  return (
    <form action={action} className="space-y-3" noValidate key={state.ok ? state.message : "consulta"}>
      <FormAlert state={state} />
      {targets.length > 1 ? (
        <SelectField
          name="studentId"
          label={t.about}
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
        label={t.to}
        options={recipients}
        placeholder={t.toPlaceholder}
        defaultValue={v?.studentId === studentId ? v?.to : undefined}
        state={state}
      />
      <fieldset>
        <legend className="label">{t.kind}</legend>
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
              {all.labels.kind[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <SelectField
        name="topic"
        label={t.topic}
        options={INQUIRY_TOPICS.map((topic) => ({ value: topic, label: all.labels.topic[topic] }))}
        defaultValue={v?.topic ?? "notas"}
        state={state}
      />
      <TextAreaField
        name="body"
        label={t.body}
        rows={5}
        maxLength={1500}
        placeholder={t.bodyPlaceholder}
        defaultValue={v?.body}
        state={state}
      />
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        {t.replyTime(INQUIRY_REPLY_DAYS)}
      </p>
      <SubmitButton pendingText={t.sending}>{t.send}</SubmitButton>
    </form>
  );
}

export function CancelInquiryForm({ id, kind }: { id: string; kind: "pregunta" | "cita" }) {
  const [state, action] = useActionState(toastOnSuccess(cancelInquiryAction), initialFormState);
  const t = useT().inquiries.cancel;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-red-700">
        {kind === "cita" ? t.meeting : t.inquiry}
      </summary>
      <form action={action} className="mt-2 space-y-2">
        <FormAlert state={state} />
        <input type="hidden" name="id" value={id} />
        <Field
          name="reason"
          label={t.reason}
          idPrefix={`cancelar-${id}`}
          maxLength={300}
          placeholder={t.reasonPlaceholder}
          state={state}
        />
        <button type="submit" className="btn-secondary text-red-700">
          {t.confirm}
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
