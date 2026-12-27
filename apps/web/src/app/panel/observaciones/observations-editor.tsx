"use client";

import { REPORT_OBSERVATION_MAX, type ReportObservationsDto } from "@escolar/shared";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import { draftObservationsAction, saveObservationsAction } from "./actions";

type Origin = "guardada" | "ia" | "editada";

/**
 * Las observaciones de una sección en un parcial: un cuadro por alumno. El asistente llena los vacíos
 * (o rehace uno) con un borrador que queda marcado hasta que el maestro guarda; nada llega a la boleta
 * sin pasar por «Guardar».
 */
export function ObservationsEditor({ data }: { data: ReportObservationsDto }) {
  const id = useId();
  const saved = useMemo(
    () => Object.fromEntries(data.students.map((s) => [s.studentId, s.text ?? ""])),
    [data.students],
  );
  const [texts, setTexts] = useState<Record<string, string>>(saved);
  const [origin, setOrigin] = useState<Record<string, Origin>>({});
  const [facts, setFacts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [left, setLeft] = useState(data.assistant.draftsLeftToday);
  const [drafting, startDrafting] = useTransition();
  const [draftingOne, setDraftingOne] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const changed = data.students.filter(
    (s) => (texts[s.studentId] ?? "").trim() !== (saved[s.studentId] ?? ""),
  );
  const empty = data.students.filter((s) => !(texts[s.studentId] ?? "").trim());
  const canDraft = data.canEdit && data.assistant.enabled && left > 0;

  // Si se va de la página con cambios sin guardar, el navegador pregunta.
  useEffect(() => {
    if (changed.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed.length]);

  function draft(studentIds: string[]) {
    setError(null);
    if (studentIds.length === 1) setDraftingOne(studentIds[0] ?? null);
    startDrafting(async () => {
      const result = await draftObservationsAction(data.section.id, data.periodId, studentIds, notes);
      setDraftingOne(null);
      if (result.error || !result.drafts) {
        setError(result.error ?? "No salió el borrador. Intenta de nuevo.");
        return;
      }
      const drafts = result.drafts;
      setTexts((t) => ({ ...t, ...Object.fromEntries(drafts.map((d) => [d.studentId, d.text])) }));
      setOrigin((o) => ({ ...o, ...Object.fromEntries(drafts.map((d) => [d.studentId, "ia" as const])) }));
      setFacts((f) => ({ ...f, ...Object.fromEntries(drafts.map((d) => [d.studentId, d.facts])) }));
      if (result.draftsLeftToday !== undefined) setLeft(result.draftsLeftToday);
      toast(
        drafts.length === 1
          ? "Borrador listo: revísalo y guarda."
          : `${drafts.length} borradores listos: revísalos y guarda.`,
      );
    });
  }

  function save() {
    setError(null);
    const items = changed.map((s) => ({ studentId: s.studentId, text: (texts[s.studentId] ?? "").trim() }));
    startSaving(async () => {
      const result = await saveObservationsAction(data.section.id, data.periodId, items);
      if (!result.ok) {
        setError(result.error ?? "No se pudo guardar. Intenta de nuevo.");
        return;
      }
      setOrigin((o) => ({
        ...o,
        ...Object.fromEntries(items.map((i) => [i.studentId, "guardada" as const])),
      }));
      toast(result.message ?? "Observaciones guardadas.");
    });
  }

  if (!data.canEdit) {
    return (
      <ul className="space-y-3">
        {data.students.map((s) => (
          <li key={s.studentId} className="card p-4">
            <p className="font-semibold text-slate-900">{s.name}</p>
            {s.text ? (
              <>
                <p className="mt-1 text-sm text-slate-700">{s.text}</p>
                <p className="mt-1 text-xs text-slate-500">Escribió {s.authorName}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-400">Sin observación todavía.</p>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-4">
      {data.assistant.enabled && (
        <section className="card space-y-3 border-brand-100 bg-brand-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">✨ Borradores con IA</h2>
            <span className="text-xs text-slate-500">
              {left} {left === 1 ? "pedido" : "pedidos"} disponibles hoy
            </span>
          </div>
          <p className="text-sm text-slate-600">
            El asistente lee las notas de este parcial, la asistencia y la conducta de cada alumno y propone
            un comentario. Al asistente no van los nombres. Revisa cada borrador: lo firmas tú.
          </p>
          <div>
            <label htmlFor={`${id}-notas`} className="label">
              Indicaciones (opcional)
            </label>
            <input
              id={`${id}-notas`}
              className="input"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Por ejemplo: mencionar el proyecto de la feria de ciencias"
            />
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={!canDraft || drafting || empty.length === 0}
            aria-busy={drafting && !draftingOne}
            onClick={() => draft(empty.map((s) => s.studentId))}
          >
            {drafting && !draftingOne
              ? "Redactando… (puede tardar un minuto)"
              : empty.length === 0
                ? "Todos tienen observación"
                : `Redactar las que faltan (${empty.length})`}
          </button>
        </section>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <ul className="space-y-3">
        {data.students.map((s) => {
          const text = texts[s.studentId] ?? "";
          const isDirty = text.trim() !== (saved[s.studentId] ?? "");
          const state = isDirty ? (origin[s.studentId] === "ia" ? "ia" : "editada") : null;
          return (
            <li
              key={s.studentId}
              className={`card space-y-2 p-4 ${state === "ia" ? "ring-2 ring-brand-200" : ""}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`${id}-${s.studentId}`} className="font-semibold text-slate-900">
                  {s.name}
                </label>
                <span className="text-xs">
                  {state === "ia" ? (
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">
                      Borrador de IA · revísalo
                    </span>
                  ) : state === "editada" ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                      Sin guardar
                    </span>
                  ) : s.text || saved[s.studentId] ? (
                    <span className="text-slate-500">
                      {origin[s.studentId] === "guardada" ? "Guardada" : `Guardada · ${s.authorName ?? ""}`}
                    </span>
                  ) : null}
                </span>
              </div>
              {facts[s.studentId] && <p className="text-xs text-slate-500">{facts[s.studentId]}</p>}
              <textarea
                id={`${id}-${s.studentId}`}
                rows={3}
                maxLength={REPORT_OBSERVATION_MAX}
                className="input"
                value={text}
                placeholder="Fortalezas, en qué debe mejorar y cómo puede apoyar la familia"
                onChange={(e) => {
                  const value = e.target.value;
                  setTexts((t) => ({ ...t, [s.studentId]: value }));
                  setOrigin((o) => (o[s.studentId] === "ia" ? o : { ...o, [s.studentId]: "editada" }));
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {text.length} / {REPORT_OBSERVATION_MAX}
                </span>
                {canDraft && (
                  <button
                    type="button"
                    disabled={drafting}
                    onClick={() => draft([s.studentId])}
                    className="font-semibold text-brand-700 hover:underline disabled:opacity-50"
                  >
                    {draftingOne === s.studentId
                      ? "Redactando…"
                      : text.trim()
                        ? "✨ Redactar de nuevo"
                        : "✨ Redactar con IA"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur lg:bottom-4">
        <p className="text-sm text-slate-600">
          {changed.length === 0
            ? "Todo está guardado."
            : `${changed.length} ${changed.length === 1 ? "cambio" : "cambios"} sin guardar`}
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={changed.length === 0 || saving}
          aria-busy={saving}
          onClick={save}
        >
          {saving ? "Guardando…" : "Guardar observaciones"}
        </button>
      </div>
    </div>
  );
}
