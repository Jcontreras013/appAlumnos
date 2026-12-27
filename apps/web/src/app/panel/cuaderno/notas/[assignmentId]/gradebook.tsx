"use client";

import {
  type ActivityDto,
  activityInputSchema,
  formatDay,
  type GradebookDto,
  matchesSearch,
  periodGrade,
  RISK_RULES,
} from "@escolar/shared";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { SyncStatus } from "@/components/offline";
import { StudentPhoto } from "@/components/student-photo";
import { localToday, newId } from "@/lib/offline/ids";
import type { SyncOp } from "@/lib/offline/outbox";
import { pendingFor, record, startSync } from "@/lib/offline/sync";

type Scores = Record<string, Record<string, number | null>>;

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const cellKey = (studentId: string, activityId: string) => `${studentId}:${activityId}`;
const clamp = (date: string, min: string, max: string) => (date < min ? min : date > max ? max : date);

/** El color de una nota según cuánto sacó de lo que valía: verde bien, ámbar justo, rojo por debajo. */
function tint(points: number, maxPoints: number, passingGrade: number) {
  const share = maxPoints > 0 ? points / maxPoints : 0;
  if (share >= 0.8) return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (share * 100 >= passingGrade) return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-red-200 bg-red-50 text-red-700";
}

/** Los tramos de la gráfica «Cómo va el grupo» (nota del parcial o la proyección). */
const BUCKETS = [
  { label: "Menos de 60", short: "<60", min: 0, color: "bg-red-400" },
  { label: "De 60 a 69", short: "60–69", min: 60, color: "bg-orange-400" },
  { label: "De 70 a 79", short: "70–79", min: 70, color: "bg-amber-400" },
  { label: "De 80 a 89", short: "80–89", min: 80, color: "bg-emerald-400" },
  { label: "De 90 a 100", short: "90+", min: 90, color: "bg-emerald-600" },
] as const;

/** Aplica sobre los datos del servidor los cambios que siguen guardados en el dispositivo. */
function applyOps(book: GradebookDto, ops: SyncOp[]) {
  let activities = [...book.activities];
  const scores: Scores = Object.fromEntries(book.students.map((s) => [s.studentId, { ...s.scores }]));
  for (const op of ops) {
    if (op.kind === "activity.put") {
      const { input } = op;
      if (input.assignmentId !== book.assignment.id) continue;
      activities = activities.filter((a) => a.id !== input.id);
      if (input.periodId === book.period.id) {
        activities.push({ id: input.id, name: input.name, maxPoints: input.maxPoints, date: input.date });
      }
    } else if (op.kind === "activity.delete") {
      activities = activities.filter((a) => a.id !== op.id);
    } else if (op.kind === "scores.put") {
      for (const e of op.input.entries) {
        const own = scores[e.studentId];
        if (own) own[op.input.activityId] = e.points;
      }
    }
  }
  return { activities: sortActivities(activities), scores };
}

const sortActivities = (list: ActivityDto[]) => [...list].sort((a, b) => a.date.localeCompare(b.date));

/** Qué alumnos se ven: todos, los que tienen notas sin poner o los que van reprobando. */
const VIEWS = { todos: "Todos", pendientes: "Notas sin poner", reprobando: "Van reprobando" } as const;
type View = keyof typeof VIEWS;

