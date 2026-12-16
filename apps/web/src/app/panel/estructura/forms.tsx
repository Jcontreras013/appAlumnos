"use client";

import { defaultPeriods, type GradingPeriodDto, PERIOD_NAMES } from "@escolar/shared";
import { useActionState, useEffect, useState } from "react";
import { Field, FormAlert, SelectField, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import {
  createGradeAction,
  createSectionAction,
  createShiftAction,
  createSubjectAction,
  createYearAction,
  setPassingGradeAction,
  updatePeriodsAction,
} from "./actions";
import { ClassDaysField, LANGUAGE_OPTIONS } from "./editors";

type Option = { value: string; label: string };

export function YearForm() {
  const [state, action] = useActionState(createYearAction, initialFormState);
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <Field name="name" label="Nombre" placeholder="2027" required state={state} />
      <div className="grid grid-cols-2 gap-3">
        <Field name="startsOn" label="Inicia" type="date" required state={state} />
        <Field name="endsOn" label="Termina" type="date" required state={state} />
      </div>
      <SubmitButton pendingText="Creando…">Crear año lectivo</SubmitButton>
    </form>
  );
}

/** Botón «+ Agregar grado» que se abre en una tarjeta con el formulario (orden ya sugerido). */
export function NewGradeInline({ nextOrder }: { nextOrder: number }) {
  const [open, setOpen] = useState(0);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen((n) => n + 1)}
        className="flex min-h-32 w-full items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-5 text-sm font-semibold text-brand-700 hover:border-brand-500 hover:bg-brand-50"
      >
        + Agregar grado
      </button>
    );
  }
  return <GradeFormCard key={open} nextOrder={nextOrder} onClose={() => setOpen(0)} />;
}

function GradeFormCard({ nextOrder, onClose }: { nextOrder: number; onClose: () => void }) {
  const [state, action] = useActionState(createGradeAction, initialFormState);
  useEffect(() => {
    if (state.ok) onClose();
  }, [state, onClose]);
  return (
    <form action={action} className="card space-y-3 border-brand-300 p-4" noValidate>
      <h3 className="font-semibold text-slate-900">Nuevo grado</h3>
      <FormAlert state={state} />
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <Field
          idPrefix="nuevo-grado"
          name="name"
          label="Grado"
          placeholder="Primer grado"
          required
          autoFocus
          state={state}
        />
        <Field
          idPrefix="nuevo-grado"
          name="sortOrder"
          label="Orden"
          type="number"
          min={0}
          defaultValue={state.values?.sortOrder ?? String(nextOrder)}
          state={state}
        />
      </div>
      <p className="text-xs text-slate-500">El orden dice en qué lugar sale el grado en las listas.</p>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Guardando…">Agregar grado</SubmitButton>
        <button type="button" className="text-sm text-slate-600 hover:underline" onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** «+ Sección» dentro de la tarjeta del grado: el grado ya va elegido y la letra sugerida. */
export function NewSectionInline({
  gradeId,
  gradeName,
  schoolYearId,
  years,
  shifts = [],
  suggested,
}: {
  gradeId: string;
  gradeName: string;
  schoolYearId: string;
  /** Si hay años siguientes ya creados, se pueden preparar sus secciones. */
  years: Option[];
  /** Jornadas del centro (vacío = todas de lunes a viernes). */
  shifts?: Option[];
  /** La letra que sigue (A, B, C…). */
  suggested: string;
}) {
  const [open, setOpen] = useState(0);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen((n) => n + 1)}
        aria-label={`Agregar sección a ${gradeName}`}
        className="rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-sm font-semibold text-brand-700 hover:border-brand-500 hover:bg-brand-50"
      >
        + Sección
      </button>
    );
  }
  return (
    <SectionFormInline
      key={open}
      gradeId={gradeId}
      gradeName={gradeName}
      schoolYearId={schoolYearId}
      years={years}
      shifts={shifts}
      suggested={suggested}
      onClose={() => setOpen(0)}
    />
  );
}

