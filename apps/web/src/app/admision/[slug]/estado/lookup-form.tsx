"use client";

import { ADMISSION_STATUS_LABELS, type AdmissionStatus, formatAdmissionCode } from "@escolar/shared";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton } from "@/components/form-controls";
import { type LookupState, lookupAdmissionAction } from "../actions";
import { DocumentUploader } from "../document-uploader";

const TONE: Record<AdmissionStatus, string> = {
  recibida: "bg-slate-100 text-slate-700",
  en_revision: "bg-sky-100 text-sky-800",
  aceptada: "bg-emerald-100 text-emerald-800",
  en_espera: "bg-amber-100 text-amber-800",
  rechazada: "bg-rose-100 text-rose-800",
  matriculada: "bg-emerald-100 text-emerald-800",
};

export function LookupForm({ slug }: { slug: string }) {
  const [state, action] = useActionState(lookupAdmissionAction.bind(null, slug), {} as LookupState);
  const result = state.ok ? state.result : undefined;
  return (
    <div className="space-y-5">
      <form action={action} className="card space-y-4 p-5" noValidate>
        {!state.ok && <FormAlert state={state} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="code"
            label="Código"
            state={state}
            placeholder="ABCD-1234"
            autoCapitalize="characters"
            autoComplete="off"
            required
          />
          <Field name="birthDate" label="Fecha de nacimiento del alumno" type="date" state={state} required />
        </div>
        <SubmitButton pendingText="Buscando…">Ver mi solicitud</SubmitButton>
      </form>

      {result && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-lg font-semibold text-slate-900">{result.studentName}</p>
              <p className="text-sm text-slate-600">
                {result.gradeName} · Código {formatAdmissionCode(result.code)}
              </p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-medium ${TONE[result.status]}`}>
              {ADMISSION_STATUS_LABELS[result.status]}
            </span>
          </div>
          <p className="text-sm text-slate-700">{result.statusText}</p>
          {result.message && (
            <div className="rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900">
              <p className="font-medium">Mensaje del centro</p>
              <p className="mt-1 whitespace-pre-line">{result.message}</p>
            </div>
          )}
          <div className="space-y-2">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Documentos</h2>
            {state.uploadToken ? (
              <DocumentUploader
                key={state.uploadToken}
                slug={slug}
                code={result.code}
                token={state.uploadToken}
                initial={result.documents}
              />
            ) : result.documents.length > 0 ? (
              <ul className="list-disc pl-5 text-sm text-slate-700">
                {result.documents.map((d) => (
                  <li key={d.id}>{d.fileName}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No se subieron documentos.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
