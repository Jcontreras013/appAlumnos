"use client";

import {
  QUESTION_KIND_LABELS,
  QUIZ_AI_MAX_QUESTIONS,
  type QuizAiQuestionDto,
  type QuizAssistantStatusDto,
  type SubjectLanguage,
} from "@escolar/shared";
import { useActionState, useEffect, useId, useState, useTransition } from "react";
import { FormAlert } from "@/components/form-controls";
import type { FormState } from "@/lib/form-state";
import { toast } from "@/lib/toast";
import { type AiQuestionsState, addAiQuestionsAction, aiQuestionsAction } from "../../actions";

/**
 * Generar preguntas con IA: el maestro escribe el tema y cuántas quiere de cada tipo; el asistente
 * propone preguntas con su respuesta y el maestro marca cuáles agregar. Nada entra al examen hasta
 * que lo confirma, y después cada pregunta se edita como cualquier otra.
 */
export function QuizAssistantPanel({
  assignmentId,
  quizId,
  quizTitle,
  status,
  language,
  empty,
}: {
  assignmentId: string;
  quizId: string;
  quizTitle: string;
  status: QuizAssistantStatusDto;
  language: SubjectLanguage;
  /** El examen todavía no tiene preguntas (el recuadro empieza abierto). */
  empty: boolean;
}) {
  const id = useId();
  const [state, ask, asking] = useActionState(aiQuestionsAction.bind(null, quizId), {} as AiQuestionsState);
  const [adding, startAdding] = useTransition();
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [added, setAdded] = useState<FormState>({});
  // Las propuestas ya agregadas se quitan de la lista (el pedido con ese sello).
  const [addedStamp, setAddedStamp] = useState<number | undefined>();
  const proposals = state.questions && state.stamp !== addedStamp ? state.questions : [];

  // Con cada pedido nuevo, todas las propuestas quedan marcadas.
  useEffect(() => {
    setChosen(new Set((state.questions ?? []).map((_, i) => i)));
  }, [state.questions]);

  const remaining = state.remainingToday ?? status.questionsLeftToday;
  const v = state.values;

  function add() {
    const questions = proposals.filter((_, i) => chosen.has(i));
    startAdding(async () => {
      const result = await addAiQuestionsAction(assignmentId, quizId, questions);
      setAdded(result);
      if (result.ok) {
        toast(result.message ?? "Preguntas agregadas.");
        setAddedStamp(state.stamp);
      }
    });
  }

  return (
    <section className="card border-brand-100 bg-brand-50/40">
      <details open={empty}>
        <summary className="cursor-pointer select-none px-4 py-3 font-semibold text-slate-900">
          ✨ Generar preguntas con IA
        </summary>
        <div className="space-y-4 border-t border-brand-100 px-4 py-4">
          <p className="text-sm text-slate-600">
            Escribe el tema y cuántas preguntas quieres. El asistente las propone con su respuesta
            {language === "en" ? " (en inglés, porque la materia se imparte en inglés)" : ""}; tú eliges
            cuáles agregar y después las puedes cambiar. Al asistente solo van la materia, el grado, el tema y
            tus indicaciones, nunca datos de tus alumnos.
          </p>
          {!status.enabled ? (
            <p className="text-sm font-medium text-slate-700">
              El asistente no está activado en esta instalación.
            </p>
          ) : (
            <form action={ask} noValidate className="space-y-3" onSubmit={() => setAdded({})}>
              <FormAlert state={state.ok ? {} : state} />
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label htmlFor={`${id}-topic`} className="label">
                    Tema del examen
                  </label>
                  <input
                    id={`${id}-topic`}
                    name="topic"
                    defaultValue={v?.topic ?? quizTitle}
                    placeholder="Por ejemplo: Fracciones equivalentes"
                    className="input"
                    aria-invalid={Boolean(state.fields?.topic)}
                  />
                  {state.fields?.topic && <p className="mt-1 text-xs text-red-600">{state.fields.topic}</p>}
                </div>
                <div>
                  <label htmlFor={`${id}-notes`} className="label">
                    Indicaciones <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                  <textarea
                    id={`${id}-notes`}
                    name="notes"
                    rows={2}
                    defaultValue={v?.notes}
                    placeholder="Lo que vieron en clase, el libro que usan, si lo quieres fácil o difícil…"
                    className="input min-h-16"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <NumberField
                  id={`${id}-opcion`}
                  name="opcion"
                  label="Selección múltiple"
                  value={v?.opcion ?? "5"}
                />
                <NumberField id={`${id}-vf`} name="vf" label="Verdadero o falso" value={v?.vf ?? "3"} />
                <NumberField
                  id={`${id}-abierta`}
                  name="abierta"
                  label="Abiertas"
                  value={v?.abierta ?? "1"}
                  max={10}
                />
                <NumberField
                  id={`${id}-closed`}
                  name="closedPoints"
                  label="Puntos c/u (cerradas)"
                  value={v?.closedPoints ?? "1"}
                  step="0.5"
                />
                <NumberField
                  id={`${id}-open`}
                  name="openPoints"
                  label="Puntos c/u (abiertas)"
                  value={v?.openPoints ?? "5"}
                  step="0.5"
                />
              </div>
              {state.fields?.opcion && <p className="text-xs text-red-600">{state.fields.opcion}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className="btn-primary" disabled={asking || remaining === 0}>
                  {asking
                    ? "Preparando las preguntas… (puede tardar un minuto)"
                    : proposals.length
                      ? "Pedir otras"
                      : "Generar preguntas"}
                </button>
                <span className="text-xs text-slate-500">
                  {remaining === 0
                    ? "Ya usaste el asistente las veces de hoy."
                    : `Puedes pedir ${remaining} ${remaining === 1 ? "vez" : "veces"} más hoy (hasta ${QUIZ_AI_MAX_QUESTIONS} preguntas cada vez).`}
                </span>
              </div>
            </form>
          )}

          {proposals.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  Propuestas · revisa cada una y desmarca las que no te sirvan
                </p>
                <button
                  type="button"
                  className="text-xs font-semibold text-brand-700 hover:underline"
                  onClick={() =>
                    setChosen(
                      chosen.size === proposals.length ? new Set() : new Set(proposals.map((_, i) => i)),
                    )
                  }
                >
                  {chosen.size === proposals.length ? "Desmarcar todas" : "Marcar todas"}
                </button>
              </div>
              <ol className="space-y-2">
                {proposals.map((q, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: las propuestas no cambian de orden
                  <li key={`${state.stamp}-${i}`}>
                    <Proposal
                      question={q}
                      index={i}
                      checked={chosen.has(i)}
                      onToggle={() => {
                        const next = new Set(chosen);
                        if (next.has(i)) next.delete(i);
                        else next.add(i);
                        setChosen(next);
                      }}
                    />
                  </li>
                ))}
              </ol>
              <FormAlert state={added.ok ? {} : added} />
              <button
                type="button"
                className="btn-primary"
                disabled={adding || chosen.size === 0}
                onClick={add}
              >
                {adding
                  ? "Agregando…"
                  : chosen.size === 1
                    ? "Agregar 1 pregunta al examen"
                    : `Agregar ${chosen.size} preguntas al examen`}
              </button>
            </div>
          )}
        </div>
      </details>
    </section>
  );
}

