import { formatDate, formatRtn } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { HardRedirect } from "@/components/hard-redirect";
import { getSession, requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { setSchoolActiveAction } from "./actions";
import { CreateSchoolForm } from "./create-school-form";
import { SupportForm } from "./support-form";

export const metadata: Metadata = { title: "Colegios" };

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ soporte?: string }> }) {
  // Recién entrado en modo soporte (o con la pestaña ya en él): el panel del centro se abre con una
  // carga completa, desde arriba y con el aviso amarillo a la vista.
  if ((await getSession()).support) return <HardRedirect to="/panel" />;
  const [session, { soporte }] = await Promise.all([requireRole("superadmin"), searchParams]);
  const [schools, departments] = await Promise.all([
    identity.listSchools(session.accessToken),
    identity.listDepartments(session.accessToken),
  ]);
  const districts = departments.flatMap((d) =>
    d.districts.map((x) => ({ value: x.id, label: `${x.name} (${d.name})` })),
  );
  // Solo se entra en modo soporte a centros activos.
  const activeSchools = schools.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Colegios</h1>
        <p className="mt-1 text-sm text-slate-500">
          Cada colegio es un espacio aislado: sus datos nunca se mezclan con los de otro.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="card overflow-hidden">
          {schools.length === 0 ? (
            <EmptyState kind="general" title="Todavía no hay colegios" framed={false}>
              Crea el primero con el formulario.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Colegio</th>
                    <th className="px-4 py-3 font-semibold">RTN</th>
                    <th className="px-4 py-3 font-semibold">Alta</th>
                    <th className="px-4 py-3 font-semibold">Estado</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schools.map((s) => (
                    <tr key={s.id} className={s.active ? "" : "bg-slate-50 text-slate-400"}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{s.name}</p>
                        <p className="font-mono text-xs text-slate-500">{s.slug}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatRtn(s.rtn)}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(s.createdAt)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            s.active ? "bg-brand-50 text-brand-700" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {s.active ? "Activo" : "Desactivado"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-4">
                          {s.active && (
                            <Link
                              href={`/panel/colegios?soporte=${s.id}#modo-soporte`}
                              className="whitespace-nowrap text-xs font-semibold text-brand-700 hover:text-brand-800"
                            >
                              Soporte
                            </Link>
                          )}
                          <form action={setSchoolActiveAction}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="active" value={String(!s.active)} />
                            <button
                              type="submit"
                              className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                            >
                              {s.active ? "Desactivar" : "Reactivar"}
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-6">
          {activeSchools.length > 0 && (
            <section id="modo-soporte" className="card h-fit scroll-mt-24 p-5">
              <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Entrar como soporte</h2>
              <p className="mb-4 mt-1 text-sm text-slate-500">
                Para ayudar a un centro a arrancar: estructura, carga de alumnos y personal, pagos y
                facturación.
              </p>
              <SupportForm
                schools={activeSchools}
                selected={activeSchools.some((s) => s.value === soporte) ? soporte : undefined}
              />
            </section>
          )}
          <section className="card h-fit p-5">
            <h2 className="mb-4 text-[17px] font-bold tracking-tight text-slate-900">Nuevo colegio</h2>
            <CreateSchoolForm districts={districts} />
          </section>
        </div>
      </div>
    </div>
  );
}
