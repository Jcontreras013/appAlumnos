import type { Metadata, Route } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { ReferralList } from "@/components/referral-list";
import { StudentSearch } from "@/components/student-search";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { ReferralForm } from "./forms";

export const metadata: Metadata = { title: "Derivar a psicología" };

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Derivar a psicología: el maestro (o la enfermería, la oficina) busca al alumno, cuenta qué observó y
 * después ve cómo va su derivación. Las notas de psicología no se ven aquí: solo su respuesta corta.
 */
export default async function ReferralsPage({ searchParams }: PageProps<"/panel/derivaciones">) {
  const { accessToken, user } = await requireRole(
    "admin",
    "coordinador",
    "secretaria",
    "docente",
    "enfermeria",
  );
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const chosen = typeof sp.alumno === "string" && UUID.test(sp.alumno) ? sp.alumno : null;
  const chosenName = typeof sp.nombre === "string" ? sp.nombre.slice(0, 120) : null;
  const [found, open, closed] = await Promise.all([
    q && !chosen ? academic.referralStudents(accessToken, q) : Promise.resolve([]),
    academic.referrals(accessToken, "abiertas"),
    academic.referrals(accessToken, "cerradas"),
  ]);
  const choose = (id: string, name: string) =>
    `/panel/derivaciones?alumno=${id}&nombre=${encodeURIComponent(name)}` as Route;
  const seesAll = user.role === "admin" || user.role === "coordinador";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Derivar a psicología</h1>
        <p className="mt-1 text-sm text-slate-500">
          Si notas que un alumno necesita apoyo (tristeza, cambios bruscos, conflictos, algo que te preocupa),
          pídele a psicología que lo atienda.
          {user.role === "docente" && " Puedes derivar a los alumnos de tus secciones."}
        </p>
      </div>

      {chosen ? (
        <section className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
              Derivar a {chosenName ?? "este alumno"}
            </h2>
            <Link href="/panel/derivaciones" className="text-sm text-slate-500 hover:text-slate-900">
              Elegir a otro
            </Link>
          </div>
          <ReferralForm studentId={chosen} />
        </section>
      ) : (
        <>
          <StudentSearch q={q} clearHref="/panel/derivaciones" />
          {q && (
            <section className="card overflow-hidden">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">
                Elige al alumno
              </h2>
              {found.length === 0 ? (
                <EmptyState kind="buscar" title="Nadie coincide" framed={false} compact>
                  Revisa el nombre.
                  {user.role === "docente" && " Solo salen los alumnos de tus secciones."}
                </EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {found.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={choose(s.id, s.fullName)}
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
        title={seesAll ? "Derivaciones abiertas del centro" : "Mis derivaciones abiertas"}
        summary={<FoldTag>{open.length}</FoldTag>}
      >
        {open.length === 0 ? (
          <EmptyState kind="listo" title="Ninguna abierta" framed={false} compact />
        ) : (
          <ReferralList referrals={open} />
        )}
      </Fold>
      {closed.length > 0 && (
        <Fold title="Cerradas" summary={<FoldTag>{closed.length}</FoldTag>}>
          <ReferralList referrals={closed} />
        </Fold>
      )}
    </div>
  );
}
