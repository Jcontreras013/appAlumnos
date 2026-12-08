"use client";

import { useActionState } from "react";
import { FormAlert, SubmitButton, TextAreaField } from "@/components/form-controls";
import type { FormState } from "@/lib/form-state";
import { createReferralAction } from "./actions";

export function ReferralForm({ studentId }: { studentId: string }) {
  const [state, action] = useActionState(createReferralAction, {} as FormState);
  if (state.ok) return <FormAlert state={state} />;
  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={studentId} />
      <TextAreaField
        name="reason"
        label="Qué observaste"
        state={state}
        rows={4}
        maxLength={1000}
        required
        hint="Lo que viste y desde cuándo: «Desde hace dos semanas llora en clase y no quiere salir al recreo». Psicología lo lee; la familia no."
      />
      <SubmitButton pendingText="Enviando…">Derivar a psicología</SubmitButton>
    </form>
  );
}
