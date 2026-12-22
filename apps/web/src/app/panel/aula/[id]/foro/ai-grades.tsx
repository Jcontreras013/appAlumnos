"use client";

import type { DiscussionAiGradeDto } from "@escolar/shared";
import { useRef, useState, useTransition } from "react";
import { saveDiscussionGradesAction, suggestDiscussionGradesAction } from "../../actions";

/** Lo que el maestro ve de cada alumno al revisar: su nombre y lo que escribió en la discusión. */
export interface AiGradeStudent {
  studentId: string;
  studentName: string;
  said: string[];
}

interface Row extends DiscussionAiGradeDto {
  points: number;
  /** Lo que escribe el maestro en la casilla (puede quedar a medias mientras escribe). */
  pointsText: string;
  include: boolean;
}

/**
 * «✨ Sugerir notas con IA»: la IA propone la nota y un comentario para cada alumno que participó y no
 * tiene nota. Se abren en una ventana para revisarlas; nada se guarda hasta «Guardar».
 */
export function AiGrades({
  assignmentId,
  discussionId,
  max,
  students,
  leftToday,
  hasGuide,
}: {
  assignmentId: string;
  discussionId: string;
  max: number;
  /** Los que participaron y todavía no tienen nota. */
  students: AiGradeStudent[];
  leftToday: number;
  hasGuide: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [asking, startAsking] = useTransition();
  const [saving, startSaving] = useTransition();
  const [rows, setRows] = useState<Row[]>([]);
  const [missing, setMissing] = useState(0);
  const [left, setLeft] = useState(leftToday);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (students.length === 0 && !done) return null;

  function suggest() {
    setError(null);
    setDone(null);
    startAsking(async () => {
      const res = await suggestDiscussionGradesAction(discussionId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setRows(res.result.suggestions.map((s) => ({ ...s, pointsText: String(s.points), include: true })));
      setMissing(res.result.missing);
      setLeft(res.result.remainingToday);
      setSaveError(null);
      dialog.current?.showModal();
    });
  }

  const change = (studentId: string, patch: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.studentId === studentId ? { ...r, ...patch } : r)));
  const chosen = rows.filter((r) => r.include);
  const invalid = chosen.some((r) => !(r.pointsText.trim() !== "" && r.points >= 0 && r.points <= max));

  function save() {
    setSaveError(null);
    startSaving(async () => {
      const res = await saveDiscussionGradesAction(
        assignmentId,
        discussionId,
        chosen.map((r) => ({ studentId: r.studentId, points: r.points, feedback: r.feedback })),
      );
      if (!res.ok) {
        setSaveError(res.error);
        return;
      }
      dialog.current?.close();
      setDone(
        res.saved === 1
          ? "✓ 1 nota guardada en la libreta."
          : `✓ ${res.saved} notas guardadas en la libreta.`,
      );
    });
  }

  const nameOf = (id: string) => students.find((s) => s.studentId === id);

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50 p-3">
      {students.length > 0 && (
        <>
          <button
            type="button"
            className="btn-primary w-full justify-center"
            onClick={suggest}
            disabled={asking || left === 0}
            aria-busy={asking}
          >
            {asking ? "La IA está leyendo…" : "✨ Sugerir notas con IA"}
          </button>
          <p className="mt-1.5 text-xs text-slate-600">
            {students.length === 1
              ? "Para el alumno que participó y no tiene nota."
              : `Para los ${students.length} que participaron y no tienen nota.`}{" "}
            Tú revisas antes de guardar.{" "}
            {left === 0 ? "Ya usaste las sugerencias de hoy." : `Te quedan ${left} hoy.`}
          </p>
          {!hasGuide && (
            <p className="mt-1 text-xs text-slate-500">
              💡 En «Editar» escribe qué debe tener una buena participación: la IA calificará con eso.
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-xs text-red-700">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="mt-2 text-xs font-semibold text-brand-700">
          {done}
        </p>
      )}

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: el clic en el fondo es un atajo; con teclado se cierra con Esc, que <dialog> ya trae */}
      <dialog
        ref={dialog}
        aria-labelledby={`${discussionId}-ia`}
        onClick={(e) => {
          if (e.target === dialog.current && !saving) dialog.current.close();
        }}
        className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="flex max-h-[90vh] flex-col">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 id={`${discussionId}-ia`} className="text-lg font-semibold text-slate-900">
              ✨ Notas que sugiere la IA
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Revisa cada una: la nota la decides tú. Cambia lo que quieras o quita la marca a quien no
              quieras calificar todavía. Vale {max} pts.
            </p>
            {missing > 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                La IA no pudo sugerir{" "}
                {missing === 1 ? "la nota de 1 alumno" : `las notas de ${missing} alumnos`}: califícalos tú en
                «Participación».
              </p>
            )}
          </div>
          <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5">
            {rows.map((r) => {
              const student = nameOf(r.studentId);
              const wrong = r.include && !(r.pointsText.trim() !== "" && r.points >= 0 && r.points <= max);
              return (
                <li key={r.studentId} className={`py-4 ${r.include ? "" : "opacity-50"}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex min-w-[12rem] flex-1 items-center gap-2 font-medium text-slate-900">
                      <input
                        type="checkbox"
                        checked={r.include}
                        onChange={(e) => change(r.studentId, { include: e.target.checked })}
                        className="size-4 rounded border-slate-300"
                      />
                      <span className="truncate">{student?.studentName ?? "Alumno"}</span>
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      Nota
                      <input
                        type="number"
                        min={0}
                        max={max}
                        step="0.5"
                        value={r.pointsText}
                        disabled={!r.include}
                        aria-invalid={wrong}
                        onChange={(e) =>
                          change(r.studentId, { pointsText: e.target.value, points: Number(e.target.value) })
                        }
                        className={`input w-20 ${wrong ? "border-red-400" : ""}`}
                      />
                      <span className="text-slate-400">/ {max}</span>
                    </label>
                  </div>
                  {student && student.said.length > 0 && (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-xs font-semibold text-brand-700">
                        Ver lo que escribió ({student.said.length})
                      </summary>
                      <ul className="mt-1 space-y-1">
                        {student.said.map((text, i) => (
                          <li
                            // biome-ignore lint/suspicious/noArrayIndexKey: son textos fijos de la respuesta, en su orden
                            key={i}
                            className="whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-slate-700"
                          >
                            {text}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <textarea
                    value={r.feedback}
                    disabled={!r.include}
                    rows={3}
                    maxLength={2000}
                    aria-label={`Comentario para ${student?.studentName ?? "el alumno"}`}
                    onChange={(e) => change(r.studentId, { feedback: e.target.value })}
                    className="input mt-2 w-full text-sm"
                  />
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
            {(saveError || invalid) && (
              <p role="alert" className="mr-auto text-sm text-red-700">
                {saveError ?? `Revisa las notas: van de 0 a ${max}.`}
              </p>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={() => dialog.current?.close()}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={save}
              disabled={saving || invalid || chosen.length === 0}
              aria-busy={saving}
            >
              {saving
                ? "Guardando…"
                : chosen.length === 1
                  ? "Guardar 1 nota"
                  : `Guardar ${chosen.length} notas`}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
