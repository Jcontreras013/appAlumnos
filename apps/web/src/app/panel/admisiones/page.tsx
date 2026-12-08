import {
  ADMISSION_STATUS_LABELS,
  ADMISSION_STATUSES,
  type AdmissionStatus,
  formatAdmissionCode,
  formatDate,
  formatPhone,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { publicOrigin } from "@/lib/oidc";
import { AdmissionSettingsForm, CopyLinkButton } from "./forms";
import { STATUS_TONE } from "./status";

export const metadata: Metadata = { title: "Admisiones" };

export default async function AdmissionsPage({ searchParams }: PageProps<"/panel/admisiones">) {
  const session = await requireRole("admin", "secretaria");
  const { estado } = await searchParams;
  const filter = ADMISSION_STATUSES.includes(estado as AdmissionStatus) ? (estado as AdmissionStatus) : null;
  const [inbox, settings, years, grades, origin] = await Promise.all([
    academic.admissions(session.accessToken),
    academic.admissionSettings(session.accessToken),
    academic.listYears(session.accessToken),
    academic.listGrades(session.accessToken),
    publicOrigin(),
  ]);
  const publicUrl = `${origin}/admision/${session.school?.slug ?? ""}`;
  // Por defecto, lo que falta decidir: nuevas, en revisión, en espera y aceptadas sin matricular.
  const items = filter
    ? inbox.items.filter((i) => i.status === filter)
    : inbox.items.filter((i) => i.status !== "rechazada" && i.status !== "matriculada");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Admisiones</h1>
        <p className="mt-1 text-sm text-slate-500">
          Las familias nuevas llenan la solicitud en la página del centro (sin cuenta) y suben los documentos.
          Aquí las revisas, les dejas un mensaje y, cuando las aceptas, las matriculas con un clic.
        </p>
      </div>

      <Fold
        title="Página pública"
        open={!settings.enabled}
        summary={
          settings.enabled ? <FoldTag tone="ok">Recibiendo solicitudes</FoldTag> : <FoldTag>Cerrada</FoldTag>
        }
      >
        <div className="space-y-2 border-b border-slate-200 p-4">
          <p className="text-sm text-slate-600">
            Comparte este enlace con las familias (WhatsApp, Facebook, la web):
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 text-sm">
              {publicUrl}
            </code>
            <CopyLinkButton url={publicUrl} />
            <a href={publicUrl} target="_blank" rel="noreferrer" className="btn-secondary text-center">
              Abrir
            </a>
          </div>
        </div>
        <AdmissionSettingsForm
          settings={settings}
          years={years}
          grades={grades.map((g) => ({ id: g.id, name: g.name }))}
        />
      </Fold>

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filtrar por estado">
        <Link
          href={"/panel/admisiones" as Route}
          className={`rounded-full px-3 py-1 ${filter ? "bg-slate-100 text-slate-700" : "bg-brand-600 text-white"}`}
        >
          Por decidir
        </Link>
        {ADMISSION_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/panel/admisiones?estado=${s}` as Route}
            className={`rounded-full px-3 py-1 ${filter === s ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}
          >
            {ADMISSION_STATUS_LABELS[s]} ({inbox.counts[s]})
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <EmptyState
          kind="alumnos"
          title={filter ? "No hay solicitudes en este estado" : "No hay solicitudes por decidir"}
        >
          {settings.enabled
            ? "Cuando una familia envíe su solicitud desde la página pública, aparecerá aquí."
            : "Abre la página pública arriba para empezar a recibir solicitudes."}
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Alumno</th>
                <th className="px-4 py-2">Grado</th>
                <th className="px-4 py-2">Responsable</th>
                <th className="px-4 py-2">Documentos</th>
                <th className="px-4 py-2">Recibida</th>
                <th className="px-4 py-2">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link
                      href={`/panel/admisiones/${i.id}` as Route}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {i.studentName}
                    </Link>
                    <p className="font-mono text-xs text-slate-500">{formatAdmissionCode(i.code)}</p>
                  </td>
                  <td className="px-4 py-2">{i.gradeName}</td>
                  <td className="px-4 py-2">
                    {i.guardianName}
                    <p className="text-xs text-slate-500">{formatPhone(i.guardianPhone)}</p>
                  </td>
                  <td className="px-4 py-2">{i.documents}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{formatDate(i.submittedAt)}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[i.status]}`}>
                      {ADMISSION_STATUS_LABELS[i.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