function NumberField({
  id,
  name,
  label,
  value,
  max = QUIZ_AI_MAX_QUESTIONS,
  step,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  max?: number;
  step?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type="number"
        min={0}
        max={step ? 100 : max}
        step={step}
        defaultValue={value}
        className="input"
      />
    </div>
  );
}

function Proposal({
  question: q,
  index,
  checked,
  onToggle,
}: {
  question: QuizAiQuestionDto;
  index: number;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-lg border bg-white p-3 text-sm ${checked ? "border-brand-300" : "border-slate-200 opacity-60"}`}
    >
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-slate-900">
          <span className="mr-1 text-slate-400">{index + 1}.</span>
          <span className="whitespace-pre-wrap">{q.prompt}</span>
          <span className="ml-2 text-xs font-normal text-slate-500">
            {QUESTION_KIND_LABELS[q.kind].replace(" (la revisa el maestro)", "")} · {q.points} pts
          </span>
        </p>
        {q.kind === "opcion" && (
          <ul className="space-y-0.5 pl-1">
            {q.options.map((o, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: las opciones no cambian de orden
              <li key={i} className={q.correct === i ? "font-semibold text-brand-700" : "text-slate-700"}>
                {q.correct === i ? "✓ " : "• "}
                {o}
              </li>
            ))}
          </ul>
        )}
        {q.kind === "vf" && (
          <p className="font-semibold text-brand-700">✓ {q.correct ? "Verdadero" : "Falso"}</p>
        )}
        {q.kind === "abierta" && q.guide && (
          <p className="rounded bg-slate-50 px-2 py-1 text-slate-700">
            <span className="font-semibold">Respuesta esperada:</span> {q.guide}
          </p>
        )}
      </div>
    </label>
  );
}
