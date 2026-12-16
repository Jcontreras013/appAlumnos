"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { FormAlert } from "@/components/form-controls";
import { SubjectIcon } from "@/components/subject-icon";
import { type FormState, initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import {
  assignManyAction,
  changeTeacherAction,
  createAssignmentAction,
  deleteAssignmentAction,
} from "./actions";

type Option = { value: string; label: string };

// Al guardar, la página se vuelve a pintar y la fila cambia o se va: el aviso de «listo» sale antes.
const changeTeacher = toastOnSuccess(changeTeacherAction);
const removeClass = toastOnSuccess(deleteAssignmentAction);
const createClass = toastOnSuccess(createAssignmentAction);
const assignMany = toastOnSuccess(assignManyAction);

/** Lo que muestra cada fila: la clase ya existe (con su maestro) o falta (la dan las otras secciones del grado). */
export type ClassItem =
  | {
      kind: "clase";
      id: string;
      subjectId: string;
      subjectName: string;
      english: boolean;
      teacherUserId: string;
    }
  | { kind: "falta"; subjectId: string; subjectName: string; english: boolean };

/** Lista de clases de una sección: el maestro se cambia con el selector y se guarda al momento. */
export function SectionClasses({
  sectionId,
  items,
  teachers,
}: {
  sectionId: string;
  items: ClassItem[];
  teachers: Option[];
}) {
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {items.map((item) =>
        item.kind === "clase" ? (
          <ClassRow key={item.id} item={item} teachers={teachers} />
        ) : (
          <MissingRow key={item.subjectId} sectionId={sectionId} item={item} teachers={teachers} />
        ),
      )}
    </ul>
  );
}

function SubjectName({ name, english, missing }: { name: string; english: boolean; missing?: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <SubjectIcon name={name} size="sm" />
      <span className="min-w-0 leading-tight">
        <span className="font-medium text-slate-900">{name}</span>
        {english && (
          <span className="ml-2 rounded-full bg-blue-100 px-1.5 text-xs font-semibold text-blue-800">
            Inglés
          </span>
        )}
        {missing && (
          <span className="mt-1 block w-fit rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
            Sin maestro
          </span>
        )}
      </span>
    </span>
  );
}

/** Cambia el selector y la clase pasa al otro maestro, con sus notas y planificaciones. */
function ClassRow({ item, teachers }: { item: Extract<ClassItem, { kind: "clase" }>; teachers: Option[] }) {
  const [state, action, pending] = useActionState(changeTeacher, initialFormState);
  const [confirming, setConfirming] = useState(false);
  const [removed, remove, removing] = useActionState(removeClass, initialFormState);
  useEffect(() => {
    if (removed.error) setConfirming(false);
  }, [removed]);
  // Si el maestro actual ya no está activo, igual se muestra para no cambiarlo sin querer.
  const options = teachers.some((t) => t.value === item.teacherUserId)
    ? teachers
    : [{ value: item.teacherUserId, label: "(maestro inactivo)" }, ...teachers];

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <SubjectName name={item.subjectName} english={item.english} />
        <form action={action} className="w-full sm:w-56">
          <input type="hidden" name="id" value={item.id} />
          <select
            key={item.teacherUserId}
            name="teacherUserId"
            defaultValue={item.teacherUserId}
            aria-label={`Maestro de ${item.subjectName}`}
            className="input py-1.5"
            disabled={pending}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
          >
            {options.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </form>
        <form action={remove} className="flex items-center gap-2 text-xs">
          <input type="hidden" name="id" value={item.id} />
          {confirming ? (
            <>
              <span className="text-slate-600">¿Quitar?</span>
              <button
                type="submit"
                className="font-semibold text-red-700 hover:underline"
                disabled={removing}
                aria-busy={removing}
              >
                {removing ? "Quitando…" : "Sí"}
              </button>
              <button
                type="button"
                className="text-slate-600 hover:underline"
                onClick={() => setConfirming(false)}
              >
                No
              </button>
            </>
          ) : (
            <button
              type="button"
              className="font-semibold text-slate-500 hover:text-red-700"
              aria-label={`Quitar ${item.subjectName} de esta sección`}
              onClick={() => setConfirming(true)}
            >
              Quitar
            </button>
          )}
        </form>
      </div>
      <FormAlert state={state} />
      <FormAlert state={removed} />
    </li>
  );
}

