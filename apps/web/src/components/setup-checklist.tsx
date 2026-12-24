import type { SchoolDto } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { hideSetupChecklistAction } from "@/app/panel/actions";
import { academic } from "@/lib/academic";
import { identity } from "@/lib/identity";

export interface SetupStep {
  key: string;
  title: string;
  detail: string;
  href: Route;
  done: boolean;
  /** No cuenta para el avance (por ejemplo, las jornadas en un centro de una sola jornada). */
  optional?: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Los pasos para dejar listo un centro nuevo, con lo que ya está hecho. Si algún servicio no responde,
 * no se muestra la lista (mejor nada que un avance equivocado).
 */
export async function setupSteps(token: string, school: SchoolDto | null): Promise<SetupStep[] | null> {
  const [shifts, grades, sections, subjects, assignments, teachers] = await Promise.all([
    academic.listShifts(token).catch(() => null),
    academic.listGrades(token).catch(() => null),
    academic.listSections(token).catch(() => null),
    academic.listSubjects(token).catch(() => null),
    academic.listAssignments(token).catch(() => null),
    identity.listUsers(token, "docente").catch(() => null),
  ]);
  if (!shifts || !grades || !sections || !subjects || !assignments || !teachers) return null;
  const students = sections.reduce((sum, s) => sum + s.enrolledCount, 0);
  return [
    {
      key: "identidad",
      title: "Sube el logo y elige el color del centro",
      detail: "Aparecen en las boletas, las constancias y el panel de las familias.",
      href: "/panel/colegio",
      done: Boolean(school?.logoVersion || school?.brandColor),
    },
    {
      key: "jornadas",
      title: "Crea las jornadas",
      detail: shifts.length
        ? plural(shifts.length, "jornada", "jornadas")
        : "Matutina, vespertina, nocturna o fin de semana. Si solo tienen una de lunes a viernes, puedes saltarlo.",
      href: "/panel/estructura?paso=anio",
      done: shifts.length > 0,
      optional: true,
    },
    {
      key: "grados",
      title: "Crea los grados y sus secciones",
      detail:
        grades.length && sections.length
          ? `${plural(grades.length, "grado", "grados")} y ${plural(sections.length, "sección", "secciones")} este año`
          : "Primero el año lectivo, después los grados (Primer grado, Séptimo…) y las secciones (A, B…).",
      href: "/panel/estructura?paso=grados",
      done: grades.length > 0 && sections.length > 0,
    },
    {
      key: "maestros",
      title: "Invita a los maestros",
      detail: teachers.length
        ? `${plural(teachers.length, "maestro con cuenta", "maestros con cuenta")}`
        : "Desde un Excel o uno por uno: cada quien recibe su usuario y una contraseña temporal.",
      href: "/panel/usuarios",
      done: teachers.length > 0,
    },
    {
      key: "clases",
      title: "Asigna las materias a cada maestro",
      detail: assignments.length
        ? `${plural(assignments.length, "clase asignada", "clases asignadas")}`
        : "Qué maestro da cada materia en cada sección: con eso pasan lista y ponen notas.",
      href: "/panel/estructura?paso=maestros",
      done: subjects.length > 0 && assignments.length > 0,
    },
    {
      key: "alumnos",
      title: "Importa a los alumnos",
      detail: students
        ? `${plural(students, "alumno matriculado", "alumnos matriculados")}`
        : "Desde el listado del SACE o un Excel, con sus familias. También puedes inscribirlos uno por uno.",
      href: "/panel/alumnos/importar",
      done: students > 0,
    },
  ];
}

/** «Para empezar»: la lista de arranque en el inicio de la dirección, hasta que esté completa. */
export function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.done).length;
  const percent = Math.round((done / required.length) * 100);
  const next = steps.find((s) => !s.done && !s.optional) ?? steps.find((s) => !s.done);
  return (
    // Plegada en una línea (con su avance) para no tapar el pulso del centro; abierta si no hay nada listo.
    <details className="card group border-brand-100" open={done === 0}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span id="arranque-titulo" className="block font-semibold text-slate-900">
            Para empezar con CONECTA · {done} de {required.length} pasos
          </span>
          {next && <span className="block text-xs text-slate-500">Sigue: {next.title}</span>}
        </span>
        <span
          className="h-2 w-24 overflow-hidden rounded-full bg-slate-100 sm:w-40"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Avance de la puesta en marcha"
        >
          <span className="block h-full rounded-full bg-brand-600" style={{ width: `${percent}%` }} />
        </span>
        <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="space-y-2 border-t border-slate-100 px-5 pb-4 pt-2">
        <div className="flex justify-end">
          <form action={hideSetupChecklistAction}>
            <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-slate-900">
              Ocultar la lista
            </button>
          </form>
        </div>
        <ol className="divide-y divide-slate-100">
          {steps.map((s) => (
            <li key={s.key} className="flex items-start gap-3 py-3">
              <span
                aria-hidden="true"
                className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                  s.done ? "bg-brand-600 text-white" : "ring-2 ring-slate-200"
                }`}
              >
                {s.done ? "✓" : ""}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-semibold ${s.done ? "text-slate-500 line-through" : "text-slate-900"}`}
                >
                  {s.title}
                  {s.optional && <span className="ml-1 font-normal text-slate-400">(opcional)</span>}
                  <span className="sr-only">{s.done ? " (listo)" : " (pendiente)"}</span>
                </p>
                <p className="text-xs text-slate-500">{s.detail}</p>
              </div>
              {!s.done && (
                <Link
                  href={s.href}
                  className={
                    s === next
                      ? "btn-primary shrink-0 px-3 py-1.5 text-sm"
                      : "shrink-0 text-sm font-semibold text-brand-700 hover:underline"
                  }
                >
                  {s === next ? "Empezar" : "Ir"}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