function SectionFormInline({
  gradeId,
  gradeName,
  schoolYearId,
  years,
  shifts,
  suggested,
  onClose,
}: {
  gradeId: string;
  gradeName: string;
  schoolYearId: string;
  years: Option[];
  shifts: Option[];
  suggested: string;
  onClose: () => void;
}) {
  const [state, action] = useActionState(createSectionAction, initialFormState);
  useEffect(() => {
    if (state.ok) onClose();
  }, [state, onClose]);
  const prefix = `seccion-${gradeId}`;
  return (
    <form action={action} className="w-full space-y-3 rounded-lg bg-slate-50 p-3" noValidate>
      <p className="text-sm font-semibold text-slate-900">Nueva sección de {gradeName}</p>
      <FormAlert state={state} />
      <input type="hidden" name="gradeId" value={gradeId} />
      {years.length > 1 ? (
        <SelectField
          idPrefix={prefix}
          name="schoolYearId"
          label="Año lectivo"
          options={years}
          defaultValue={schoolYearId}
          state={state}
        />
      ) : (
        <input type="hidden" name="schoolYearId" value={schoolYearId} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field
          idPrefix={prefix}
          name="name"
          label="Sección"
          defaultValue={state.values?.name ?? suggested}
          required
          autoFocus
          state={state}
        />
        <Field
          idPrefix={prefix}
          name="capacity"
          label="Cupo"
          type="number"
          min={1}
          placeholder="Sin límite"
          state={state}
        />
      </div>
      {shifts.length > 0 && (
        <SelectField
          idPrefix={prefix}
          name="shiftId"
          label="Jornada"
          options={shifts}
          placeholder="Regular (lunes a viernes)"
          state={state}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Guardando…">Agregar sección</SubmitButton>
        <button type="button" className="text-sm text-slate-600 hover:underline" onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Una materia nueva en una sola línea: nombre, idioma y listo. */
export function SubjectRowForm() {
  const [state, action] = useActionState(createSubjectAction, initialFormState);
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_11rem_auto]">
        <Field
          idPrefix="nueva-materia"
          name="name"
          label="Nueva materia"
          placeholder="Matemáticas"
          required
          state={state}
        />
        <SelectField
          idPrefix="nueva-materia"
          name="language"
          label="Se imparte en"
          options={LANGUAGE_OPTIONS}
          defaultValue="es"
          state={state}
        />
        <SubmitButton pendingText="Guardando…">Agregar materia</SubmitButton>
      </div>
    </form>
  );
}

type PeriodRow = Pick<GradingPeriodDto, "name" | "startsOn" | "endsOn" | "closesOn">;

/** Parciales del año: cuántos son y sus fechas (inicio, fin y último día para tener las notas). */
export function PeriodsForm({
  periods,
  year,
}: {
  periods: GradingPeriodDto[];
  year: { startsOn: string; endsOn: string };
}) {
  const [state, action] = useActionState(updatePeriodsAction, initialFormState);
  const [rows, setRows] = useState<PeriodRow[]>(() =>
    periods.map(({ name, startsOn, endsOn, closesOn }) => ({ name, startsOn, endsOn, closesOn })),
  );
  const update = (i: number, patch: Partial<PeriodRow>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const redistribute = (count: number) => setRows(defaultPeriods(year.startsOn, year.endsOn, count));

  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-1 pr-2 font-semibold">Parcial</th>
              <th className="py-1 pr-2 font-semibold">Inicia</th>
              <th className="py-1 pr-2 font-semibold">Termina</th>
              <th className="py-1 font-semibold">Cierre de notas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={PERIOD_NAMES[i] ?? i}>
                {(["name", "startsOn", "endsOn", "closesOn"] as const).map((key) => (
                  <td key={key} className="py-1 pr-2">
                    <input
                      name={key}
                      type={key === "name" ? "text" : "date"}
                      value={r[key]}
                      onChange={(e) => update(i, { [key]: e.target.value })}
                      aria-label={`${r.name || `Parcial ${i + 1}`}: ${
                        { name: "nombre", startsOn: "inicio", endsOn: "fin", closesOn: "cierre de notas" }[
                          key
                        ]
                      }`}
                      className={`input py-1.5 ${key === "name" ? "min-w-28" : "min-w-36"}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingText="Guardando…">Guardar parciales</SubmitButton>
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">
          Repartir el año en
          <select
            className="input w-20 py-1.5"
            value={rows.length}
            onChange={(e) => redistribute(Number(e.target.value))}
            aria-label="Cantidad de parciales"
          >
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          parciales
        </label>
      </div>
      <p className="text-xs text-slate-500">
        El cierre de notas es la fecha límite para tener todas las notas del parcial antes de pasarlas al
        SACE. Un parcial que ya tiene notas no se puede quitar.
      </p>
    </form>
  );
}

export function PassingGradeForm({ passingGrade }: { passingGrade: number }) {
  const [state, action] = useActionState(setPassingGradeAction, initialFormState);
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <Field
        name="passingGrade"
        label="Nota mínima para aprobar"
        type="number"
        min={1}
        max={100}
        defaultValue={String(passingGrade)}
        hint="En Honduras suele ser 70. Se usa para marcar a los alumnos que van reprobando."
        state={state}
      />
      <SubmitButton pendingText="Guardando…">Guardar</SubmitButton>
    </form>
  );
}

/** Nueva jornada: nombre y días de clase (las horas se ponen en Horario). */
export function ShiftForm() {
  const [state, action] = useActionState(createShiftAction, initialFormState);
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <Field name="name" label="Jornada" placeholder="Fin de semana" required state={state} />
      <ClassDaysField key={state.ok ? "ok" : "form"} selected={[6, 7]} idPrefix="nueva-jornada" />
      <p className="text-xs text-slate-500">
        Matutina, vespertina o nocturna: lunes a viernes. Fin de semana: sábado y domingo. Las horas de clase
        de cada jornada se ponen en «Horario».
      </p>
      <SubmitButton pendingText="Guardando…">Agregar jornada</SubmitButton>
    </form>
  );
}
