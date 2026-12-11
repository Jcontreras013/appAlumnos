import type { FamilyHealthDto } from "@escolar/shared";
import { Fold, FoldTag } from "@/components/fold";
import { NurseVisitList } from "@/components/nurse-visits";
import { getPanelT } from "@/lib/i18n/server";

/**
 * Salud del hijo para la familia: lo esencial de la ficha que lleva el centro y las veces que pasó por
 * enfermería (con lo que se le hizo y si se le dio algún medicamento).
 */
export async function FamilyHealth({ health }: { health: FamilyHealthDto }) {
  const t = (await getPanelT()).family.health;
  const record = [
    [t.bloodType, health.bloodType],
    [t.allergies, health.allergies],
    [t.conditions, health.conditions],
    [t.medications, health.medications],
  ] as const;
  const filled = record.some(([, v]) => v);
  if (!filled && health.visits.length === 0) return null;
  return (
    <Fold
      open={health.visits.length > 0}
      title={t.title}
      summary={health.visits.length > 0 ? <FoldTag>{t.visits(health.visits.length)}</FoldTag> : undefined}
    >
      {filled && (
        <dl className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2">
          {record.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className={`mt-0.5 text-sm ${value ? "text-slate-900" : "text-slate-400"}`}>
                {value ?? "—"}
              </dd>
            </div>
          ))}
          <p className="text-xs text-slate-500 sm:col-span-2">{t.changed}</p>
        </dl>
      )}
      {health.visits.length > 0 && <NurseVisitList visits={health.visits} />}
    </Fold>
  );
}
