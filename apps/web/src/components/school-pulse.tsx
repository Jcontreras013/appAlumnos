import {
  type AttendanceWeekDto,
  formatLempiras,
  type GradeProgressDto,
  type MonthCollectionDto,
  type SchoolFollowUpDto,
} from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { startConversationAction } from "@/app/panel/mensajes/actions";
import { CountUp } from "@/components/count-up";
import { ProgressRing, type RingTone } from "@/components/progress-ring";
import { RemindTeachers } from "@/components/remind-teachers";

const pct = (n: number) => Math.round(n * 100);

/** La asistencia en color: verde desde 95 %, ámbar desde 85 %, rojo por debajo. */
const attendanceTone = (rate: number | null): RingTone =>
  rate === null ? "none" : rate >= 0.95 ? "ok" : rate >= 0.85 ? "warn" : "bad";

function Gauge({
  href,
  value,
  tone,
  center,
  title,
  detail,
  label,
}: {
  href: Route;
  value: number;
  tone: RingTone;
  center: React.ReactNode;
  title: string;
  detail: string;
  label: string;
}) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-2xl p-3 transition hover:bg-slate-50">
      <ProgressRing value={value} tone={tone} size={72} stroke={8} label={label}>
        <span className="text-sm font-bold text-slate-900">{center}</span>
      </ProgressRing>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{detail}</span>
      </span>
    </Link>
  );
}

/**
 * «Pulso del centro»: de un vistazo, la asistencia de hoy, el cobro del mes, el avance de notas del
 * parcial y cuántos alumnos necesitan apoyo. Los números suben y los anillos se llenan al aparecer.
 */
