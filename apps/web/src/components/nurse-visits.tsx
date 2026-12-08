import { NURSE_OUTCOME_LABELS, type NurseOutcome } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";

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

export function OutcomeTag({ outcome }: { outcome: NurseOutcome }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${OUTCOME_TONE[outcome]}`}>
      {NURSE_OUTCOME_LABELS[outcome]}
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
export function NurseVisitList({ visits, showStudent = false }: { visits: Visit[]; showStudent?: boolean }) {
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
            <span className="text-xs text-slate-500">{visitTime(v.occurredAt)}</span>
            <OutcomeTag outcome={v.outcome} />
            {v.familyNotified && <span className="text-xs text-slate-500">· Familia avisada</span>}
          </div>
          <p className="text-slate-800">
            <span className="font-medium">Motivo:</span> {v.reason}
            {v.temperature !== null && <span className="text-slate-500"> · {v.temperature} °C</span>}
          </p>
          {v.care && (
            <p className="text-slate-600">
              <span className="font-medium">Atención:</span> {v.care}
            </p>
          )}
          {v.medication && (
            <p className="text-slate-600">
              <span className="font-medium">Medicamento:</span> {v.medication}
            </p>
          )}
          <p className="text-xs text-slate-400">Atendió {v.byName}</p>
        </li>
      ))}
    </ul>
  );
}
