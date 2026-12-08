"use client";

import {
  ADMISSION_MANUAL_STATUSES,
  ADMISSION_STATUS_LABELS,
  type AdmissionSettingsDto,
} from "@escolar/shared";
import { useActionState, useState } from "react";
import { FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import type { FormState } from "@/lib/form-state";
import { admissionStatusAction, enrollAdmissionAction, saveAdmissionSettingsAction } from "./actions";

export function AdmissionSettingsForm({
  settings,
  years,
  grades,
}: {
  settings: AdmissionSettingsDto;
  years: Array<{ id: string; name: string; isCurrent: boolean }>;
  grades: Array<{ id: string; name: string }>;
}) {
  const [state, action] = useActionState(saveAdmissionSettingsAction, {} as FormState);
  const defaultYear = settings.schoolYearId ?? years.find((y) => y.isCurrent)?.id ?? years[0]?.id ?? "";
  return (
    <form action={action} className="space-y-4 p-4">
      <FormAlert state={state} />
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" name="enabled" defaultChecked={settings.enabled} />
        Recibir solicitudes en la página pública
      </label>
      <SelectField
        name="schoolYearId"
        label="Año escolar al que se solicita"
        state={state}
        defaultValue={defaultYear}
        options={years.map((y) => ({ value: y.id, label: y.name }))}
      />
      <fieldset>
        <legend className="label">Grados con cupo para familias nuevas</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-3">
          {grades.map((g) => (
            <label key={g.id} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="gradeIds"
                value={g.id}
                defaultChecked={settings.gradeIds.includes(g.id)}
              />
              {g.name}
            </label>
          ))}
        </div>
        {state.fields?.gradeIds && <p className="mt-1 text-xs text-red-600">{state.fields.gradeIds}</p>}
      </fieldset>
      <TextAreaField
        name="intro"
        label="Bienvenida (opcional)"
        state={state}
        defaultValue={settings.intro ?? ""}
        hint="Un párrafo corto: fechas de entrevistas, horario de atención…"
        maxLength={1500}
      />
      <TextAreaField
        name="requirements"
        label="Requisitos (opcional)"
        state={state}
        defaultValue={settings.requirements ?? ""}
        hint="Por ejemplo: partida de nacimiento, última boleta, identidad del responsable"
        maxLength={1500}
      />
      <SubmitButton pendingText="Guardando…">Guardar</SubmitButton>
    </form>
  );
}

export function AdmissionStatusForm({
  id,
  status,
  familyMessage,
  staffNotes,
}: {
  id: string;
  status: string;
  familyMessage: string | null;
  staffNotes: string | null;
}) {
  const [state, action] = useActionState(admissionStatusAction, {} as FormState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <FormAlert state={state} />
      <SelectField
        name="status"
        label="Estado"
        state={state}
        defaultValue={status === "recibida" ? "en_revision" : status}
        options={ADMISSION_MANUAL_STATUSES.map((s) => ({ value: s, label: ADMISSION_STATUS_LABELS[s] }))}
      />
      <TextAreaField
        name="familyMessage"
        label="Mensaje para la familia"
        state={state}
        defaultValue={familyMessage ?? ""}
        hint="Lo ve al consultar con su código: qué traer, cuándo venir a la entrevista…"
        maxLength={1000}
      />
      <TextAreaField
        name="staffNotes"
        label="Notas internas"
        state={state}
        defaultValue={staffNotes ?? ""}
        hint="Solo las ve el personal"
        maxLength={2000}
      />
      <SubmitButton pendingText="Guardando…">Guardar</SubmitButton>
    </form>
  );
}

export function EnrollAdmissionForm({
  id,
  sections,
  gradeId,
}: {
  id: string;
  sections: Array<{ id: string; label: string; gradeId: string; full: boolean }>;
  gradeId: string;
}) {
  const [state, action] = useActionState(enrollAdmissionAction, {} as FormState);
  const [all, setAll] = useState(false);
  const shown = all ? sections : sections.filter((s) => s.gradeId === gradeId);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <FormAlert state={state} />
      <SelectField
        name="sectionId"
        label="Sección"
        state={state}
        placeholder={shown.length ? "Elige la sección" : "No hay secciones de este grado"}
        options={shown.map((s) => ({ value: s.id, label: s.full ? `${s.label} (llena)` : s.label }))}
      />
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
        Mostrar secciones de otros grados
      </label>
      <SubmitButton pendingText="Matriculando…">Matricular</SubmitButton>
    </form>
  );
}

/** Copiar el enlace de la página pública para mandarlo por WhatsApp o ponerlo en Facebook. */
export function CopyLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary"
      onClick={() => {
        void navigator.clipboard?.writeText(url).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      {copied ? "¡Copiado!" : "Copiar enlace"}
    </button>
  );
}
