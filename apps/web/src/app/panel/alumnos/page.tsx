import { formatNationalId, formatPhone } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { StudentPhoto } from "@/components/student-photo";
import { academic, type StudentFilters } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { SectionAccess } from "./section-access";
import { TeachersAccessToggle, TeachersEnrollToggle } from "./teachers-enroll";

export const metadata: Metadata = { title: "Alumnos" };

const PAGE_SIZE = 50;
const ESTADOS = [
  { value: "todos", label: "Todos" },
  { value: "matriculados", label: "Matriculados" },
  { value: "sin_matricula", label: "Sin matrícula este año" },
  { value: "retirados", label: "Retirados" },
  { value: "desertores", label: "Desertores" },
] as const;

export default async function StudentsPage({ searchParams }: PageProps<"/panel/alumnos">) {
  const session = await requireRole("admin", "secretaria", "coordinador", "docente");
  const role = session.user.role;
  // El maestro entra si la dirección le delegó algo. Con la matrícula ve sus secciones y los alumnos
  // que todavía no tienen matrícula este año, y registra alumnos nuevos en sus secciones. Con la entrega
  // de credenciales ve los alumnos de sus secciones y crea las cuentas que faltan, sección por sección.
  const teacher = role === "docente";
  const settings =
    teacher || role === "admin" ? await academic.enrollmentSettings(session.accessToken) : null;
  if (teacher && !settings?.teachersEnroll && !settings?.teachersGiveAccess) notFound();
  const canEdit = role === "admin" || role === "secretaria";
  const teacherEnroll = teacher && Boolean(settings?.teachersEnroll);
  const teacherAccess = teacher && Boolean(settings?.teachersGiveAccess);
  // Retirados y sin matrícula solo le sirven a quien matricula.
  const showEstado = !teacher || teacherEnroll;
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const page = Math.max(1, Number(one(params.pagina)) || 1);
  const estado =
    showEstado && ESTADOS.some((e) => e.value === one(params.estado))
      ? (one(params.estado) as StudentFilters["estado"])
      : "todos";
  const filters: StudentFilters = {
    q: one(params.q) || undefined,
    sectionId: one(params.seccion) || undefined,
    shiftId: one(params.jornada) || undefined,
    estado,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
  const [{ items, total }, allSections, shifts] = await Promise.all([
    academic.listStudents(session.accessToken, filters),
    academic.listSections(session.accessToken),
    academic.listShifts(session.accessToken).catch(() => []),
  ]);
  const sections = teacher ? allSections.filter((s) => settings?.mySectionIds.includes(s.id)) : allSections;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectedSection = sections.find((s) => s.id === filters.sectionId);
  const imported = one(params.importados);
  const filtered = Boolean(filters.q || filters.sectionId || filters.shiftId || estado !== "todos");
  // En el orden de las secciones del centro; al final, retirados y sin matrícula.
  const groupOf = (s: (typeof items)[number]) =>
    !s.enrollment
      ? "Sin matrícula este año"
      : s.enrollment.status === "activa"
        ? s.enrollment.sectionLabel
        : "Retirados";
  const order = [...allSections.map((s) => s.label), "Retirados", "Sin matrícula este año"];
  const groups = order
    .map((label) => [label, items.filter((s) => groupOf(s) === label)] as const)
    .filter(([, list]) => list.length > 0);
  const pageHref = (n: number) => {
    const next = new URLSearchParams({ ...(filters.q ? { q: filters.q } : {}), estado: estado ?? "todos" });
    if (filters.sectionId) next.set("seccion", filters.sectionId);
    if (filters.shiftId) next.set("jornada", filters.shiftId);
    next.set("pagina", String(n));
    return `/panel/alumnos?${next}` as `/panel/alumnos?${string}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo-pagina">
            {teacherEnroll ? "Matrícula" : teacher ? "Mis alumnos" : "Alumnos"}
          </h1>
          {teacher && (
            <p className="mt-1 text-sm text-slate-500">
              {teacherEnroll
                ? "Alumnos de tus secciones y los que todavía no tienen matrícula este año."
                : "Los alumnos de tus secciones."}
              {teacherAccess &&
                " Elige una sección para entregar las cuentas del portal de familias y del aula virtual."}
            </p>
          )}
          <p className="mt-1 text-sm text-slate-500">
            {total} {total === 1 ? "alumno" : "alumnos"}
            {filters.q || filters.sectionId || estado !== "todos"
              ? " con los filtros actuales"
              : " registrados"}
          </p>
        </div>
        {(canEdit || teacherEnroll) && (
          <div className="flex gap-2">
            {canEdit && (
              <Link href="/panel/alumnos/importar" className="btn-secondary">
                Importar desde Excel
              </Link>
            )}
            {canEdit && (
              <Link href="/panel/alumnos/fotos" className="btn-secondary">
                Subir fotos
              </Link>
            )}
            <Link href="/panel/alumnos/nuevo" className="btn-primary">
              Nuevo alumno
            </Link>
          </div>
        )}
      </div>

      {role === "admin" && settings && (
        <div className="grid gap-3 lg:grid-cols-2">
          <TeachersEnrollToggle enabled={settings.teachersEnroll} />
          <TeachersAccessToggle enabled={settings.teachersGiveAccess} />
        </div>
      )}

      {imported && (
        <div
          role="status"
          className="rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900"
        >
          Se importaron y matricularon {imported} alumnos.
        </div>
      )}

      <search>
        <form
          className={`card grid gap-3 p-4 ${
            shifts.length
              ? showEstado
                ? "sm:grid-cols-[1fr_12rem_14rem_12rem_auto]"
                : "sm:grid-cols-[1fr_12rem_14rem_auto]"
              : showEstado
                ? "sm:grid-cols-[1fr_14rem_12rem_auto]"
                : "sm:grid-cols-[1fr_14rem_auto]"
          }`}
        >
          <input
            name="q"
            defaultValue={filters.q}
            placeholder="Buscar por nombre o identidad"
            aria-label="Buscar"
            className="input"
          />
          {shifts.length > 0 && (
            <select
              name="jornada"
              defaultValue={filters.shiftId ?? ""}
              aria-label="Jornada"
              className="input"
            >
              <option value="">Todas las jornadas</option>
              <option value="regular">Regular (lunes a viernes)</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <select
            name="seccion"
            defaultValue={filters.sectionId ?? ""}
            aria-label="Sección"
            className="input"
          >
            <option value="">{teacher ? "Todas mis secciones" : "Todas las secciones"}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
                {s.shiftName ? ` · ${s.shiftName}` : ""}
              </option>
            ))}
          </select>
          {showEstado && (
            <select name="estado" defaultValue={estado} aria-label="Estado" className="input">
              {ESTADOS.map((e) => (
                <option key={e.value} value={e.value}>
                  {e.label}
                </option>
              ))}
            </select>
          )}
          <button type="submit" className="btn-secondary">
            Filtrar
          </button>
        </form>
      </search>

      {(canEdit || teacherAccess) && selectedSection && (
        <SectionAccess
          key={selectedSection.id}
          sectionId={selectedSection.id}
          sectionLabel={selectedSection.label}
          byTeacher={teacher}
        />
      )}

      {items.length === 0 ? (
        total === 0 && !filters.q && !filters.sectionId && estado === "todos" ? (
          <EmptyState
            kind="alumnos"
            title="Todavía no hay alumnos"
            action={canEdit ? { href: "/panel/alumnos/importar", label: "Importar desde Excel" } : undefined}
          >
            Agrégalos uno por uno con «Nuevo alumno» o súbelos todos de una vez desde Excel.
          </EmptyState>
        ) : (
          <EmptyState kind="buscar" title="Ningún alumno coincide">
            Prueba con otro nombre, otra sección u otro estado.
          </EmptyState>
        )
      ) : (
        // Por sección, cada una en un desplegable (abiertas si se está buscando o filtrando).
        <div className="space-y-3">
          {groups.map(([label, list]) => (
            <Fold
              key={label}
              title={label}
              open={filtered || groups.length === 1}
              summary={
                <FoldTag>
                  {list.length} {list.length === 1 ? "alumno" : "alumnos"}
                </FoldTag>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Alumno</th>
                      <th className="px-4 py-3 font-semibold">Sección</th>
                      <th className="px-4 py-3 font-semibold">Responsable principal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {list.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        {/* En el celular el nombre no se parte en cinco renglones: la tabla se desliza de lado. */}
                        <td className="min-w-[14rem] px-4 py-3">
                          <div className="flex items-center gap-3">
                            <StudentPhoto
                              id={s.id}
                              name={`${s.firstNames} ${s.lastNames}`}
                              photoVersion={s.photoVersion}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <Link
                                href={`/panel/alumnos/${s.id}`}
                                className="font-medium text-slate-900 hover:underline"
                              >
                                {s.firstNames} {s.lastNames}
                              </Link>
                              <p className="whitespace-nowrap text-xs tabular-nums text-slate-500">
                                {formatNationalId(s.nationalId)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {s.enrollment ? (
                            s.enrollment.status === "activa" ? (
                              s.enrollment.sectionLabel
                            ) : (
                              <span className="text-slate-400">Retirado ({s.enrollment.sectionLabel})</span>
                            )
                          ) : (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                              Sin matrícula
                            </span>
                          )}
                        </td>
                        <td className="min-w-[11rem] px-4 py-3">
                          {s.primaryGuardian ? (
                            <>
                              <p>{s.primaryGuardian.fullName}</p>
                              <p className="text-xs tabular-nums text-slate-500">
                                {formatPhone(s.primaryGuardian.phone)}
                              </p>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Fold>
          ))}
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn-secondary">
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-slate-500">
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className="btn-secondary">
              Siguiente
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
