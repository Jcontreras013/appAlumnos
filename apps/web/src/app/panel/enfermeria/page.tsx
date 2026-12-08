import { addDays, todayInHonduras } from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { NurseVisitList } from "@/components/nurse-visits";
import { StudentSearch } from "@/components/student-search";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Enfermería" };

/**
 * Enfermería: buscar al alumno que llegó (para ver su ficha y anotar la visita), los alumnos con
 * alergias o condiciones anotadas, y las visitas de los últimos días.
 */
export default async function NursePage({ searchParams }: PageProps<"/panel/enfermeria">) {
  const { accessToken, user } = await requireRole(
    "enfermeria",
    "admin",
    "coordinador",
    "secretaria",
    "psicologia",
  );
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const today = todayInHonduras();
  const [students, visits] = await Promise.all([
    academic.healthStudents(accessToken, q),
    academic.nurseVisits(accessToken, { desde: addDays(today, -6), hasta: today }),
  ]);
  const todayVisits = visits.filter((v) => todayInHonduras(new Date(v.occurredAt)) === today).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Enfermería</h1>
        <p className="mt-1 text-sm text-slate-500">
          {user.role === "psicologia"
            ? "Fichas de salud y visitas a enfermería de los alumnos (solo lectura)."
            : "Busca al alumno para ver su ficha de salud y anotar la visita. La familia la ve en CONECTA."}
        </p>
      </div>

      <StudentSearch q={q} clearHref="/panel/enfermeria" />

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">
          {q ? `Alumnos que coinciden con «${q}»` : "Alumnos con alergias o condiciones de salud"}
        </h2>
        {students.length === 0 ? (
          <EmptyState
            kind={q ? "buscar" : "listo"}
            title={q ? "Nadie coincide" : "Nada anotado todavía"}
            framed={false}
            compact
          >
            {q
              ? "Revisa el nombre. Solo salen los alumnos con matrícula vigente."
              : "Cuando una ficha tenga alergias o condiciones, el alumno saldrá aquí."}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {students.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/panel/enfermeria/${s.id}` as Route}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-50"
                >
                  <span>
                    <span className="font-medium text-slate-900">{s.fullName}</span>
                    <span className="ml-2 text-xs text-slate-500">{s.sectionLabel}</span>
                  </span>
                  {s.alert && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                      Alergias o condiciones
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Fold
        open
        title="Visitas de los últimos 7 días"
        summary={
          <>
            <FoldTag>{visits.length} en total</FoldTag>
            {todayVisits > 0 && <FoldTag tone="alert">{todayVisits} hoy</FoldTag>}
          </>
        }
      >
        {visits.length === 0 ? (
          <EmptyState kind="listo" title="Sin visitas esta semana" framed={false} compact />
        ) : (
          <NurseVisitList visits={visits} showStudent />
        )}
      </Fold>
    </div>
  );
}
