"use client";

import type { TaskSubmissionDto } from "@escolar/shared";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "@/lib/toast";
import { type GradeState, gradeTaskAction } from "../../actions";

/** Comentarios que el maestro usa seguido: se guardan en este navegador. */
const STORAGE_KEY = "conecta-comentarios-frecuentes";
const SUGGESTED = [
  "¡Excelente trabajo!",
  "Buen trabajo, sigue así.",
  "Revisa la ortografía.",
  "Faltó completar algunos ejercicios.",
  "Cuida la fecha de entrega.",
];
const MAX_SAVED = 12;

function loadSaved(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(list)
      ? list.filter((c): c is string => typeof c === "string").slice(0, MAX_SAVED)
      : SUGGESTED;
  } catch {
    return SUGGESTED;
  }
}

function store(list: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Sin almacenamiento (ventana privada): los comentarios duran mientras la página esté abierta.
  }
}

function SaveButton({ last }: { last: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn-primary" disabled={pending} aria-busy={pending}>
      {pending ? "Guardando…" : last ? "Guardar y terminar" : "Guardar y seguir →"}
    </button>
  );
}

/**
 * Calificar una entrega en el modo «uno por uno»: nota, comentario con los frecuentes a un toque, y al
 * guardar pasa al siguiente alumno. Enter en la nota guarda.
 */
export function ReviewGradeForm({
  assignmentId,
  taskId,
  submission,
  max,
  nextHref,
  doneHref,
}: {
  assignmentId: string;
  taskId: string;
  submission: TaskSubmissionDto;
  max: number | null;
  nextHref: Route | null;
  doneHref: Route;
}) {
  const id = useId();
  const router = useRouter();
  const pointsRef = useRef<HTMLInputElement>(null);
  const [state, action] = useActionState<GradeState, FormData>(gradeTaskAction, {});
  const [feedback, setFeedback] = useState(submission.feedback ?? "");
  const [saved, setSaved] = useState<string[]>(SUGGESTED);

  useEffect(() => setSaved(loadSaved()), []);
  useEffect(() => pointsRef.current?.focus(), []);
  useEffect(() => {
    if (!state.ok || !state.savedAt) return;
    if (nextHref) router.push(nextHref);
    else {
      toast("Listo: revisaste todas las entregas.");
      router.push(doneHref);
    }
  }, [state, nextHref, doneHref, router]);

  function remember() {
    const text = feedback.trim();
    if (!text || saved.includes(text)) return;
    const list = [text, ...saved].slice(0, MAX_SAVED);
    setSaved(list);
    store(list);
    toast("Comentario guardado para usarlo otra vez.");
  }

  function forget(text: string) {
    const list = saved.filter((c) => c !== text);
    setSaved(list);
    store(list);
  }

  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="taskId" value={taskId} />
      <input type="hidden" name="studentId" value={submission.studentId} />
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
        <div>
          <label htmlFor={`${id}-nota`} className="label">
            {max === null ? "Nota" : `Nota (de ${max})`}
          </label>
          <input
            ref={pointsRef}
            id={`${id}-nota`}
            name="points"
            type="number"
            inputMode="decimal"
            min={0}
            max={max ?? 100}
            step="0.5"
            className="input text-lg font-semibold"
            defaultValue={
              state.values?.points ?? (submission.points === null ? "" : String(submission.points))
            }
            aria-invalid={Boolean(state.fields?.points)}
          />
          {state.fields?.points && <p className="mt-1 text-xs text-red-600">{state.fields.points}</p>}
        </div>
        <div>
          <label htmlFor={`${id}-comentario`} className="label">
            Comentario (opcional)
          </label>
          <textarea
            id={`${id}-comentario`}
            name="feedback"
            rows={2}
            maxLength={1000}
            className="input"
            placeholder="Comentario para el alumno"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-500">Comentarios frecuentes (tócalo para usarlo)</p>
        <div className="flex flex-wrap gap-1.5">
          {saved.map((c) => (
            <span
              key={c}
              className="inline-flex items-center rounded-full bg-slate-100 text-xs text-slate-700 ring-1 ring-slate-200"
            >
              <button
                type="button"
                onClick={() => setFeedback((f) => (f.trim() ? `${f.trim()} ${c}` : c))}
                className="rounded-l-full px-2.5 py-1 hover:bg-brand-50 hover:text-brand-800"
              >
                {c}
              </button>
              <button
                type="button"
                onClick={() => forget(c)}
                aria-label={`Quitar «${c}» de los frecuentes`}
                className="rounded-r-full px-1.5 py-1 text-slate-400 hover:text-red-700"
              >
                ×
              </button>
            </span>
          ))}
          {feedback.trim() && !saved.includes(feedback.trim()) && (
            <button
              type="button"
              onClick={remember}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
            >
              + Guardar este comentario
            </button>
          )}
        </div>
      </div>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <SaveButton last={!nextHref} />
        {nextHref && (
          <button
            type="button"
            onClick={() => router.push(nextHref)}
            className="text-sm font-semibold text-slate-500 hover:text-slate-900"
          >
            Saltar sin guardar
          </button>
        )}
      </div>
    </form>
  );
}
