"use client";

import {
  COUNSELING_KIND_LABELS,
  COUNSELING_KINDS,
  type CounselingNoteDto,
  REFERRAL_STATUS_LABELS,
  REFERRAL_STATUSES,
  type ReferralDto,
} from "@escolar/shared";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import type { FormState } from "@/lib/form-state";
import { counselingNoteAction, referralUpdateAction } from "./actions";

export function CounselingNoteForm({
  studentId,
  today,
  note,
}: {
  studentId: string;
  today: string;
  /** Para corregir una nota propia. */
  note?: CounselingNoteDto;
}) {
  const [state, action] = useActionState(counselingNoteAction, {} as FormState);
  const prefix = note ? `nota-${note.id}` : "nota-nueva";
  const v = (name: string, saved: string | null | undefined) => state.values?.[name] ?? saved ?? "";
  return (
    <form action={action} className="space-y-4 p-4">
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={studentId} />
      {note && <input type="hidden" name="noteId" value={note.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="sessionDate"
          label="Fecha"
          type="date"
          state={state}
          idPrefix={prefix}
          max={today}
          defaultValue={v("sessionDate", note?.sessionDate ?? today)}
          required
        />
        <SelectField
          name="kind"
          label="Tipo de atención"
          state={state}
          idPrefix={prefix}
          defaultValue={note?.kind ?? "entrevista_alumno"}
          options={COUNSELING_KINDS.map((k) => ({ value: k, label: COUNSELING_KIND_LABELS[k] }))}
        />
      </div>
      <TextAreaField
        name="summary"
        label="Lo principal de la atención"
        state={state}
        idPrefix={prefix}
        defaultValue={v("summary", note?.summary)}
        rows={5}
        maxLength={5000}
        required
      />
      <TextAreaField
        name="agreements"
        label="Acuerdos (opcional)"
        state={state}
        idPrefix={prefix}
        defaultValue={v("agreements", note?.agreements)}
        rows={2}
      />
      <Field
        name="followUpOn"
        label="Próximo seguimiento (opcional)"
        type="date"
        state={state}
        idPrefix={prefix}
        min={today}
        defaultValue={v("followUpOn", note?.followUpOn)}
      />
      <SubmitButton pendingText="Guardando…">{note ? "Guardar corrección" : "Guardar nota"}</SubmitButton>
    </form>
  );
}

export function ReferralUpdateForm({ referral }: { referral: ReferralDto }) {
  const [state, action] = useActionState(referralUpdateAction, {} as FormState);
  const prefix = `derivacion-${referral.id}`;
  return (
    <form action={action} className="space-y-3 p-4">
      <FormAlert state={state} />
      <input type="hidden" name="id" value={referral.id} />
      <SelectField
        name="status"
        label="Estado"
        state={state}
        idPrefix={prefix}
        defaultValue={referral.status === "pendiente" ? "en_atencion" : referral.status}
        options={REFERRAL_STATUSES.map((s) => ({ value: s, label: REFERRAL_STATUS_LABELS[s] }))}
      />
      <TextAreaField
        name="response"
        label={`Respuesta para ${referral.byName} (opcional)`}
        state={state}
        idPrefix={prefix}
        defaultValue={state.values?.response ?? referral.response ?? ""}
        hint="La ve quien derivó. Corta y sin detalles confidenciales: «Ya lo atendí, seguimos en contacto»."
        rows={2}
        maxLength={500}
      />
      <SubmitButton pendingText="Guardando…">Guardar</SubmitButton>
    </form>
  );
}
