"use client";

import {
  PLATFORM_NOTICE_AUDIENCE_LABELS,
  PLATFORM_NOTICE_AUDIENCES,
  PLATFORM_NOTICE_KIND_LABELS,
  PLATFORM_NOTICE_KINDS,
} from "@escolar/shared";
import { useRouter, useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import { createNoticeAction } from "./actions";

export interface NoticeDraft {
  title: string;
  body: string;
  kind: string;
  audience: string;
  schoolId: string;
  startsOn: string;
  endsOn: string;
}

export function NoticeForm({
  schools,
  draft,
  today,
}: {
  schools: Array<{ value: string; label: string }>;
  draft: NoticeDraft;
  today: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [state, action] = useActionState(
    toastOnSuccess(async (prev: typeof initialFormState, formData: FormData) => {
      const result = await createNoticeAction(prev, formData);
      // Llegó escrito desde la ficha («Recordar el pago»): ya publicado, el formulario vuelve a quedar en blanco.
      if (result.ok && params.size > 0) router.replace("/panel/avisos-colegios");
      return result;
    }),
    initialFormState,
  );
  const v = (key: keyof NoticeDraft) => state.values?.[key] ?? draft[key];
  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <Field
        idPrefix="aviso"
        name="title"
        label="Título"
        placeholder="Mantenimiento el sábado"
        maxLength={120}
        required
        state={state}
        defaultValue={v("title")}
      />
      <TextAreaField
        idPrefix="aviso"
        name="body"
        label="Mensaje"
        placeholder="CONECTA no estará disponible el sábado de 6 a 8 de la mañana."
        maxLength={1500}
        rows={4}
        required
        state={state}
        defaultValue={v("body")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          idPrefix="aviso"
          name="kind"
          label="Tipo"
          state={state}
          defaultValue={v("kind")}
          options={PLATFORM_NOTICE_KINDS.map((k) => ({ value: k, label: PLATFORM_NOTICE_KIND_LABELS[k] }))}
        />
        <SelectField
          idPrefix="aviso"
          name="audience"
          label="A quién le sale"
          state={state}
          defaultValue={v("audience")}
          options={PLATFORM_NOTICE_AUDIENCES.map((a) => ({
            value: a,
            label: PLATFORM_NOTICE_AUDIENCE_LABELS[a],
          }))}
        />
      </div>
      <SelectField
        idPrefix="aviso"
        name="schoolId"
        label="Colegio"
        state={state}
        defaultValue={v("schoolId")}
        placeholder="Todos los colegios"
        options={schools}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          idPrefix="aviso"
          name="startsOn"
          label="Desde"
          type="date"
          min={today}
          state={state}
          defaultValue={v("startsOn")}
        />
        <Field
          idPrefix="aviso"
          name="endsOn"
          label="Hasta (incluido)"
          type="date"
          min={today}
          required
          state={state}
          defaultValue={v("endsOn")}
        />
      </div>
      <p className="text-xs text-slate-500">
        Sale arriba del panel de cada persona hasta que toque «Entendido» o pase el último día. No manda
        notificación al teléfono.
      </p>
      <div className="flex justify-end">
        <SubmitButton pendingText="Publicando…">Publicar aviso</SubmitButton>
      </div>
    </form>
  );
}
