import {
  type AttendanceStatus,
  addDays,
  type FamilyChildDto,
  mondayOf,
  todayInHonduras,
} from "@escolar/shared";
import { SubjectIcon } from "@/components/subject-icon";
import type { Messages } from "@/lib/i18n";
import { subjectStyle } from "@/lib/subject-style";

/**
 * Gráficas para que una familia entienda en segundos cómo va su hijo: el avance de cada materia
 * parcial por parcial y la asistencia de las últimas semanas en un calendario de colores.
 */

/** La nota de un parcial: la definitiva si ya se evaluó todo; si no, con lo que «va». */
function notaDe(g: { grade: number | null; projected: number | null } | undefined) {
  if (!g) return { valor: null, parcial: false };
  if (g.grade !== null) return { valor: g.grade, parcial: false };
  return { valor: g.projected, parcial: g.projected !== null };
}

type ChartTexts = Messages["family"]["charts"];

export function GradesTrend({ child, t }: { child: FamilyChildDto; t: ChartTexts }) {
  const { periods, subjects, passingGrade, period: vigente } = child;
  if (!subjects.length || !periods.length) return null;
  const orden = [...periods].sort((a, b) => a.number - b.number);
  // Hasta el parcial vigente: los que vienen todavía no tienen notas.
  const hasta = vigente ? orden.findIndex((p) => p.id === vigente.id) : orden.length - 1;
  const visibles = orden.slice(0, Math.max(0, hasta) + 1);

  // Promedio general de cada parcial (para la línea de arriba).
  const promedios = visibles.map((p) => {
    const vals = subjects.map((s) => notaDe(s.grades[p.id]).valor).filter((v): v is number => v !== null);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  });

  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 dark:bg-[#fff]/[0.05]">
        {t.progress}
      </h2>
      <div className="space-y-5 p-4">
        <LineaPromedio
          etiquetas={visibles.map((p) => p.name)}
          valores={promedios}
          minima={passingGrade}
          t={t}
        />
        <ul className="space-y-3">
          {subjects.map((s) => {
            const st = subjectStyle(s.subjectName);
            return (
              <li key={s.assignmentId} className="flex items-center gap-3">
                <SubjectIcon name={s.subjectName} size="sm" />
                <span className="w-28 shrink-0 truncate text-sm font-medium text-slate-800 sm:w-40">
                  {s.subjectName}
                </span>
                <div className="flex flex-1 items-end gap-1.5">
                  {visibles.map((p) => {
                    const { valor, parcial } = notaDe(s.grades[p.id]);
                    const bajo = valor !== null && valor < passingGrade;
                    return (
                      <div key={p.id} className="flex flex-1 flex-col items-center gap-0.5" title={p.name}>
                        <span
                          className={`text-xs font-semibold tabular-nums ${bajo ? "text-red-700" : "text-slate-700"}`}
                        >
                          {valor ?? "—"}
                        </span>
                        <div className="relative h-10 w-full overflow-hidden rounded-md bg-slate-100">
                          {valor !== null && (
                            <div
                              className="absolute inset-x-0 bottom-0 rounded-md"
                              style={{
                                height: `${escala(valor)}%`,
                                background: bajo ? "#ef4444" : st.hex,
                                opacity: parcial ? 0.55 : 1,
                              }}
                            />
                          )}
                          {/* Raya de la nota mínima */}
                          <div
                            className="absolute inset-x-0 border-t border-dashed border-slate-500/60"
                            style={{ bottom: `${escala(passingGrade)}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-slate-500">{romano(p.number) ?? p.name}</span>
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 border-t border-dashed border-slate-500" />{" "}
            {t.passingGrade(passingGrade)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-sm bg-slate-400 opacity-55" /> {t.inProgress}
          </span>
        </p>
      </div>
    </section>
  );
}

const romano = (n: number) => (["I", "II", "III", "IV", "V", "VI"] as const)[n - 1];

/** Las barras arrancan en 40 (no en 0): así se nota la diferencia entre un 69 y un 78. */
const escala = (v: number) => Math.max(6, Math.min(100, ((v - 40) / 60) * 100));

/** Línea del promedio general por parcial, con la nota mínima marcada. */
function LineaPromedio({
  etiquetas,
  valores,
  minima,
  t,
}: {
  etiquetas: string[];
  valores: Array<number | null>;
  minima: number;
  t: ChartTexts;
}) {
  const W = 320;
  const H = 120;
  const padX = 24;
  const top = 18;
  const bottom = 24;
  const n = Math.max(1, etiquetas.length);
  const x = (i: number) => (n === 1 ? W / 2 : padX + (i * (W - 2 * padX)) / (n - 1));
  // Escala ajustada a las notas (y a la mínima), para que se note si sube o baja.
  const conNota = valores.filter((v): v is number => v !== null);
  const min = Math.max(0, Math.min(minima - 10, ...conNota.map((v) => v - 8)));
  const max = Math.min(100, Math.max(minima + 10, ...conNota.map((v) => v + 6)));
  const y = (v: number) => top + ((max - Math.min(max, Math.max(min, v))) * (H - top - bottom)) / (max - min);
  const puntos = valores.map((v, i) => (v === null ? null : { x: x(i), y: y(v), v }));
  const trazo = puntos
    .filter((p): p is { x: number; y: number; v: number } => p !== null)
    .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const ultimo = [...valores].reverse().find((v) => v !== null) ?? null;
  return (
    <div>
      <p className="text-sm text-slate-600">
        {t.overall}{" "}
        {ultimo !== null && (
          <strong className={ultimo < minima ? "text-red-700" : "text-slate-900"}>
            {t.goingWith(ultimo)}
          </strong>
        )}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-32 w-full" role="img" aria-label={t.overallAria}>
        <line
          x1={0}
          x2={W}
          y1={y(minima)}
          y2={y(minima)}
          stroke="var(--color-slate-400)"
          strokeDasharray="4 4"
        />
        <text x={2} y={y(minima) + 11} textAnchor="start" fontSize="9" fill="var(--color-slate-500)">
          {t.passingShort(minima)}
        </text>
        {trazo && (
          <path
            d={trazo}
            fill="none"
            stroke="var(--color-brand-600, #0f766e)"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {puntos.map(
          (p, i) =>
            p && (
              <g key={etiquetas[i]}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={5}
                  fill="white"
                  stroke="var(--color-brand-600, #0f766e)"
                  strokeWidth={3}
                />
                <text
                  x={p.x}
                  y={p.y - 9}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill={p.v < minima ? "var(--color-red-700)" : "var(--color-slate-900)"}
                >
                  {p.v}
                </text>
              </g>
            ),
        )}
        {etiquetas.map((e, i) => (
          <text key={e} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--color-slate-500)">
            {e}
          </text>
        ))}
      </svg>
    </div>
  );
}

const COLOR_DIA: Record<AttendanceStatus, string> = {
  presente: "bg-emerald-500 text-white",
  ausente: "bg-red-500 text-white",
  tarde: "bg-amber-400 text-amber-950",
  justificada: "bg-sky-400 text-white",
};

export function AttendanceCalendar({
  child,
  self,
  t: texts,
}: {
  child: FamilyChildDto;
  self: boolean;
  t: Messages["family"];
}) {
  const t = texts.charts;
  const labels = texts.labels.attendance;
  const { attendance } = child;
  const today = todayInHonduras();
  const dias = [...attendance.classDays].sort((a, b) => a - b);
  const estado = new Map(attendance.days.map((d) => [d.date, d.status]));
  const primerLunes = addDays(mondayOf(today), -35);
  const semanas = Array.from({ length: 6 }, (_, w) => addDays(primerLunes, w * 7));
  const conteo = (s: AttendanceStatus) => attendance.days.filter((d) => d.status === s).length;

  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 dark:bg-[#fff]/[0.05]">
        {t.attendanceTitle}
      </h2>
      <div className="space-y-4 p-4">
        {attendance.days.length === 0 ? (
          <p className="text-sm text-slate-500">{t.noAttendance}</p>
        ) : (
          <>
            <table className="w-full table-fixed border-separate border-spacing-1.5 text-center">
              <thead>
                <tr className="text-[11px] font-semibold uppercase text-slate-500">
                  <th className="w-12" />
                  {dias.map((d) => (
                    <th key={d}>{t.weekdaysShort[d - 1]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {semanas.map((lunes) => {
                  const f = new Date(`${lunes}T12:00:00Z`);
                  return (
                    <tr key={lunes}>
                      <td className="text-left text-[11px] text-slate-500">
                        {t.dayMonth(f.getUTCDate(), t.monthsShort[f.getUTCMonth()] ?? "")}
                      </td>
                      {dias.map((d) => {
                        const fecha = addDays(lunes, d - 1);
                        const s = estado.get(fecha);
                        const futuro = fecha > today;
                        const num = Number(fecha.slice(8));
                        return (
                          <td key={d}>
                            <div
                              title={s ? `${fecha}: ${labels[s]}` : fecha}
                              className={`mx-auto grid aspect-square max-w-11 place-items-center rounded-lg text-xs font-semibold tabular-nums ${
                                s
                                  ? COLOR_DIA[s]
                                  : futuro
                                    ? "border border-dashed border-slate-200 text-slate-300"
                                    : "bg-slate-100 text-slate-400"
                              } ${fecha === today ? "ring-2 ring-slate-900 ring-offset-1" : ""}`}
                            >
                              {num}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
              {(["presente", "ausente", "tarde", "justificada"] as const).map((s) => (
                <li key={s} className="inline-flex items-center gap-1.5">
                  <span className={`inline-block size-3.5 rounded ${COLOR_DIA[s]}`} />
                  {s === "presente" ? t.attended(self) : labels[s]} ({conteo(s)})
                </li>
              ))}
              <li className="inline-flex items-center gap-1.5">
                <span className="inline-block size-3.5 rounded bg-slate-100" /> {t.notTaken}
              </li>
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