export function Gradebook({ owner, book }: { owner: string; book: GradebookDto }) {
  const scope = `notas:${book.assignment.id}`;
  const initial = useMemo(() => applyOps(book, []), [book]);
  const [activities, setActivities] = useState(initial.activities);
  const [scores, setScores] = useState<Scores>(initial.scores);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<ActivityDto | "nueva" | null>(null);
  // Buscar y filtrar solo cambia qué filas se ven; las notas se guardan igual, también sin internet.
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("todos");

  useEffect(() => {
    startSync(owner);
    let alive = true;
    pendingFor(owner, scope)
      .then((records) => {
        if (!alive || records.length === 0) return;
        const applied = applyOps(
          book,
          records.map((r) => r.op),
        );
        setActivities(applied.activities);
        setScores(applied.scores);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [owner, scope, book]);

  const possible = activities.reduce((acc, a) => acc + a.maxPoints, 0);
  const rows = book.students.map((s, i) => {
    const own = scores[s.studentId] ?? {};
    const result = periodGrade(activities, own);
    const atRisk =
      result.projected !== null &&
      result.possible >= RISK_RULES.minPointsToProject &&
      result.projected < book.passingGrade;
    // El número de lista es el de la lista completa, aunque se filtre.
    return { ...s, ...result, scores: own, atRisk, number: i + 1 };
  });
  const missing = rows.reduce((acc, r) => acc + r.missing, 0);
  const atRisk = rows.filter((r) => r.atRisk).length;
  const pendingStudents = rows.filter((r) => r.missing > 0).length;
  // La nota de cada alumno (o su proyección si todavía no se reparten los 100 puntos), para el promedio y la gráfica.
  const marks = rows.map((r) => r.grade ?? r.projected).filter((g): g is number => g !== null);
  const average = marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : null;
  const trimmed = query.trim();
  const visible = rows.filter((r) => {
    if (view === "pendientes" && r.missing === 0) return false;
    if (view === "reprobando" && !r.atRisk) return false;
    // Un número solo busca ese número de lista (el 1 no trae al 10 ni al 21).
    return /^\d+$/.test(trimmed) ? r.number === Number(trimmed) : matchesSearch(r.name, trimmed);
  });
  const filtering = trimmed !== "" || view !== "todos";
  const canEdit = book.canEdit;

  function commitScore(studentId: string, activity: ActivityDto, text: string) {
    const key = cellKey(studentId, activity.id);
    const clean = text.trim().replace(",", ".");
    const points = clean === "" ? null : Math.round(Number(clean) * 100) / 100;
    const nextErrors = { ...errors };
    delete nextErrors[key];
    if (points !== null && (!Number.isFinite(points) || points < 0 || points > activity.maxPoints)) {
      setErrors({ ...nextErrors, [key]: `Escribe un número de 0 a ${activity.maxPoints}` });
      return;
    }
    setErrors(nextErrors);
    setDrafts(({ [key]: _, ...rest }) => rest);
    if ((scores[studentId]?.[activity.id] ?? null) === points) return;
    setScores((prev) => ({ ...prev, [studentId]: { ...prev[studentId], [activity.id]: points } }));
    void record(owner, [
      {
        key: `score:${activity.id}:${studentId}`,
        scope,
        op: { kind: "scores.put", input: { activityId: activity.id, entries: [{ studentId, points }] } },
      },
    ]);
  }

  function removeActivity(activity: ActivityDto) {
    if (!window.confirm(`¿Borrar "${activity.name}" y todas sus notas?`)) return;
    setActivities((prev) => prev.filter((a) => a.id !== activity.id));
    setScores((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([studentId, own]) => {
          const { [activity.id]: _, ...rest } = own;
          return [studentId, rest];
        }),
      ),
    );
    setEditing(null);
    void record(
      owner,
      [{ key: `act:${activity.id}`, scope, op: { kind: "activity.delete", id: activity.id } }],
      [`score:${activity.id}:`],
    );
  }

  function focusCell(row: number, col: number) {
    const next = document.querySelector<HTMLInputElement>(`[data-cell="${row}:${col}"]`);
    next?.focus();
    next?.select();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SyncStatus />
        {canEdit && (
          <button type="button" className="btn-primary" onClick={() => setEditing("nueva")}>
            Nueva actividad
          </button>
        )}
      </div>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="grid grid-cols-2 gap-3">
          <Summary
            label="Promedio del grupo"
            value={average ?? "—"}
            tone={average === null ? "neutral" : average < book.passingGrade ? "alert" : "ok"}
          />
          <Summary label="Puntos repartidos" value={`${possible} / 100`}>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full ${possible >= 100 ? "bg-brand-500" : "bg-amber-400"}`}
                style={{ width: `${Math.min(possible, 100)}%` }}
              />
            </div>
          </Summary>
          <Summary label="Notas sin poner" value={missing} tone={missing > 0 ? "warn" : "ok"} />
          <Summary label="Van reprobando" value={atRisk} tone={atRisk > 0 ? "alert" : "ok"} />
        </div>
        <GroupChart marks={marks} closesOn={book.period.closesOn} />
      </section>

      {editing && (
        <ActivityForm
          key={editing === "nueva" ? "nueva" : editing.id}
          book={book}
          activity={editing === "nueva" ? null : editing}
          used={possible - (editing === "nueva" ? 0 : editing.maxPoints)}
          highestScore={editing === "nueva" ? 0 : Math.max(0, ...rows.map((r) => r.scores[editing.id] ?? 0))}
          onCancel={() => setEditing(null)}
          onDelete={editing === "nueva" ? undefined : () => removeActivity(editing)}
          onSave={(activity) => {
            setActivities((prev) => sortActivities([...prev.filter((a) => a.id !== activity.id), activity]));
            setEditing(null);
            void record(owner, [
              {
                key: `act:${activity.id}`,
                scope,
                op: {
                  kind: "activity.put",
                  input: { ...activity, assignmentId: book.assignment.id, periodId: book.period.id },
                },
              },
            ]);
          }}
        />
      )}

      <section className="card overflow-hidden">
        {book.students.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Al volver a tocar el buscador se selecciona lo escrito: el siguiente nombre lo reemplaza.
              onFocus={(e) => e.target.select()}
              placeholder="Buscar alumno por nombre o número de lista"
              aria-label="Buscar alumno"
              autoComplete="off"
              className="input min-w-56 flex-1 sm:max-w-sm"
            />
            {(Object.keys(VIEWS) as View[]).map((v) => {
              const count = v === "todos" ? rows.length : v === "pendientes" ? pendingStudents : atRisk;
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    view === v
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {VIEWS[v]} ({count})
                </button>
              );
            })}
            {filtering && (
              <span className="text-xs text-slate-500">
                {visible.length} de {rows.length}
              </span>
            )}
          </div>
        )}
        {book.students.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            Esta sección todavía no tiene alumnos matriculados.
          </p>
        ) : visible.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            <p>
              {view === "pendientes" && !trimmed
                ? "Todos los alumnos tienen todas sus notas."
                : view === "reprobando" && !trimmed
                  ? "Nadie va reprobando con lo evaluado hasta ahora."
                  : "Ningún alumno coincide con la búsqueda."}
            </p>
            <button
              type="button"
              className="mt-2 font-semibold text-brand-700 hover:underline"
              onClick={() => {
                setQuery("");
                setView("todos");
              }}
            >
              Ver la lista completa
            </button>
          </div>
        ) : (
          // Con alto máximo, la fila de actividades queda fija arriba al bajar por la lista.
          <div className="max-h-[75vh] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="sticky left-0 top-0 z-30 min-w-48 border-b border-slate-200 bg-slate-50 px-3 py-2 font-semibold uppercase tracking-wide">
                    Alumno
                  </th>
                  {activities.map((a) => (
                    <th
                      key={a.id}
                      className="sticky top-0 z-20 min-w-24 border-b border-slate-200 bg-slate-50 px-2 py-2 align-bottom"
                    >
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => setEditing(a)}
                          className="block w-full text-left hover:text-brand-700"
                          title="Editar actividad"
                        >
                          <ActivityHead activity={a} />
                        </button>
                      ) : (
                        <ActivityHead activity={a} />
                      )}
                    </th>
                  ))}
                  <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-3 py-2 text-right font-semibold uppercase tracking-wide">
                    Acumulado
                  </th>
                  <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-3 py-2 text-right font-semibold uppercase tracking-wide">
                    Nota
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r, row) => (
                  <tr key={r.studentId} className={r.atRisk ? "bg-red-50/50" : undefined}>
                    <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-3 py-2">
                      <span className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">
                          {r.number}.
                        </span>
                        <StudentPhoto
                          id={r.studentId}
                          name={r.name}
                          photoVersion={r.photoVersion}
                          size="xs"
                        />
                        <span className="min-w-36">
                          <span className="block font-medium text-slate-900">{r.name}</span>
                          {r.atRisk && (
                            <span className="mt-0.5 inline-block rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                              En riesgo
                            </span>
                          )}
                        </span>
                      </span>
                    </td>
                    {activities.map((a, col) => {
                      const key = cellKey(r.studentId, a.id);
                      const value = r.scores[a.id];
                      if (!canEdit) {
                        return (
                          <td key={a.id} className="border-b border-slate-100 px-1 py-1 tabular-nums">
                            {value === null || value === undefined ? (
                              <span className="px-2 text-slate-300">—</span>
                            ) : (
                              <span
                                className={`inline-block w-20 rounded-md border px-2 py-1.5 text-right font-semibold ${tint(
                                  value,
                                  a.maxPoints,
                                  book.passingGrade,
                                )}`}
                              >
                                {value}
                              </span>
                            )}
                          </td>
                        );
                      }
                      return (
                        <td key={a.id} className="border-b border-slate-100 px-1 py-1">
                          <input
                            data-cell={`${row}:${col}`}
                            inputMode="decimal"
                            autoComplete="off"
                            aria-label={`${r.name}, ${a.name} (de ${a.maxPoints})`}
                            aria-invalid={Boolean(errors[key])}
                            title={errors[key]}
                            value={drafts[key] ?? fmt(value)}
                            onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                            onBlur={(e) => commitScore(r.studentId, a, e.target.value)}
                            onKeyDown={(e) => {
                              // Enter o ↓ bajan al siguiente alumno, ↑ sube (como en una hoja de cálculo).
                              if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
                                e.preventDefault();
                                commitScore(r.studentId, a, e.currentTarget.value);
                                focusCell(e.key === "ArrowUp" ? row - 1 : row + 1, col);
                              } else if (e.key === "Escape") {
                                setDrafts(({ [key]: _, ...rest }) => rest);
                              }
                            }}
                            className={`w-20 rounded-md border px-2 py-1.5 text-right font-semibold tabular-nums outline-none focus:border-brand-500 focus:bg-white focus:text-slate-900 focus:ring-2 focus:ring-brand-100 ${
                              errors[key]
                                ? "border-red-400 bg-red-50"
                                : value === null || value === undefined || key in drafts
                                  ? "border-slate-200 font-normal"
                                  : tint(value, a.maxPoints, book.passingGrade)
                            }`}
                          />
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap border-b border-slate-100 px-3 py-2 text-right tabular-nums text-slate-600">
                      {r.points} <span className="text-xs text-slate-400">de {r.possible}</span>
                    </td>
                    <td className="whitespace-nowrap border-b border-slate-100 px-3 py-2 text-right tabular-nums">
                      {r.grade !== null ? (
                        <strong className={r.grade < book.passingGrade ? "text-red-700" : "text-slate-900"}>
                          {r.grade}
                        </strong>
                      ) : r.projected !== null ? (
                        <span
                          className={r.atRisk ? "text-red-700" : "text-slate-500"}
                          title="Proyección en base 100 con lo evaluado hasta ahora"
                        >
                          ≈ {r.projected}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {activities.length === 0 && book.students.length > 0 && (
          <p className="border-t border-slate-100 px-4 py-4 text-sm text-slate-500">
            {canEdit
              ? "Agrega la primera actividad del parcial (tarea, prueba, trabajo, examen…) y reparte los 100 puntos."
              : "El maestro todavía no ha registrado actividades en este parcial."}
          </p>
        )}
      </section>
      <p className="text-xs text-slate-500">
        Nota mínima para aprobar: {book.passingGrade}. «≈» es la proyección en base 100 con lo evaluado hasta
        ahora; la nota del parcial queda cuando se reparten los 100 puntos.
        {canEdit &&
          " Las notas se guardan solas al salir de cada casilla (Enter o ↓ pasan al siguiente alumno, ↑ al anterior)."}{" "}
        Colores: verde, 80 % o más de lo que vale la actividad; ámbar, aprobada; rojo, por debajo de la nota
        mínima.
      </p>
    </div>
  );
}

function ActivityHead({ activity }: { activity: ActivityDto }) {
  return (
    <>
      <span className="block truncate font-semibold normal-case text-slate-700" title={activity.name}>
        {activity.name}
      </span>
      <span className="block font-normal tabular-nums">
        {activity.maxPoints} pts · {formatDay(activity.date).replace(/ de \d{4}$/, "")}
      </span>
    </>
  );
}

/** «Cómo va el grupo»: cuántos alumnos hay en cada tramo de nota, en barras de color. */
function GroupChart({ marks, closesOn }: { marks: number[]; closesOn: string }) {
  const counts = BUCKETS.map(
    (b, i) =>
      marks.filter((m) => m >= b.min && (i === BUCKETS.length - 1 || m < (BUCKETS[i + 1]?.min ?? 101)))
        .length,
  );
  const top = Math.max(1, ...counts);
  return (
    <div className="card flex flex-col p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Cómo va el grupo</p>
        <p className="text-xs text-slate-500">Cierre de notas: {formatDay(closesOn)}</p>
      </div>
      {marks.length === 0 ? (
        <p className="mt-4 flex-1 text-sm text-slate-500">
          Cuando pongas las primeras notas, aquí verás cuántos alumnos van en cada tramo.
        </p>
      ) : (
        <ul className="mt-3 flex flex-1 items-end gap-2" aria-label="Alumnos por tramo de nota">
          {BUCKETS.map((b, i) => (
            <li key={b.short} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs font-semibold tabular-nums text-slate-700">{counts[i]}</span>
              <span
                aria-hidden="true"
                className={`block w-full rounded-t-md ${counts[i] ? b.color : "bg-slate-100"}`}
                style={{ height: `${8 + ((counts[i] ?? 0) / top) * 64}px` }}
              />
              <span className="text-[10px] tabular-nums text-slate-500">
                <span aria-hidden="true">{b.short}</span>
                <span className="sr-only">
                  {b.label}: {counts[i]} {counts[i] === 1 ? "alumno" : "alumnos"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Summary({
  label,
  value,
  tone = "neutral",
  children,
}: {
  label: string;
  value: string | number;
  tone?: "neutral" | "ok" | "warn" | "alert";
  children?: React.ReactNode;
}) {
  const color = {
    neutral: "text-slate-900",
    ok: "text-brand-700",
    warn: "text-amber-700",
    alert: "text-red-700",
  }[tone];
  return (
    <div className="card p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${color}`}>{value}</p>
      {children}
    </div>
  );
}

function ActivityForm({
  book,
  activity,
  used,
  highestScore,
  onSave,
  onCancel,
  onDelete,
}: {
  book: GradebookDto;
  activity: ActivityDto | null;
  /** Puntos que ya reparten las demás actividades. */
  used: number;
  highestScore: number;
  onSave: (activity: ActivityDto) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const available = 100 - used;
  const defaultDate = clamp(localToday(), book.period.startsOn, book.period.closesOn);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      id: activity?.id ?? newId(),
      assignmentId: book.assignment.id,
      periodId: book.period.id,
      name: String(form.get("name") ?? ""),
      maxPoints: String(form.get("maxPoints") ?? "").replace(",", "."),
      date: String(form.get("date") ?? ""),
    };
    const parsed = activityInputSchema.safeParse(input);
    const next: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
    } else {
      if (parsed.data.maxPoints > available) {
        next.maxPoints =
          available > 0
            ? `Solo quedan ${available} puntos por repartir en este parcial`
            : "Ya se repartieron los 100 puntos del parcial";
      } else if (parsed.data.maxPoints < highestScore) {
        next.maxPoints = `Hay notas de ${highestScore}; el valor no puede ser menor`;
      }
    }
    setErrors(next);
    if (Object.keys(next).length || !parsed.success) return;
    const { id, name, maxPoints, date } = parsed.data;
    onSave({ id, name, maxPoints, date });
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-4" noValidate aria-label="Actividad">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
          {activity ? "Editar actividad" : "Nueva actividad"}
        </h2>
        <span className="text-xs text-slate-500">
          {available > 0 ? `Quedan ${available} de 100 puntos` : "Parcial completo (100 puntos)"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_11rem]">
        <FormInput
          label="Actividad"
          name="name"
          defaultValue={activity?.name}
          placeholder="Tarea 1"
          error={errors.name}
        />
        <FormInput
          label="Vale (puntos)"
          name="maxPoints"
          inputMode="decimal"
          defaultValue={
            activity ? String(activity.maxPoints) : available > 0 ? String(Math.min(available, 10)) : ""
          }
          error={errors.maxPoints}
        />
        <FormInput
          label="Fecha"
          name="date"
          type="date"
          defaultValue={activity?.date ?? defaultDate}
          min={book.period.startsOn}
          max={book.period.closesOn}
          error={errors.date}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-primary">
          {activity ? "Guardar cambios" : "Agregar actividad"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        {onDelete && (
          <button
            type="button"
            className="ml-auto text-sm font-semibold text-red-700 hover:underline"
            onClick={onDelete}
          >
            Borrar actividad
          </button>
        )}
      </div>
    </form>
  );
}

function FormInput({
  label,
  name,
  error,
  ...input
}: { label: string; name: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = `actividad-${name}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input id={id} name={name} className="input" aria-invalid={Boolean(error)} {...input} />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
