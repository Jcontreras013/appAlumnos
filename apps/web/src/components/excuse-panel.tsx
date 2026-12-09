"use client";

import {
  type AbsenceExcuseDto,
  addDays,
  classFileTypeOf,
  EXCUSE_AHEAD_DAYS,
  EXCUSE_FILE_MAX_BYTES,
  EXCUSE_PAST_DAYS,
  EXCUSE_STATUS_LABELS,
  formatDay,
  formatFileSize,
} from "@escolar/shared";
import { useRouter } from "next/navigation";
import { useActionState, useId, useRef, useState } from "react";
import { createExcuseAction, type ExcuseFormState, withdrawExcuseAction } from "@/app/panel/familia/actions";
import { FormAlert, SubmitButton } from "@/components/form-controls";
import { Icon } from "@/components/icons";
import { EXCUSE_STATUS_STYLES, excuseRange } from "@/lib/excuses";
import { isPhoto, readyToUpload } from "@/lib/photo";
import { toast } from "@/lib/toast";
import { uploadError, uploadFile } from "@/lib/upload-client";

/**
 * Revisa el archivo elegido antes de enviar (tipo y peso). Una foto pesada no es problema: se achica
 * antes de subirla, así que su peso se mira después (`shrunk`).
 */
function fileProblem(file: File | undefined, shrunk = false): string | null {
  if (!file) return null;
  const type = classFileTypeOf(file.name, file.type);
  if (!type || !(type.startsWith("image/") || type === "application/pdf"))
    return `«${file.name}» no sirve: sube una foto o un PDF de la constancia.`;
  if (file.size > EXCUSE_FILE_MAX_BYTES && (shrunk || !isPhoto(file)))
    return `«${file.name}» pesa ${formatFileSize(file.size)}: el máximo es ${formatFileSize(EXCUSE_FILE_MAX_BYTES)}.`;
  return null;
}

/**
 * En la ficha del hijo: justificar una falta desde el teléfono (motivo y foto de la constancia) y ver
 * cómo va cada justificación.
 */
