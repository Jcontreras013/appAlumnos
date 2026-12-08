import type { FamilyHealthDto } from "@escolar/shared";
import { Fold, FoldTag } from "@/components/fold";
import { NurseVisitList } from "@/components/nurse-visits";

/**
 * Salud del hijo para la familia: lo esencial de la ficha que lleva el centro y las veces que pasó por
 * enfermería (con lo que se le hizo y si se le dio algún medicamento).
 */
export function FamilyHealth({ health }: { health: FamilyHealthDto }) {
  const record = [
    ["Tipo de sangre", health.bloodType],
    ["Alergias", health.allergies],
    ["Condiciones", health.conditions],
    ["Medicamentos", health.medications],
  ] as const;
  const filled = record.some(([, v]) => v);
  if (!filled && health.visits.length === 0) return null;
  return (
    <Fold
      open={health.visits.length > 0}
      title="Salud y enfermería"
      summary={
        health.visits.length > 0 ? (
          <FoldTag>
            {health.visits.length} {health.visits.length === 1 ? "visita" : "visitas"} a enfermería
          </FoldTag>
        ) : undefined
      }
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
          <p className="text-xs text-slate-500 sm:col-span-2">
            Si algo cambió (una alergia nueva, otro medicamento), avísale a la enfermería o a la secretaría.
          </p>
        </dl>
      )}
      {health.visits.length > 0 && <NurseVisitList visits={health.visits} />}
    </Fold>
  );
}
