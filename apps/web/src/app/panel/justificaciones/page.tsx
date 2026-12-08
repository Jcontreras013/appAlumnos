import { EXCUSE_STATUS_LABELS, formatDay, formatFileSize } from "@escolar/shared";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { EXCUSE_STATUS_STYLES, excuseRange } from "@/lib/excuses";
import { ReviewButtons } from "./review-buttons";

export const metadata: Metadata = { title: "Justificaciones" };

/**
 * Justificaciones de faltas que mandan las familias. Al maestro le llegan las de sus secciones; la
 * oficina ve todas. Al aceptar, las faltas de esos días pasan a «Ausencia justificada».
 */
export default async function ExcusesPage() {
  const session = await requireRole("admin", "coordinador", "secretaria", "docente");
  const [pending, reviewed] = await Promise.all([
    academic.excuses(session.accessToken, "pendientes"),
    academic.excuses(session.accessToken, "revisadas"),
  ]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Justificaciones de faltas</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Las familias avisan desde el teléfono por qué faltó su hijo y suben la constancia. Al aceptar, las
          faltas de esos días quedan como «Ausencia justificada» (también las que se pasen después).
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Por revisar · {pending.length}
        </h2>
        {pending.length === 0 ? (
          <EmptyState kind="general" title="No hay justificaciones por revisar">
            Cuando una familia justifique una falta, aparecerá aquí y te avisaremos en el teléfono.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {pending.map((e) => (
              <li key={e.id} className="card space-y-3 p-4">
                <div>
                  <p className="font-semibold text-slate-900">{e.studentName}</p>
                  <p className="text-xs text-slate-500">
                    {e.sectionLabel ?? "Sin sección"} · {excuseRange(e)} · envió {e.submittedByName}
                  </p>
                </div>
                <p className="text-sm text-slate-700">{e.reason}</p>
                <p className="text-xs text-slate-500">
                  {e.absentDays.length
                    ? `Faltas en la lista: ${e.absentDays.map(formatDay).join(", ")}`
                    : "Todavía no hay faltas en la lista para esos días (la familia avisó antes)."}
                </p>
                {e.file &&
                  (e.file.contentType.startsWith("image/") ? (
                    <a
                      href={`/panel/justificaciones/archivo/${e.id}`}
                      target="_blank"
                      rel="noopener"
                      className="block"
                    >
                      {/* biome-ignore lint/performance/noImgElement: la foto viene por la ruta protegida del panel */}
                      <img
                        src={`/panel/justificaciones/archivo/${e.id}`}
                        alt={`Constancia de ${e.studentName}`}
                        className="max-h-56 rounded-lg border border-slate-200 object-contain"
                      />
                    </a>
                  ) : (
                    <a
                      href={`/panel/justificaciones/archivo/${e.id}`}
                      target="_blank"
                      rel="noopener"
                      className="text-sm font-medium text-brand-700 hover:underline"
                    >
                      Ver constancia ({e.file.name}, {formatFileSize(e.file.size)})
                    </a>
                  ))}
                <ReviewButtons id={e.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {reviewed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Revisadas hace poco
          </h2>
          <ul className="card divide-y divide-slate-200">
            {reviewed.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {e.studentName} <span className="font-normal text-slate-500">· {excuseRange(e)}</span>
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {e.reason}
                    {e.reviewedByName && ` · revisó ${e.reviewedByName}`}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${EXCUSE_STATUS_STYLES[e.status]}`}
                >
                  {EXCUSE_STATUS_LABELS[e.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
