"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/panel/actions";
import { Field, FormAlert, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { useT } from "@/lib/i18n/client";

export function ChangePasswordForm({ temporary = false }: { temporary?: boolean }) {
  const [state, action] = useActionState(changePasswordAction, initialFormState);
  const t = useT().shell.password;
  return (
    <form action={action} className="max-w-sm space-y-3" noValidate>
      {temporary && <input type="hidden" name="temporary" value="1" />}
      <FormAlert state={state} />
      <Field
        name="currentPassword"
        label={temporary ? t.temporary : t.current}
        type="password"
        autoComplete="current-password"
        required
        state={state}
      />
      <Field
        name="newPassword"
        label={t.next}
        type="password"
        autoComplete="new-password"
        hint={t.hint}
        required
        state={state}
      />
      <Field
        name="confirmPassword"
        label={t.repeat}
        type="password"
        autoComplete="new-password"
        required
        state={state}
      />
      <SubmitButton pendingText={t.saving}>{t.submit}</SubmitButton>
    </form>
  );
}
