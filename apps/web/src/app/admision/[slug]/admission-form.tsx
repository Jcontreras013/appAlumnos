"use client";

import { formatAdmissionCode, RELATIONSHIP_LABELS, RELATIONSHIPS, SEX_LABELS, SEXES } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { useActionState } from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { type AdmissionFormState, submitAdmissionAction } from "./actions";
import { DocumentUploader } from "./document-uploader";

export function AdmissionForm({
  slug,
  schoolName,
  grades,
}: {
  slug: string;
  schoolName: string;
  grades: Array<{ id: string; name: string }>;
}) {
  const [state, action] = useActionState(submitAdmissionAction.bind(null, slug), {} as AdmissionFormState);

  if (state.ok && state.code && state.uploadToken) {
    return (
      <div className="space-y-5">
        <div className="card space-y-2 p-5 text-center">
          <p className="text-sm font-medium text-emerald-700">¡Solicitud enviada!</p>
          <p className="text-sm text-slate-600">Tu código para ver cómo va la solicitud:</p>
          <p className="font-mono text-3xl font-bold tracking-widest text-slate-900">
            {formatAdmissionCode(state.code)}
          </p>
          <p className="text-xs text-slate-500">
            Anótalo o tómale una captura. Para consultar vas a necesitar este código y la fecha de nacimiento
            del alumno.
          </p>
        </div>
        <div className="card space-y-3 p-5">
          <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Sube los documentos</h2>
          <p className="text-sm text-slate-600">
            Puedes subirlos ahora o después desde «Ver cómo va mi solicitud». Una foto clara con el teléfono
            es suficiente.
          </p>
          <DocumentUploader slug={slug} code={state.code} token={state.uploadToken} />
        </div>
        <Link href={`/admision/${slug}/estado` as Route} className="text-sm text-brand-700 underline">
          Ver cómo va mi solicitud
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormAlert state={state} />
      <fieldset className="card space-y-4 p-5">
        <legend className="px-1 font-semibold text-slate-900">El alumno</legend>
        <SelectField
          name="gradeId"
          label="Grado al que solicita"
          state={state}
          placeholder="Elige el grado"
          options={grades.map((g) => ({ value: g.id, label: g.name }))}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="firstNames" label="Nombres" state={state} autoComplete="off" required />
          <Field name="lastNames" label="Apellidos" state={state} autoComplete="off" required />
          <Field name="birthDate" label="Fecha de nacimiento" type="date" state={state} required />
          <SelectField
            name="sex"
            label="Sexo"
            state={state}
            placeholder="Elige"
            options={SEXES.map((s) => ({ value: s, label: SEX_LABELS[s] }))}
            required
          />
          <Field
            name="nationalId"
            label="Número de identidad (opcional)"
            state={state}
            inputMode="numeric"
            hint="13 dígitos, si ya lo tiene"
          />
          <Field name="previousSchool" label="Centro de donde viene (opcional)" state={state} />
        </div>
        <TextAreaField
          name="medicalNotes"
          label="Salud: alergias, medicamentos o condiciones (opcional)"
          state={state}
          maxLength={1000}
        />
      </fieldset>

      <fieldset className="card space-y-4 p-5">
        <legend className="px-1 font-semibold text-slate-900">La persona responsable</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="guardian.fullName"
            label="Nombre completo"
            state={state}
            autoComplete="name"
            required
          />
          <SelectField
            name="guardian.relationship"
            label="Parentesco"
            state={state}
            placeholder="Elige"
            options={RELATIONSHIPS.map((r) => ({ value: r, label: RELATIONSHIP_LABELS[r] }))}
            required
          />
          <Field
            name="guardian.phone"
            label="Teléfono o WhatsApp"
            type="tel"
            state={state}
            autoComplete="tel"
            hint="El centro te llamará o escribirá a este número"
            required
          />
          <Field
            name="guardian.email"
            label="Correo (opcional)"
            type="email"
            state={state}
            autoComplete="email"
          />
          <Field
            name="guardian.nationalId"
            label="Número de identidad (opcional)"
            state={state}
            inputMode="numeric"
          />
        </div>
        <TextAreaField
          name="notes"
          label="¿Algo más que el centro deba saber? (opcional)"
          state={state}
          maxLength={1500}
        />
      </fieldset>

      {/* Trampa para robots: una persona no la ve ni la llena. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Sitio web
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="consent" className="mt-1" required />
          <span>
            Acepto que {schoolName} use estos datos solo para revisar la admisión, según la{" "}
            <Link href="/privacidad" className="underline" target="_blank">
              política de privacidad
            </Link>
            .
          </span>
        </label>
        {state.fields?.consent && <p className="text-xs text-red-600">{state.fields.consent}</p>}
        <SubmitButton pendingText="Enviando…">Enviar solicitud</SubmitButton>
      </div>
    </form>
  );
}
