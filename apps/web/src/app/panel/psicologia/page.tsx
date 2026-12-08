import { formatDay } from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { ReferralList } from "@/components/referral-list";
import { StudentSearch } from "@/components/student-search";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { ReferralUpdateForm } from "./forms";

export const metadata: Metadata = { title: "Psicología" };

/**
 * Psicología y orientación. El personal de psicología ve las derivaciones que llegan, los alumnos que
 * atiende y abre el expediente de cada uno. La dirección ve lo mismo sin el contenido: cuántas
 * atenciones hubo y cuándo, y cómo van las derivaciones.
 */
export default async function CounselingPage({ searchParams }: PageProps<"/panel/psicologia">) {
  const { accessToken, user } = await requireRole("psicologia", "admin", "coordinador");
  const psych = user.role === "psicologia";
  const sp = await searchParams;
  const q = psych && typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const [referrals, cases, found] = await Promise.all([
    academic.referrals(accessToken, "abiertas"),
    academic.counselingCases(accessToken),
    q ? academic.healthStudents(accessToken, q) : Promise.resolve([]),
  ]);
  const pending = referrals.filter((r) => r.status === "pendiente").length;
  const fileHref = (studentId: string) => `/panel/psicologia/${studentId}` as Route;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Psicología y orientación</h1>
        <p className="mt-1 text-sm text-slate-500">
          {psych
            ? "Lo que escribes en el expediente solo lo lee el personal de psicología. La dirección ve cuántas atenciones hubo, no qué dicen."
            : "Las notas de cada atención son confidenciales: aquí ves cuántas hubo y cuándo, y cómo van las derivaciones."}
        </p>
        {!psych && (
          <Link href="/panel/derivaciones" className="btn-secondary mt-3 inline-flex">
            Derivar a un alumno
          </Link>
        )}
      </div>

      {psych && (
        <>
          <StudentSearch
            q={q}
            clearHref="/panel/psicologia"
            placeholder="Para abrir el expediente de un alumno"
          />
          {q && (
            <section className="card overflow-hidden">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">
                Alumnos que coinciden con «{q}»
              </h2>
              {found.length === 0 ? (
                <EmptyState kind="buscar" title="Nadie coincide" framed={false} compact>
                  Revisa el nombre. Solo salen los alumnos con matrícula vigente.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {found.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={fileHref(s.id)}
                        className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-50"
                      >
                        <span className="font-medium text-slate-900">{s.fullName}</span>
                        <span className="text-xs text-slate-500">{s.sectionLabel}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      <Fold
        open
        title="Derivaciones abiertas"
        summary={
          <>
            {pending > 0 && <FoldTag tone="alert">{pending} por atender</FoldTag>}
            <FoldTag>
              {referrals.length} {referrals.length === 1 ? "abierta" : "abiertas"}
            </FoldTag>
          </>
        }
      >
        {referrals.length === 0 ? (
          <EmptyState kind="listo" title="Nadie esperando" framed={false} compact>
            Cuando un maestro, la enfermería o la oficina derive a un alumno, saldrá aquí.
          </EmptyState>
        ) : (
          <ReferralList
            referrals={referrals}
            actions={
              psych
                ? (r) => (
                    <div className="pt-1">
                      <Link
                        href={fileHref(r.studentId)}
                        className="text-sm font-medium text-brand-700 hover:underline"
                      >
                        Abrir expediente →
                      </Link>
                      <details className="mt-2 rounded-lg border border-slate-200">
                        <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">
                          Responder
                        </summary>
                        <ReferralUpdateForm referral={r} />
                      </details>
                    </div>
                  )
                : undefined
            }
          />
        )}
      </Fold>

      <Fold open title="Alumnos atendidos" summary={<FoldTag>{cases.length}</FoldTag>}>
        {cases.length === 0 ? (
          <EmptyState kind="alumnos" title="Todavía no hay atenciones anotadas" framed={false} compact />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Alumno</th>
                  <th className="px-4 py-2 font-medium">Atenciones</th>
                  <th className="px-4 py-2 font-medium">Última</th>
                  <th className="px-4 py-2 font-medium">Próximo seguimiento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cases.map((c) => (
                  <tr key={c.studentId}>
                    <td className="px-4 py-2">
                      {psych ? (
                        <Link
                          href={fileHref(c.studentId)}
                          className="font-medium text-slate-900 hover:text-brand-700"
                        >
                          {c.studentName}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-900">{c.studentName}</span>
                      )}
                      <span className="block text-xs text-slate-500">
                        {c.sectionLabel ?? "Sin matrícula vigente"}
                      </span>
                    </td>
                    <td className="px-4 py-2">{c.sessions}</td>
                    <td className="px-4 py-2">{formatDay(c.lastSession)}</td>
                    <td className="px-4 py-2">{c.nextFollowUp ? formatDay(c.nextFollowUp) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Fold>
    </div>
  );
}