export function PulseRings({
  follow,
  collection,
}: {
  follow: SchoolFollowUpDto;
  collection: MonthCollectionDto | null;
}) {
  const { attendance, gradeProgress, period, daysToClose } = follow;
  const risk = follow.studentsAtRisk.length;
  const collected = collection && collection.dueCents > 0 ? collection.paidCents / collection.dueCents : null;
  return (
    <div className="card grid gap-1 p-2 sm:grid-cols-2 xl:grid-cols-4">
      {attendance.dayOff ? (
        <Gauge
          href="/panel/calendario"
          value={0}
          tone="none"
          center="—"
          title="Hoy no hay clases"
          detail={attendance.dayOff.name}
          label="Hoy no hay clases"
        />
      ) : (
        <Gauge
          href="/panel/seguimiento"
          value={attendance.todayRate ?? 0}
          tone={attendanceTone(attendance.todayRate)}
          center={
            attendance.todayRate === null ? "—" : <CountUp value={pct(attendance.todayRate)} suffix="%" />
          }
          title="Asistencia de hoy"
          detail={`${attendance.sectionsRecordedToday} de ${attendance.sections} secciones pasaron lista`}
          label={`Asistencia de hoy: ${attendance.todayRate === null ? "sin datos" : `${pct(attendance.todayRate)} %`}`}
        />
      )}
      {collection && (
        <Gauge
          href="/panel/pagos"
          value={collected ?? 0}
          tone={collected === null ? "none" : collected >= 0.8 ? "ok" : collected >= 0.5 ? "warn" : "bad"}
          center={collected === null ? "—" : <CountUp value={pct(collected)} suffix="%" />}
          title="Cobro del mes"
          detail={
            collection.dueCents
              ? `${formatLempiras(collection.paidCents)} de ${formatLempiras(collection.dueCents)}`
              : "No vence ningún cobro este mes"
          }
          label={`Cobro del mes: ${collected === null ? "sin cobros" : `${pct(collected)} %`}`}
        />
      )}
      <Gauge
        href="/panel/seguimiento"
        value={gradeProgress.total ? gradeProgress.complete / gradeProgress.total : 0}
        tone={
          !gradeProgress.total
            ? "none"
            : gradeProgress.complete === gradeProgress.total
              ? "ok"
              : daysToClose !== null && daysToClose <= 7
                ? "warn"
                : "none"
        }
        center={
          <>
            <CountUp value={gradeProgress.complete} />/{gradeProgress.total}
          </>
        }
        title={`Notas del ${period?.name ?? "parcial"}`}
        detail={
          daysToClose === null || daysToClose < 0
            ? "Clases con las notas completas"
            : daysToClose === 0
              ? "El cierre es hoy"
              : `Cierre en ${daysToClose} ${daysToClose === 1 ? "día" : "días"}`
        }
        label={`Notas completas: ${gradeProgress.complete} de ${gradeProgress.total} clases`}
      />
      <Link
        href="/panel/seguimiento"
        className="flex items-center gap-3 rounded-2xl p-3 transition hover:bg-slate-50"
      >
        <span
          className={`grid size-[72px] shrink-0 place-items-center rounded-full text-2xl font-bold ${
            risk ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          <CountUp value={risk} />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-900">
            {risk === 1 ? "Alumno necesita apoyo" : "Alumnos necesitan apoyo"}
          </span>
          <span className="block text-xs text-slate-500">
            {risk ? "Por notas o por faltas" : "Ninguno por ahora"}
          </span>
        </span>
      </Link>
    </div>
  );
}

const WEEKDAY = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const weekdayOf = (iso: string) => WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()] ?? "";

function cellClass(rate: number | null) {
  if (rate === null) return "bg-slate-100 text-slate-400";
  if (rate >= 0.95) return "bg-emerald-500 text-[#fff]";
  if (rate >= 0.85) return "bg-amber-400 text-[#fff]";
  return "bg-red-500 text-[#fff]";
}

/**
 * El mapa de calor de la asistencia: cada sección por día de la semana, en verde, ámbar o rojo. Así se
 * ve de un golpe qué grado falta más y qué día (los lunes, los viernes…).
 */
export function AttendanceHeatmap({ week, today }: { week: AttendanceWeekDto; today: string }) {
  const rows = week.sections.filter((s) => s.rates.some((r) => r !== null));
  if (!rows.length) return null;
  // La sección que más preocupa esta semana, para decirlo en palabras.
  const averages = rows.map((s) => {
    const known = s.rates.filter((r): r is number => r !== null);
    return { label: s.label, avg: known.reduce((a, b) => a + b, 0) / known.length };
  });
  const worst = [...averages].sort((a, b) => a.avg - b.avg)[0];
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">Asistencia de la semana por sección</h3>
        {worst && worst.avg < 0.85 && (
          <p className="text-xs font-semibold text-red-700">
            {worst.label} va en {pct(worst.avg)} % esta semana
          </p>
        )}
      </div>
      <div className="overflow-x-auto p-3">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th scope="col" className="sr-only">
                Sección
              </th>
              {week.days.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className={`px-1 font-semibold ${d === today ? "text-brand-700" : "text-slate-500"}`}
                >
                  {weekdayOf(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.sectionId}>
                <th scope="row" className="whitespace-nowrap pr-2 text-left font-medium text-slate-700">
                  {s.label}
                </th>
                {s.rates.map((r, i) => (
                  <td
                    key={week.days[i]}
                    className={`h-8 min-w-11 rounded-lg text-center font-semibold tabular-nums ${cellClass(r)} ${
                      week.days[i] === today ? "ring-2 ring-brand-500 ring-offset-1" : ""
                    }`}
                  >
                    {r === null ? "·" : `${pct(r)}`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded bg-emerald-500" /> 95 % o más
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded bg-amber-400" /> 85 a 94 %
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded bg-red-500" /> menos de 85 %
          </span>
        </p>
      </div>
    </div>
  );
}

/**
 * El avance de notas del parcial por maestro: sus clases completas sobre el total, en barras. La
 * dirección puede escribirle a uno o recordarles a todos los atrasados de una vez.
 */
export function TeacherProgress({ items, canMessage }: { items: GradeProgressDto[]; canMessage: boolean }) {
  const byTeacher = new Map<string, { name: string; done: number; total: number }>();
  for (const i of items) {
    const t = byTeacher.get(i.assignment.teacherUserId) ?? {
      name: i.assignment.teacherName,
      done: 0,
      total: 0,
    };
    t.total++;
    if (i.complete) t.done++;
    byTeacher.set(i.assignment.teacherUserId, t);
  }
  if (!byTeacher.size) return null;
  const rows = [...byTeacher.entries()].sort(
    ([, a], [, b]) => a.done / a.total - b.done / b.total || a.name.localeCompare(b.name),
  );
  const late = rows.filter(([, t]) => t.done < t.total).length;
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">Avance de notas por maestro</h3>
        {canMessage && late > 0 && <RemindTeachers count={late} />}
      </div>
      <ul className="divide-y divide-slate-100">
        {rows.map(([userId, t]) => {
          const share = t.done / t.total;
          const color = share === 1 ? "#10b981" : share >= 0.5 ? "#f59e0b" : "#ef4444";
          return (
            <li key={userId} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-32 shrink-0 truncate text-sm font-medium text-slate-900 sm:w-40">
                {t.name}
              </span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                <span
                  className="barra block h-full rounded-full"
                  style={{ width: `${Math.max(4, share * 100)}%`, background: color }}
                />
              </span>
              <span className="w-10 shrink-0 text-right text-sm font-bold tabular-nums text-slate-900">
                {t.done}/{t.total}
              </span>
              {canMessage && t.done < t.total ? (
                <form action={startConversationAction} className="shrink-0">
                  <input type="hidden" name="userId" value={userId} />
                  <button type="submit" className="text-xs font-semibold text-brand-700 hover:underline">
                    Escribirle
                  </button>
                </form>
              ) : (
                <span className="w-14 shrink-0" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
