import { NURSE_OUTCOME_LABELS, type NurseOutcome } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { formatVisitTimeIn } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";

const WHEN = new Intl.DateTimeFormat("es-HN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Tegucigalpa",
});

/** «mié, 11 nov, 9:40 a. m.» en hora de Honduras. */
export const visitTime = (iso: string) => WHEN.format(new Date(iso));

const OUTCOME_TONE: Record<NurseOutcome, string> = {
  regreso_a_clase: "bg-emerald-50 text-emerald-800",
  descanso: "bg-slate-100 text-slate-700",
  enviado_a_casa: "bg-amber-50 text-amber-800",
  referido: "bg-amber-50 text-amber-800",
  emergencia: "bg-red-50 text-red-800",
};

export function OutcomeTag({ outcome, label }: { outcome: NurseOutcome; label?: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${OUTCOME_TONE[outcome]}`}>
      {label ?? NURSE_OUTCOME_LABELS[outcome]}
    </span>
  );
}

interface Visit {
  id: string;
  occurredAt: string;
  reason: string;
  care: string | null;
  medication: string | null;
  temperature: number | null;
  outcome: NurseOutcome;
  byName: string;
  studentId?: string;
  studentName?: string;
  sectionLabel?: string | null;
  familyNotified?: boolean;
}

/** Visitas a enfermería: la ve el personal (con el alumno) y la familia (las de su hijo). */
export async function NurseVisitList({
  visits,
  showStudent = false,
}: {
  visits: Visit[];
  showStudent?: boolean;
}) {
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.family.health;
  return (
    <ul className="divide-y divide-slate-100">
      {visits.map((v) => (
        <li key={v.id} className="space-y-1 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {showStudent && v.studentId && (
              <Link
                href={`/panel/enfermeria/${v.studentId}` as Route}
                className="font-medium text-slate-900 hover:text-brand-700"
              >
                {v.studentName}
              </Link>
            )}
            {showStudent && v.sectionLabel && (
              <span className="text-xs text-slate-500">{v.sectionLabel}</span>
            )}
            <span className="text-xs text-slate-500">{formatVisitTimeIn(locale, v.occurredAt)}</span>
            <OutcomeTag outcome={v.outcome} label={all.family.labels.nurseOutcome[v.outcome]} />
            {v.familyNotified && <span className="text-xs text-slate-500">{t.familyNotified}</span>}
          </div>
          <p className="text-slate-800">
            <span className="font-medium">{t.reason}</span> {v.reason}
            {v.temperature !== null && <span className="text-slate-500"> · {v.temperature} °C</span>}
          </p>
          {v.care && (
            <p className="text-slate-600">
              <span className="font-medium">{t.care}</span> {v.care}
            </p>
          )}
          {v.medication && (
            <p className="text-slate-600">
              <span className="font-medium">{t.medication}</span> {v.medication}
            </p>
          )}
          <p className="text-xs text-slate-400">{t.seenBy(v.byName)}</p>
        </li>
      ))}
    </ul>
  );
}
