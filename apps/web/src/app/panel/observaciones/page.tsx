import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { ObservationsEditor } from "./observations-editor";

export const metadata: Metadata = { title: "Observaciones de boleta" };

const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);

/**
 * Observaciones de la boleta por sección y parcial. El maestro las escribe (o pide un borrador al
 * asistente con IA y lo corrige); la oficina las revisa. Lo guardado aparece en la boleta de la familia.
 */
export default async function ObservationsPage({ searchParams }: PageProps<"/panel/observaciones">) {
  const session = await requireRole("docente", "admin", "coordinador", "secretaria");
  const params = await searchParams;
  const isTeacher = session.user.role === "docente";
  // El maestro, sus secciones (las propias, no las que cubre); la oficina, todas las del año.
  const sections = isTeacher
    ? [
        ...new Map(
          (await academic.teacherClasses(session.accessToken))
            .filter((c) => !c.substituting)
            .map((c) => [
              c.assignment.sectionId,
              { id: c.assignment.sectionId, label: c.assignment.sectionLabel },
            ]),
        ).values(),
      ].sort((a, b) => a.label.localeCompare(b.label, "es"))
    : (await academic.listSections(session.accessToken)).map((s) => ({ id: s.id, label: s.label }));

  const sectionId = uuid(params.seccion) ?? sections[0]?.id;
  const data = sectionId
    ? await academic.reportObservations(session.accessToken, sectionId, uuid(params.parcial)).catch((err) => {
        if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
        throw err;
      })
    : null;
  const href = (seccion: string, parcial?: string) =>
    `/panel/observaciones?seccion=${seccion}${parcial ? `&parcial=${parcial}` : ""}` as Route;
  const written = data?.students.filter((s) => s.text).length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Observaciones de boleta</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          El comentario de cada alumno en el parcial. Lo que guardes aparece en la boleta que ve la familia.
          {data?.assistant.enabled &&
            " El asistente con IA puede redactarte un borrador con sus notas, asistencia y conducta; tú lo revisas antes de guardar."}
        </p>
      </div>

      {sections.length === 0 || !data || !sectionId ? (
        <EmptyState kind="general" title="No tienes secciones asignadas">
          Cuando la dirección te asigne clases en una sección, podrás escribir aquí las observaciones de sus
          alumnos.
        </EmptyState>
      ) : (
        <>
          <nav aria-label="Sección y parcial" className="space-y-3">
            {sections.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {sections.map((s) => (
                  <Link
                    key={s.id}
                    href={href(s.id, data.periodId)}
                    aria-current={s.id === sectionId ? "page" : undefined}
                    className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${
                      s.id === sectionId
                        ? "bg-brand-600 text-white ring-brand-600"
                        : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {s.label}
                  </Link>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-200">
              {data.periods.map((p) => (
                <Link
                  key={p.id}
                  href={href(sectionId, p.id)}
                  aria-current={p.id === data.periodId ? "page" : undefined}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
                    p.id === data.periodId
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {p.name}
                </Link>
              ))}
            </div>
          </nav>

          <p className="text-sm text-slate-600">
            <strong className="text-slate-900">{data.section.label}</strong> · {written} de{" "}
            {data.students.length} con observación
          </p>

          {data.students.length === 0 ? (
            <EmptyState kind="general" title="La sección no tiene alumnos matriculados" />
          ) : (
            <ObservationsEditor key={`${sectionId}-${data.periodId}`} data={data} />
          )}
        </>
      )}
    </div>
  );
}
