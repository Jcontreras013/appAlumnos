"use client";

import {
  ATTENDANCE_LABELS,
  ATTENDANCE_STATUSES,
  type AttendanceSheetDto,
  type AttendanceStatus,
  addDays,
  formatDay,
  matchesSearch,
} from "@escolar/shared";
import { useEffect, useRef, useState } from "react";
import { SyncStatus } from "@/components/offline";
import { StudentPhoto } from "@/components/student-photo";
import { localToday } from "@/lib/offline/ids";
import { pendingFor, record, startSync } from "@/lib/offline/sync";
import { AttendanceDone } from "./attendance-done";

type Statuses = Record<string, AttendanceStatus | null>;
type Student = AttendanceSheetDto["students"][number];

const SHORT: Record<AttendanceStatus, string> = { presente: "P", ausente: "A", tarde: "T", justificada: "J" };
const ACTIVE: Record<AttendanceStatus, string> = {
  presente: "bg-brand-600 text-white border-brand-600",
  ausente: "bg-red-600 text-white border-red-600",
  tarde: "bg-amber-500 text-white border-amber-500",
  justificada: "bg-sky-600 text-white border-sky-600",
};

// Las caras: el borde y el fondo dicen cómo quedó cada alumno; sin marcar, un borde punteado.
const CARD: Record<AttendanceStatus | "none", string> = {
  none: "border-dashed border-slate-300 bg-white",
  presente: "border-transparent bg-white shadow-sm",
  ausente: "border-red-300 bg-red-50",
  tarde: "border-amber-300 bg-amber-50",
  justificada: "border-sky-300 bg-sky-50",
};
const BADGE: Record<AttendanceStatus, string> = {
  presente: "bg-brand-600 text-white",
  ausente: "bg-red-600 text-white",
  tarde: "bg-amber-500 text-white",
  justificada: "bg-sky-600 text-white",
};
/** Cada toque en la foto: sin marcar o presente → ausente → tarde → presente. */
const NEXT: Record<AttendanceStatus | "none", AttendanceStatus> = {
  none: "ausente",
  presente: "ausente",
  ausente: "tarde",
  tarde: "presente",
  justificada: "presente",
};

/** Qué alumnos se ven: todos, los que faltan por marcar o los ausentes. */
const VIEWS = { todos: "Todos", sin_marcar: "Sin marcar", ausentes: "Ausentes" } as const;
type View = keyof typeof VIEWS;

/** Cómo se ven: las fotos en cuadrícula o la lista con los botones P, A, T y J. */
type Layout = "caras" | "lista";
const LAYOUT_KEY = "conecta:asistencia-vista";

/** Una copia guardada sin internet de más de 10 minutos puede ser de otro día. */
const STALE_MS = 10 * 60 * 1000;

/** «Gómez Ramírez, Valeria Sofía» → «Valeria Gómez». */
function shortName(name: string) {
  const [last, first] = name.split(",").map((part) => part.trim());
  if (!first) return name;
  return `${first.split(/\s+/)[0]} ${last?.split(/\s+/)[0] ?? ""}`.trim();
}

/** Un toque corto en el teléfono (si lo permite); en la computadora no hace nada. */
function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Sin vibración.
  }
}