/** La dan las otras secciones del mismo grado y aquí no tiene maestro: elegirlo crea la clase. */
function MissingRow({
  sectionId,
  item,
  teachers,
}: {
  sectionId: string;
  item: Extract<ClassItem, { kind: "falta" }>;
  teachers: Option[];
}) {
  const [state, action, pending] = useActionState(createClass, initialFormState);
  return (
    <li className="space-y-2 bg-amber-50/60 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <SubjectName name={item.subjectName} english={item.english} missing />
        <form action={action} className="w-full sm:w-56">
          <input type="hidden" name="sectionId" value={sectionId} />
          <input type="hidden" name="subjectId" value={item.subjectId} />
          <select
            name="teacherUserId"
            defaultValue=""
            aria-label={`Maestro de ${item.subjectName}`}
            className="input border-amber-300 py-1.5"
            disabled={pending}
            onChange={(e) => {
              if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
            }}
          >
            <option value="">Elige el maestro…</option>
            {teachers.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </form>
      </div>
      <FormAlert state={state} />
    </li>
  );
}

function Submit({ children, disabled }: { children: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn-primary w-full sm:w-auto"
      disabled={pending || disabled}
      aria-busy={pending}
    >
      {pending ? "Guardando…" : children}
    </button>
  );
}

function TeacherSelect({
  id,
  value,
  onChange,
  teachers,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  teachers: Option[];
}) {
  return (
    <select
      id={id}
      name="teacherUserId"
      className="input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Elige el maestro…</option>
      {teachers.map((t) => (
        <option key={t.value} value={t.value}>
          {t.label}
        </option>
      ))}
    </select>
  );
}

/** En primaria el maestro de grado da todas: un solo paso para la sección completa. */
export function SameTeacherForm({
  sectionId,
  items,
  teachers,
}: {
  sectionId: string;
  items: ClassItem[];
  teachers: Option[];
}) {
  const [state, action] = useActionState(assignMany, initialFormState);
  const [teacher, setTeacher] = useState("");
  useOnSaved(state, () => setTeacher(""));
  const toChange = items.filter(
    (i): i is Extract<ClassItem, { kind: "clase" }> => i.kind === "clase" && i.teacherUserId !== teacher,
  );
  const toCreate = items.filter((i) => i.kind === "falta");
  const count = teacher ? toChange.length + toCreate.length : 0;

  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="sectionId" value={sectionId} />
      {toChange.map((i) => (
        <input key={i.id} type="hidden" name="assignmentId" value={i.id} />
      ))}
      {toCreate.map((i) => (
        <input key={i.subjectId} type="hidden" name="subjectId" value={i.subjectId} />
      ))}
      <div>
        <label htmlFor={`todas-${sectionId}`} className="label">
          Un mismo maestro para todas
        </label>
        <TeacherSelect id={`todas-${sectionId}`} value={teacher} onChange={setTeacher} teachers={teachers} />
        <p className="mt-1 text-xs text-slate-500">
          Común en primaria: el maestro de grado da todas las materias de la lista.
        </p>
      </div>
      <Submit disabled={count === 0}>
        {teacher && count === 0 ? "Ya las da todas" : `Asignar a todas${count ? ` (${count})` : ""}`}
      </Submit>
    </form>
  );
}

/** Materias del centro que esta sección todavía no tiene: se marcan y se les pone maestro. */
export function AddSubjectsForm({
  sectionId,
  subjects,
  teachers,
}: {
  sectionId: string;
  subjects: Option[];
  teachers: Option[];
}) {
  const [state, action] = useActionState(assignMany, initialFormState);
  const [picked, setPicked] = useState<string[]>([]);
  const [teacher, setTeacher] = useState("");
  useOnSaved(state, () => {
    setPicked([]);
    setTeacher("");
  });
  const toggle = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="sectionId" value={sectionId} />
      <fieldset>
        <legend className="label">Materias</legend>
        <div className="flex flex-wrap gap-2">
          {subjects.map((s) => {
            const on = picked.includes(s.value);
            return (
              <label
                key={s.value}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                  on
                    ? "border-brand-500 bg-brand-50 font-semibold text-brand-800"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <input
                  type="checkbox"
                  name="subjectId"
                  value={s.value}
                  checked={on}
                  onChange={() => toggle(s.value)}
                  className="sr-only"
                />
                {on ? "✓ " : "+ "}
                {s.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`agregar-${sectionId}`} className="label">
          Maestro
        </label>
        <TeacherSelect
          id={`agregar-${sectionId}`}
          value={teacher}
          onChange={setTeacher}
          teachers={teachers}
        />
      </div>
      <Submit disabled={picked.length === 0 || !teacher}>
        {picked.length > 1 ? `Agregar ${picked.length} materias` : "Agregar materia"}
      </Submit>
    </form>
  );
}

/** Después de guardar, la página se vuelve a pintar con lo nuevo y el formulario queda limpio. */
function useOnSaved(state: FormState, reset: () => void) {
  const [last, setLast] = useState<FormState>(state);
  if (state !== last) {
    setLast(state);
    if (state.ok) reset();
  }
}