export function ExcusePanel({
  studentId,
  today,
  absences,
  excuses,
}: {
  studentId: string;
  today: string;
  /** Días con «ausente» en la lista (los últimos 30). */
  absences: string[];
  excuses: AbsenceExcuseDto[];
}) {
  const id = useId();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);
  const covered = (day: string) =>
    excuses.some((e) => e.status !== "rechazada" && e.fromDate <= day && e.toDate >= day);
  const pendingDays = absences.filter((d) => !covered(d));

  const [state, action] = useActionState<ExcuseFormState, FormData>(async (prev, formData) => {
    const picked = fileRef.current?.files?.[0];
    const file = picked ? await readyToUpload(picked) : undefined;
    const bad = fileProblem(file, true);
    if (bad) return { error: bad };
    const result = await createExcuseAction(prev, formData);
    if (result.ok && result.excuseId && file) {
      const type = classFileTypeOf(file.name, file.type) ?? file.type;
      const res = await uploadFile(`/api/justificaciones/${result.excuseId}`, file, type);
      if (res.status !== 201)
        toast(`La justificación se envió, pero la foto no: ${uploadError(res)}`, "error");
    }
    if (result.ok) {
      formRef.current?.reset();
      setOpen(false);
      router.refresh();
    }
    return result;
  }, {});

  function start(day: string) {
    setFromDate(day);
    setToDate(day);
    setOpen(true);
    requestAnimationFrame(() => document.getElementById(`${id}-reason`)?.focus());
  }

  return (
    <section className="card overflow-hidden" aria-labelledby={`${id}-titulo`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id={`${id}-titulo`} className="font-semibold text-slate-900">
            Justificar ausencias
          </h2>
          <p className="text-sm text-slate-500">
            Cuéntale al maestro por qué faltó y, si tienes, sube la foto de la constancia.
          </p>
        </div>
        {!open && (
          <button type="button" className="btn-secondary" onClick={() => start(today)}>
            <Icon name="plus" className="size-4" />
            Avisar de una falta
          </button>
        )}
      </div>

      {pendingDays.length > 0 && !open && (
        <div className="border-b border-slate-200 bg-amber-50/60 px-5 py-3">
          <p className="mb-2 text-sm font-medium text-amber-900">
            {pendingDays.length === 1
              ? "Una falta sin justificar"
              : `${pendingDays.length} faltas sin justificar`}
          </p>
          <div className="flex flex-wrap gap-2">
            {pendingDays.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => start(day)}
                className="rounded-full bg-white px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
              >
                {formatDay(day)} · Justificar
              </button>
            ))}
          </div>
        </div>
      )}

      {open && (
        <form ref={formRef} action={action} className="space-y-4 border-b border-slate-200 px-5 py-4">
          <FormAlert state={state} />
          <input type="hidden" name="studentId" value={studentId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-desde`} className="label">
                Desde
              </label>
              <input
                id={`${id}-desde`}
                type="date"
                name="fromDate"
                className="input"
                required
                value={fromDate}
                min={addDays(today, -EXCUSE_PAST_DAYS)}
                max={addDays(today, EXCUSE_AHEAD_DAYS)}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  if (toDate < e.target.value) setToDate(e.target.value);
                }}
              />
            </div>
            <div>
              <label htmlFor={`${id}-hasta`} className="label">
                Hasta
              </label>
              <input
                id={`${id}-hasta`}
                type="date"
                name="toDate"
                className="input"
                required
                value={toDate}
                min={fromDate}
                max={addDays(today, EXCUSE_AHEAD_DAYS)}
                onChange={(e) => setToDate(e.target.value)}
              />
              {state.fields?.toDate && <p className="mt-1 text-xs text-red-600">{state.fields.toDate}</p>}
            </div>
          </div>
          <div>
            <label htmlFor={`${id}-reason`} className="label">
              Motivo
            </label>
            <textarea
              id={`${id}-reason`}
              name="reason"
              required
              minLength={5}
              maxLength={600}
              className="input min-h-24"
              placeholder="Por ejemplo: tuvo fiebre y lo llevamos al centro de salud."
              defaultValue={state.values?.reason}
            />
            {state.fields?.reason && <p className="mt-1 text-xs text-red-600">{state.fields.reason}</p>}
          </div>
          <div>
            <label htmlFor={`${id}-foto`} className="label">
              Constancia (opcional)
            </label>
            <input
              id={`${id}-foto`}
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setProblem(fileProblem(e.target.files?.[0]))}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
            />
            <p className={`mt-1 text-xs ${problem ? "text-red-600" : "text-slate-500"}`}>
              {problem ??
                `Foto o PDF de la constancia médica. Las fotos se achican solas; un PDF, hasta ${formatFileSize(EXCUSE_FILE_MAX_BYTES)}.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingText="Enviando…">Enviar justificación</SubmitButton>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {excuses.length > 0 ? (
        <ul className="divide-y divide-slate-200">
          {excuses.map((e) => (
            <li key={e.id} className="space-y-1 px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">{excuseRange(e)}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${EXCUSE_STATUS_STYLES[e.status]}`}
                >
                  {EXCUSE_STATUS_LABELS[e.status]}
                </span>
              </div>
              <p className="text-slate-700">{e.reason}</p>
              {e.reviewedByName && (
                <p className="text-xs text-slate-500">
                  Revisó {e.reviewedByName}
                  {e.reviewNote && `: «${e.reviewNote}»`}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {e.file && (
                  <a
                    href={`/panel/justificaciones/archivo/${e.id}`}
                    target="_blank"
                    rel="noopener"
                    className="text-xs font-medium text-brand-700 hover:underline"
                  >
                    Ver constancia
                  </a>
                )}
                {e.status === "pendiente" && (
                  <form action={withdrawExcuseAction}>
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="studentId" value={studentId} />
                    <button type="submit" className="text-xs font-medium text-slate-500 hover:text-red-700">
                      Retirar
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        !open &&
        pendingDays.length === 0 && (
          <p className="px-5 py-4 text-sm text-slate-500">No has enviado justificaciones este año.</p>
        )
      )}
    </section>
  );
}