export function AttendanceSheet({
  owner,
  sheet,
  requestedDate,
  renderedAt,
  serverToday,
}: {
  owner: string;
  sheet: AttendanceSheetDto;
  /** Hoy en Honduras según el servidor (no se calcula al renderizar: el servidor está en UTC). */
  serverToday: string;
  /** La fecha que pidió la dirección (?fecha=); null = hoy. */
  requestedDate: string | null;
  renderedAt: number;
}) {
  const sectionId = sheet.section.id;
  const fromServer = (): Statuses => Object.fromEntries(sheet.students.map((s) => [s.studentId, s.status]));
  const [date, setDate] = useState(sheet.date);
  const [statuses, setStatuses] = useState<Statuses>(fromServer);
  const [rolled, setRolled] = useState(false);
  // Buscar y filtrar solo cambia qué filas se ven: marcar sigue guardando igual, también sin internet.
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("todos");
  const [layout, setLayout] = useState<Layout>("caras");
  const [done, setDone] = useState<{ seconds: number | null } | null>(null);
  // Cuándo empezó a marcar en esta visita, para decirle en cuánto tiempo la pasó.
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LAYOUT_KEY);
      if (saved === "lista" || saved === "caras") setLayout(saved);
    } catch {
      // Sin almacenamiento: se queda en las caras.
    }
  }, []);

  function changeLayout(next: Layout) {
    setLayout(next);
    try {
      window.localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // Sin almacenamiento: solo por esta vez.
    }
  }

  useEffect(() => {
    startSync(owner);
    let day = sheet.date;
    let base: Statuses = Object.fromEntries(sheet.students.map((s) => [s.studentId, s.status]));
    // Se abrió "la lista de hoy" desde una copia guardada de otro día (sin internet): es la lista de hoy,
    // con los mismos alumnos y sin marcar.
    const today = localToday();
    if (!requestedDate && day < today && Date.now() - renderedAt > STALE_MS) {
      day = today;
      base = Object.fromEntries(sheet.students.map((s) => [s.studentId, null]));
      setRolled(true);
    }
    setDate(day);
    let alive = true;
    pendingFor(owner, `asistencia:${sectionId}:${day}`)
      .then((records) => {
        if (!alive) return;
        const next = { ...base };
        for (const r of records) {
          if (r.op.kind !== "attendance.put") continue;
          for (const e of r.op.input.entries) if (e.studentId in next) next[e.studentId] = e.status;
        }
        setStatuses(next);
      })
      .catch(() => setStatuses(base));
    return () => {
      alive = false;
    };
  }, [owner, sheet, sectionId, requestedDate, renderedAt]);

  function mark(entries: Array<{ studentId: string; status: AttendanceStatus }>) {
    if (!sheet.canEdit || entries.length === 0) return;
    startedAt.current ??= Date.now();
    setStatuses((prev) => {
      const next = { ...prev };
      for (const e of entries) next[e.studentId] = e.status;
      return next;
    });
    void record(
      owner,
      entries.map((e) => ({
        key: `att:${sectionId}:${date}:${e.studentId}`,
        scope: `asistencia:${sectionId}:${date}`,
        op: { kind: "attendance.put", input: { sectionId, date, entries: [e] } },
      })),
    );
  }

  function cycle(s: Student) {
    const next = NEXT[statuses[s.studentId] ?? "none"];
    buzz(next === "presente" ? 8 : 18);
    mark([{ studentId: s.studentId, status: next }]);
  }

  function finish() {
    buzz([15, 40, 25]);
    const seconds = startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : null;
    // Solo si la pasó de una vez: después de diez minutos ya no es «en cuántos segundos».
    setDone({ seconds: seconds !== null && seconds <= 600 ? seconds : null });
  }

  const totals = { presente: 0, ausente: 0, tarde: 0, justificada: 0, sin_registro: 0 };
  for (const s of sheet.students) totals[statuses[s.studentId] ?? "sin_registro"]++;
  // «Todos presentes» no marca a los suspendidos: la maestra decide cómo anotarlos.
  const unmarked = sheet.students.filter((s) => !statuses[s.studentId] && !s.suspendedUntil);
  // El número de lista es el de la lista completa, aunque se filtre.
  const visible = sheet.students
    .map((s, i) => ({ ...s, number: i + 1 }))
    .filter((s) => {
      const current = statuses[s.studentId] ?? null;
      if (view === "sin_marcar" && current) return false;
      if (view === "ausentes" && current !== "ausente") return false;
      // Un número solo busca ese número de lista (el 1 no trae al 10 ni al 21).
      const q = query.trim();
      return /^\d+$/.test(q) ? s.number === Number(q) : matchesSearch(s.name, q);
    });
  const filtering = query.trim() !== "" || view !== "todos";
  const today = rolled ? date : serverToday;
  const base = `/panel/cuaderno/asistencia/${sectionId}`;
  const marked = sheet.students.length - totals.sin_registro;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <a
            href={`${base}?fecha=${addDays(date, -1)}`}
            className="btn-secondary px-3 py-1.5"
            aria-label="Día anterior"
          >
            ←
          </a>
          <form className="flex items-center gap-1" action={base}>
            <input
              type="date"
              name="fecha"
              defaultValue={date}
              max={today}
              aria-label="Fecha"
              className="input w-40 py-1.5"
            />
            <button type="submit" className="btn-secondary px-3 py-1.5">
              Ver
            </button>
          </form>
          {date < today && (
            <a
              href={`${base}?fecha=${addDays(date, 1)}`}
              className="btn-secondary px-3 py-1.5"
              aria-label="Día siguiente"
            >
              →
            </a>
          )}
        </div>
        <SyncStatus />
      </div>

      <p className="text-sm font-medium text-slate-700">
        {date === today ? "Hoy, " : ""}
        {formatDay(date)}
        {rolled && (
          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
            Sin conexión: lista de hoy con los alumnos guardados
          </span>
        )}
      </p>

      {sheet.students.length > 0 && (
        // Fija arriba al desplazarse (bajo el encabezado del celular): busca al siguiente alumno sin volver al principio.
        <div className="sticky top-16 z-10 md:top-0 -mx-1 space-y-2 bg-slate-50/95 px-1 py-2 backdrop-blur">
          <div className="flex gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Al volver a tocar el buscador se selecciona lo escrito: el siguiente nombre lo reemplaza.
              onFocus={(e) => e.target.select()}
              placeholder="Buscar alumno por nombre o número de lista"
              aria-label="Buscar alumno"
              autoComplete="off"
              className="input min-w-0 flex-1"
            />
            <fieldset className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5">
              <legend className="sr-only">Cómo ver la lista</legend>
              {(["caras", "lista"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={layout === l}
                  onClick={() => changeLayout(l)}
                  className={`rounded-md px-3 text-xs font-semibold transition ${
                    layout === l ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {l === "caras" ? "Caras" : "Lista"}
                </button>
              ))}
            </fieldset>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(VIEWS) as View[]).map((v) => {
              const count =
                v === "todos"
                  ? sheet.students.length
                  : v === "sin_marcar"
                    ? totals.sin_registro
                    : totals.ausente;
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
                {visible.length} de {sheet.students.length}
              </span>
            )}
          </div>
        </div>
      )}

      {sheet.students.length === 0 ? (
        <p className="card p-8 text-center text-sm text-slate-500">
          Esta sección no tiene alumnos matriculados.
        </p>
      ) : visible.length === 0 ? (
        <div className="card p-6 text-center text-sm text-slate-500">
          <p>
            {view === "sin_marcar" && !query.trim()
              ? "Ya marcaste a todos los alumnos."
              : view === "ausentes" && !query.trim()
                ? "No hay ausentes marcados."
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
      ) : layout === "caras" ? (
        <section
          aria-label="Alumnos"
          className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
        >
          {visible.map((s) => {
            const current = statuses[s.studentId] ?? null;
            return (
              <button
                key={s.studentId}
                type="button"
                disabled={!sheet.canEdit}
                onClick={() => cycle(s)}
                aria-label={`${s.name}: ${current ? ATTENDANCE_LABELS[current] : "sin marcar"}${
                  sheet.canEdit ? ". Toca para cambiar" : ""
                }`}
                className={`relative flex flex-col items-center rounded-2xl border-2 px-1.5 pb-2 pt-3 text-center transition active:scale-95 disabled:cursor-default disabled:active:scale-100 ${
                  CARD[current ?? "none"]
                }`}
              >
                {current && (
                  <span
                    aria-hidden="true"
                    className={`absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full text-[11px] font-bold ${BADGE[current]}`}
                  >
                    {current === "presente" ? "✓" : SHORT[current]}
                  </span>
                )}
                <span className="absolute left-2 top-1.5 text-[10px] tabular-nums text-slate-400">
                  {s.number}
                </span>
                <StudentPhoto
                  id={s.studentId}
                  name={s.name}
                  photoVersion={s.photoVersion}
                  size="lg"
                  className={`sm:size-20 ${current === "ausente" ? "opacity-60 grayscale" : ""}`}
                />
                <span className="mt-1.5 line-clamp-2 text-xs font-semibold leading-tight text-slate-900">
                  {shortName(s.name)}
                </span>
                {s.suspendedUntil && (
                  <span className="mt-0.5 text-[10px] font-semibold text-amber-800">Suspendido</span>
                )}
              </button>
            );
          })}
        </section>
      ) : (
        <section className="card divide-y divide-slate-100">
          {visible.map((s) => {
            const current = statuses[s.studentId] ?? null;
            return (
              <div
                key={s.studentId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4"
              >
                {/* En el teléfono: foto y nombre completo arriba, los botones debajo a la derecha. */}
                <span className="flex w-full min-w-0 items-center gap-2.5 text-sm sm:w-auto sm:flex-1">
                  <span className="w-6 shrink-0 text-right tabular-nums text-slate-400">{s.number}.</span>
                  <StudentPhoto id={s.studentId} name={s.name} photoVersion={s.photoVersion} size="sm" />
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">{s.name}</span>
                    {s.suspendedUntil && (
                      <span className="ml-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        Suspendido hasta el {formatDay(s.suspendedUntil)}
                      </span>
                    )}
                  </span>
                </span>
                <fieldset className="ml-auto flex gap-1" disabled={!sheet.canEdit}>
                  <legend className="sr-only">Asistencia de {s.name}</legend>
                  {ATTENDANCE_STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={current === status}
                      aria-label={`${s.name}: ${ATTENDANCE_LABELS[status]}`}
                      title={ATTENDANCE_LABELS[status]}
                      onClick={() => mark([{ studentId: s.studentId, status }])}
                      className={`size-10 rounded-lg border text-sm font-bold transition disabled:cursor-default ${
                        current === status
                          ? ACTIVE[status]
                          : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {SHORT[status]}
                    </button>
                  ))}
                </fieldset>
              </div>
            );
          })}
        </section>
      )}

      <p className="text-xs text-slate-500">
        {layout === "caras"
          ? "Toca la foto de quien falte: un toque, ausente; dos, llegó tarde; tres, presente otra vez. Para justificar una ausencia, usa la lista."
          : "P = presente · A = ausente · T = llegó tarde (cuenta como asistencia) · J = ausencia justificada (no afecta su porcentaje)."}{" "}
        Cada toque se guarda en el dispositivo y se envía solo.
      </p>

      {sheet.students.length > 0 && (
        // Fija abajo (sobre la barra del celular): cómo va la lista y el botón para terminar.
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 md:bottom-4 print:hidden">
          <div className="flex items-center gap-3 rounded-2xl bg-[#0f172a] px-4 py-3 text-[#fff] shadow-xl ring-1 ring-[#fff]/10">
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="text-base font-bold tabular-nums">
                {totals.presente + totals.tarde}{" "}
                {totals.presente + totals.tarde === 1 ? "presente" : "presentes"}
                <span className="ml-1 text-sm font-medium text-[#fff]/60">de {sheet.students.length}</span>
              </p>
              <p className="truncate text-xs text-[#fff]/70">
                {[
                  totals.ausente && `${totals.ausente} ${totals.ausente === 1 ? "ausente" : "ausentes"}`,
                  totals.tarde && `${totals.tarde} tarde`,
                  totals.justificada &&
                    `${totals.justificada} ${totals.justificada === 1 ? "justificada" : "justificadas"}`,
                  totals.sin_registro && `${totals.sin_registro} sin marcar`,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Nadie falta"}
              </p>
            </div>
            {sheet.canEdit &&
              (unmarked.length > 0 ? (
                <button
                  type="button"
                  className="shrink-0 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-bold text-[#fff] shadow-sm transition hover:bg-brand-600 active:scale-95"
                  onClick={() => {
                    buzz(12);
                    mark(unmarked.map((s) => ({ studentId: s.studentId, status: "presente" })));
                  }}
                >
                  {marked === 0 ? "Todos presentes" : `Presentes los demás (${unmarked.length})`}
                </button>
              ) : (
                <button
                  type="button"
                  className="shrink-0 rounded-xl bg-[#fff] px-5 py-2.5 text-sm font-bold text-brand-700 shadow-sm transition hover:bg-[#fff]/90 active:scale-95"
                  onClick={finish}
                >
                  Listo ✓
                </button>
              ))}
          </div>
        </div>
      )}

      {done && (
        <AttendanceDone
          sectionLabel={sheet.section.label}
          seconds={done.seconds}
          totals={totals}
          absent={sheet.students
            .filter((s) => statuses[s.studentId] === "ausente")
            .map((s) => shortName(s.name))}
          streak={date === serverToday ? sheet.streak + 1 : null}
          onClose={() => setDone(null)}
        />
      )}
    </div>
  );
}
