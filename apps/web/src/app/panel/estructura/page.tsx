import { type AssignmentDto, describeClassDays, formatDay, type SectionDto } from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { SettingsBack } from "@/components/settings-back";
import { SubjectIcon } from "@/components/subject-icon";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { setCurrentYearAction } from "./actions";
import { AddSubjectsForm, type ClassItem, SameTeacherForm, SectionClasses } from "./classes";
import { GradeEditor, SectionEditor, ShiftEditor, SubjectEditor } from "./editors";
import {
  NewGradeInline,
  NewSectionInline,
  PassingGradeForm,
  PeriodsForm,
  ShiftForm,
  SubjectRowForm,
  YearForm,
} from "./forms";
import { ShiftIdentity } from "./shift-identity";

export const metadata: Metadata = { title: "Año, grados y materias" };

const STEPS = ["grados", "materias", "maestros", "anio"] as const;
type Step = (typeof STEPS)[number];
const BASE = "/panel/estructura";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function StructurePage({ searchParams }: PageProps<"/panel/estructura">) {
  const session = await requireRole("admin", "coordinador", "secretaria");
  const token = session.accessToken;
  // El año lectivo, los parciales y la nota mínima los define la dirección (o la coordinación).
  // Grados, secciones, materias y qué maestro da cada clase los lleva también la secretaría.
  const canManageYear = session.user.role !== "secretaria";
  const isDirector = session.user.role === "admin";
  const [years, grades, sections, subjects, assignments, staff, evaluation, shiftList] = await Promise.all([
    academic.listYears(token),
    academic.listGrades(token),
    academic.listSections(token),
    academic.listSubjects(token),
    academic.listAssignments(token),
    identity.listUsers(token),
    academic.periods(token).catch(() => null),
    academic.listShifts(token).catch(() => []),
  ]);
  const shiftOptions = shiftList.map((s) => ({
    value: s.id,
    label: `${s.name} (${describeClassDays(s.classDays)})`,
  }));
  const current = years.find((y) => y.isCurrent);
  const teachers = staff
    .filter((u) => u.active && (u.role === "docente" || u.role === "coordinador"))
    .map((u) => ({ value: u.id, label: u.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));

  // ── Qué clases tiene cada sección y cuáles le faltan ─────────────────────
  // Si una materia se da en otra sección del mismo grado y aquí no, se marca «Sin maestro».
  const byId = new Map(sections.map((s) => [s.id, s]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classesOf = new Map<string, AssignmentDto[]>();
  const gradeSubjects = new Map<string, Set<string>>();
  const sectionsWithSubject = new Map<string, Set<string>>();
  for (const a of assignments) {
    const section = byId.get(a.sectionId);
    if (!section) continue;
    classesOf.set(a.sectionId, [...(classesOf.get(a.sectionId) ?? []), a]);
    gradeSubjects.set(section.gradeId, (gradeSubjects.get(section.gradeId) ?? new Set()).add(a.subjectId));
    sectionsWithSubject.set(
      a.subjectId,
      (sectionsWithSubject.get(a.subjectId) ?? new Set()).add(a.sectionId),
    );
  }
  const itemsOf = (section: SectionDto): ClassItem[] => {
    const own = classesOf.get(section.id) ?? [];
    const has = new Set(own.map((a) => a.subjectId));
    const missing = [...(gradeSubjects.get(section.gradeId) ?? [])]
      .filter((id) => !has.has(id))
      .flatMap((id) => subjectById.get(id) ?? []);
    return [
      ...own.map(
        (a): ClassItem => ({
          kind: "clase",
          id: a.id,
          subjectId: a.subjectId,
          subjectName: a.subjectName,
          english: a.subjectLanguage === "en",
          teacherUserId: a.teacherUserId,
        }),
      ),
      ...missing.map(
        (s): ClassItem => ({
          kind: "falta",
          subjectId: s.id,
          subjectName: s.name,
          english: s.language === "en",
        }),
      ),
    ].sort((a, b) => a.subjectName.localeCompare(b.subjectName, "es"));
  };
  const status = new Map(
    sections.map((s) => {
      const items = itemsOf(s);
      return [
        s.id,
        { items, missing: items.filter((i) => i.kind === "falta").length, empty: items.length === 0 },
      ];
    }),
  );
  const pendingSections = sections.filter((s) => {
    const st = status.get(s.id);
    return st && (st.missing > 0 || st.empty);
  });
  const pending = sections.reduce((n, s) => {
    const st = status.get(s.id);
    return n + (st ? st.missing + (st.empty ? 1 : 0) : 0);
  }, 0);

  // ── Pestaña abierta: la pedida o el primer paso que falta ────────────────
  const params = await searchParams;
  const asked = typeof params.paso === "string" ? params.paso : "";
  const firstIncomplete: Step =
    !current && canManageYear
      ? "anio"
      : grades.length === 0 || sections.length === 0
        ? "grados"
        : subjects.length === 0
          ? "materias"
          : pending > 0
            ? "maestros"
            : "grados";
  const step: Step = (STEPS as readonly string[]).includes(asked) ? (asked as Step) : firstIncomplete;
  const seccion = typeof params.seccion === "string" ? params.seccion : "";

  const tabs: { id: Step; n?: number; label: string; detail: string; warn?: boolean; done?: boolean }[] = [
    {
      id: "grados",
      n: 1,
      label: "Grados y secciones",
      detail: `${plural(grades.length, "grado", "grados")} · ${plural(sections.length, "sección", "secciones")}`,
      done: grades.length > 0 && sections.length > 0,
    },
    {
      id: "materias",
      n: 2,
      label: "Materias",
      detail: plural(subjects.length, "materia", "materias"),
      done: subjects.length > 0,
    },
    {
      id: "maestros",
      n: 3,
      label: "Maestros por clase",
      detail: pending > 0 ? `${pending} por asignar` : plural(assignments.length, "clase", "clases"),
      warn: pending > 0,
      done: pending === 0 && assignments.length > 0,
    },
    {
      id: "anio",
      label: "Año y jornadas",
      detail: current
        ? `${current.name} · ${shiftList.length ? plural(shiftList.length, "jornada", "jornadas") : "una jornada"}`
        : "Falta el año lectivo",
      warn: !current,
      done: Boolean(current),
    },
  ];
  const firstPending = pendingSections[0];

  return (
    <div className="space-y-6">
      <div>
        <SettingsBack />
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Año, grados y materias</h1>
        <p className="mt-1 text-sm text-slate-500">
          {current
            ? `Año lectivo vigente: ${current.name}. Sigue los pasos en orden: grados, materias y quién da cada clase.`
            : canManageYear
              ? "Empieza creando el año lectivo; el primero que crees queda como vigente."
              : "La dirección todavía no ha creado el año lectivo; mientras tanto puedes preparar los grados y las materias."}
        </p>
      </div>

      {pending > 0 && step !== "maestros" && firstPending && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span aria-hidden="true" className="text-lg">
            ⚠
          </span>
          <p className="min-w-0 flex-1">
            <strong className="font-semibold">{plural(pending, "clase", "clases")} sin maestro</strong> en{" "}
            {plural(pendingSections.length, "sección", "secciones")}. Sin maestro no aparecen en la
            planificación ni en las notas.
          </p>
          <Link
            href={`${BASE}?paso=maestros&seccion=${firstPending.id}`}
            className="font-semibold text-amber-900 underline underline-offset-2"
          >
            Asignar maestros →
          </Link>
        </div>
      )}

      {/* En el celular, cuadrícula de 2 × 2 para que se vean los cuatro pasos sin deslizar. */}
      <nav aria-label="Pasos" className="sm:overflow-x-auto">
        <ol className="grid grid-cols-2 gap-2 sm:flex sm:min-w-max sm:border-b sm:border-slate-200">
          {tabs.map((t) => {
            const active = t.id === step;
            return (
              <li key={t.id}>
                <Link
                  href={`${BASE}?paso=${t.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-full items-center gap-3 rounded-lg border px-3 py-2.5 sm:-mb-px sm:rounded-none sm:border-x-0 sm:border-t-0 sm:border-b-2 ${
                    active
                      ? "border-brand-500 bg-brand-50 sm:bg-transparent"
                      : "border-slate-200 sm:border-transparent sm:hover:border-slate-300"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                      t.warn
                        ? "bg-amber-100 text-amber-800"
                        : t.done
                          ? "bg-emerald-100 text-emerald-800"
                          : active
                            ? "bg-brand-500 text-white"
                            : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {t.warn ? "!" : t.done ? "✓" : (t.n ?? "•")}
                  </span>
                  <span className="text-left leading-tight">
                    <span
                      className={`block text-sm font-semibold ${active ? "text-slate-900" : "text-slate-700"}`}
                    >
                      {t.n ? `${t.n}. ` : ""}
                      {t.label}
                    </span>
                    <span className={`block text-xs ${t.warn ? "text-amber-700" : "text-slate-500"}`}>
                      {t.warn && t.id === "maestros" ? "⚠ " : ""}
                      {t.detail}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>

      {step === "grados" && (
        <section aria-label="Grados y secciones" className="space-y-4">
          {!current && (
            <Notice>
              {canManageYear ? (
                <>
                  Para agregar secciones primero crea el año lectivo en{" "}
                  <Link href={`${BASE}?paso=anio`} className="font-semibold underline underline-offset-2">
                    Año y jornadas
                  </Link>
                  .
                </>
              ) : (
                "Las secciones se agregan cuando la dirección cree el año lectivo. Los grados ya los puedes preparar."
              )}
            </Notice>
          )}
          <p className="text-sm text-slate-500">
            Cada tarjeta es un grado con sus secciones de este año. Toca «+ Sección» para agregar otra; la
            letra ya viene sugerida.
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {grades.map((g) => {
              const own = sections
                .filter((s) => s.gradeId === g.id)
                .sort((a, b) => a.name.localeCompare(b.name, "es"));
              const used = new Set(own.map((s) => s.name.trim().toUpperCase()));
              const suggested = [...LETTERS].find((l) => !used.has(l)) ?? String(own.length + 1);
              const students = own.reduce((n, s) => n + s.enrolledCount, 0);
              return (
                <li key={g.id} className="card flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-slate-900">{g.name}</h2>
                      <p className="text-xs text-slate-500">
                        {own.length
                          ? `${plural(own.length, "sección", "secciones")} · ${plural(students, "alumno", "alumnos")}`
                          : "Sin secciones este año"}
                      </p>
                    </div>
                    <GradeEditor grade={g} />
                  </div>
                  {own.length > 0 && (
                    <ul className="space-y-2">
                      {own.map((s) => (
                        <SectionChip
                          key={s.id}
                          section={s}
                          classes={status.get(s.id)}
                          shifts={shiftOptions}
                        />
                      ))}
                    </ul>
                  )}
                  {current && (
                    <div className="mt-auto">
                      <NewSectionInline
                        gradeId={g.id}
                        gradeName={g.name}
                        schoolYearId={current.id}
                        years={years
                          .filter((y) => y.startsOn >= current.startsOn)
                          .map((y) => ({ value: y.id, label: y.name }))}
                        shifts={shiftOptions}
                        suggested={suggested}
                      />
                    </div>
                  )}
                </li>
              );
            })}
            <li>
              <NewGradeInline nextOrder={Math.max(0, ...grades.map((g) => g.sortOrder)) + 1} />
            </li>
          </ul>
          {grades.length === 0 && (
            <p className="text-sm text-slate-500">
              Agrega los grados que ofrece el centro (por ejemplo, Kínder, Primer grado…), en el orden en que
              van.
            </p>
          )}
          <NextStep href={`${BASE}?paso=materias`}>Siguiente: Materias</NextStep>
        </section>
      )}

      {step === "materias" && (
        <section aria-label="Materias" className="space-y-4">
          <div className="card p-4">
            <SubjectRowForm />
          </div>
          {subjects.length === 0 ? (
            <Empty>
              Agrega las materias que se dan en el centro. Después, en «Maestros por clase», eliges en qué
              secciones se da cada una y quién la da.
            </Empty>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[...subjects]
                .sort((a, b) => a.name.localeCompare(b.name, "es"))
                .map((s) => {
                  const where = sectionsWithSubject.get(s.id)?.size ?? 0;
                  return (
                    <li key={s.id} className="card flex items-center gap-3 p-3">
                      <SubjectIcon name={s.name} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2">
                          <span className="truncate font-medium text-slate-900">{s.name}</span>
                          {s.language === "en" && (
                            <span className="rounded-full bg-blue-100 px-1.5 text-xs font-semibold text-blue-800">
                              Inglés
                            </span>
                          )}
                        </p>
                        <p className={`text-xs ${where ? "text-slate-500" : "text-amber-700"}`}>
                          {where
                            ? `Se da en ${plural(where, "sección", "secciones")}`
                            : "Todavía en ninguna sección"}
                        </p>
                      </div>
                      <SubjectEditor subject={s} />
                    </li>
                  );
                })}
            </ul>
          )}
          <NextStep href={`${BASE}?paso=maestros`}>Siguiente: Maestros por clase</NextStep>
        </section>
      )}

      {step === "maestros" && (
        <TeachersStep
          sections={sections}
          status={status}
          seccion={seccion}
          subjects={subjects.map((s) => ({ value: s.id, label: s.name }))}
          teachers={teachers}
          pending={pending}
          pendingSections={pendingSections.length}
          isDirector={isDirector}
        />
      )}

      {step === "anio" && (
        <section aria-label="Año y jornadas" className="space-y-6">
          {!canManageYear && (
            <Notice>
              El año lectivo, los parciales y las jornadas los define la dirección. Aquí puedes consultarlos.
            </Notice>
          )}
          <Block
            title="Años lectivos"
            count={plural(years.length, "año", "años")}
            aside={
              canManageYear && (
                <>
                  <h3 className="mb-3 font-semibold text-slate-900">Nuevo año lectivo</h3>
                  <YearForm />
                </>
              )
            }
          >
            {years.length === 0 ? (
              <Empty>Todavía no hay años lectivos.</Empty>
            ) : (
              <Table head={["Año", "Del", "Al", ""]}>
                {years.map((y) => (
                  <tr key={y.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {y.name}
                      {y.isCurrent && <Badge>Vigente</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDay(y.startsOn)}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDay(y.endsOn)}</td>
                    <td className="px-4 py-3 text-right">
                      {canManageYear && !y.isCurrent && (
                        <form action={setCurrentYearAction}>
                          <input type="hidden" name="id" value={y.id} />
                          <button
                            type="submit"
                            className="text-xs font-semibold text-brand-700 hover:underline"
                          >
                            Marcar como vigente
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Block>

          {current && evaluation && (
            <Block
              title={`Parciales ${current.name} y nota mínima`}
              count={`${plural(evaluation.periods.length, "parcial", "parciales")} · mínima ${evaluation.passingGrade}`}
            >
              {canManageYear ? (
                <div className="divide-y divide-slate-100">
                  <div className="p-4">
                    <PeriodsForm
                      key={evaluation.periods.map((p) => p.id + p.closesOn).join()}
                      periods={evaluation.periods}
                      year={current}
                    />
                  </div>
                  <div className="max-w-md p-4">
                    <PassingGradeForm passingGrade={evaluation.passingGrade} />
                  </div>
                </div>
              ) : (
                <Table head={["Parcial", "Del", "Al", "Cierre de notas"]}>
                  {evaluation.periods.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {p.name}
                        {p.id === evaluation.current && <Badge>Vigente</Badge>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDay(p.startsOn)}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDay(p.endsOn)}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDay(p.closesOn)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Block>
          )}

          <Block
            title="Jornadas"
            count={
              shiftList.length
                ? plural(shiftList.length, "jornada", "jornadas")
                : "Una sola (lunes a viernes)"
            }
            aside={
              isDirector && (
                <>
                  <h3 className="mb-3 font-semibold text-slate-900">Nueva jornada</h3>
                  <ShiftForm />
                </>
              )
            }
          >
            {shiftList.length === 0 ? (
              <Empty>
                Todas las secciones trabajan de lunes a viernes. Si el centro tiene jornada nocturna, de fin
                de semana o dominical, agrégala aquí y elige la jornada de cada sección: el horario, la
                planificación, la asistencia y los avisos se ajustan a sus días.
              </Empty>
            ) : (
              <Table head={["Jornada", "Días de clase", "Secciones este año", ""]}>
                {shiftList.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                    <td className="px-4 py-3">{describeClassDays(s.classDays)}</td>
                    <td className="px-4 py-3 tabular-nums">{s.sections}</td>
                    <td className="px-4 py-3 text-right">{isDirector && <ShiftEditor shift={s} />}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Block>

          {isDirector && shiftList.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-semibold text-slate-900">
                Logo y color de cada jornada{" "}
                <span className="text-sm font-normal text-slate-500">
                  · lo que ven las familias en sus documentos
                </span>
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {shiftList.map((s) => (
                  <ShiftIdentity key={s.id} shift={s} />
                ))}
              </div>
            </div>
          )}
          <NextStep href={`${BASE}?paso=grados`}>Ir a Grados y secciones</NextStep>
        </section>
      )}
    </div>
  );
}

type SectionStatus = { items: ClassItem[]; missing: number; empty: boolean };

/** Una sección dentro de la tarjeta de su grado: alumnos, jornada y cómo van sus clases. */
function SectionChip({
  section: s,
  classes,
  shifts,
}: {
  section: SectionDto;
  classes?: SectionStatus;
  shifts: { value: string; label: string }[];
}) {
  const full = s.capacity !== null && s.enrolledCount >= s.capacity;
  const assigned = classes ? classes.items.length - classes.missing : 0;
  const warn = !classes || classes.empty || classes.missing > 0;
  return (
    <li
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm ${
        full ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"
      }`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white font-semibold text-slate-900 shadow-sm">
        {s.name}
      </span>
      <span className="mr-auto whitespace-nowrap tabular-nums text-slate-700">
        {s.enrolledCount}
        {s.capacity !== null ? `/${s.capacity}` : ""} alumnos
        {full && <span className="font-semibold text-amber-800"> · llena</span>}
        {s.shiftName && <span className="block text-xs text-slate-500">{s.shiftName}</span>}
      </span>
      {/* El enlace y «Editar» van juntos: si no caben, bajan a la siguiente línea. */}
      <span className="flex items-center gap-3">
        <Link
          href={`${BASE}?paso=maestros&seccion=${s.id}`}
          className={`whitespace-nowrap text-xs font-semibold hover:underline ${warn ? "text-amber-700" : "text-brand-700"}`}
        >
          {!classes || classes.empty
            ? "Sin clases →"
            : classes.missing > 0
              ? `${classes.missing} sin maestro →`
              : `${plural(assigned, "clase", "clases")} →`}
        </Link>
        <SectionEditor section={s} shifts={shifts} />
      </span>
    </li>
  );
}

/** Paso 3: se elige la sección y se ve materia por materia quién la da. */
function TeachersStep({
  sections,
  status,
  seccion,
  subjects,
  teachers,
  pending,
  pendingSections,
  isDirector,
}: {
  sections: SectionDto[];
  status: Map<string, SectionStatus>;
  seccion: string;
  subjects: { value: string; label: string }[];
  teachers: { value: string; label: string }[];
  pending: number;
  pendingSections: number;
  isDirector: boolean;
}) {
  if (sections.length === 0) {
    return (
      <Empty>
        Primero agrega las secciones en{" "}
        <Link href={`${BASE}?paso=grados`} className="font-semibold text-brand-700 underline">
          Grados y secciones
        </Link>
        .
      </Empty>
    );
  }
  if (subjects.length === 0) {
    return (
      <Empty>
        Primero agrega las materias en{" "}
        <Link href={`${BASE}?paso=materias`} className="font-semibold text-brand-700 underline">
          Materias
        </Link>
        .
      </Empty>
    );
  }
  const needs = (id: string) => {
    const st = status.get(id);
    return !st || st.empty || st.missing > 0;
  };
  const selected =
    sections.find((s) => s.id === seccion) ??
    sections.find((s) => needs(s.id)) ??
    (sections[0] as SectionDto);
  const st = status.get(selected.id) ?? { items: [], missing: 0, empty: true };
  const inSection = new Set(st.items.map((i) => i.subjectId));
  const others = subjects.filter((s) => !inSection.has(s.value));

  return (
    <section aria-label="Maestros por clase" className="space-y-4">
      <p className="text-sm text-slate-500">
        {pending > 0
          ? `Elige una sección y ponle maestro a cada materia. Faltan ${plural(pending, "clase", "clases")} en ${plural(pendingSections, "sección", "secciones")}.`
          : "Todas las secciones tienen maestro en cada materia. Elige una sección para cambiar o agregar clases."}
      </p>
      <nav aria-label="Secciones" className="flex flex-wrap gap-2">
        {sections.map((s) => {
          const on = s.id === selected.id;
          const sst = status.get(s.id);
          const badge = !sst || sst.empty ? "sin clases" : sst.missing > 0 ? String(sst.missing) : null;
          return (
            <Link
              key={s.id}
              href={`${BASE}?paso=maestros&seccion=${s.id}`}
              scroll={false}
              aria-current={on ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${
                on
                  ? "border-brand-500 bg-brand-50 font-semibold text-brand-800"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {s.label}
              {badge && (
                <span
                  className="rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800"
                  title={badge === "sin clases" ? "Sección sin clases" : `${badge} sin maestro`}
                >
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {teachers.length === 0 && (
        <Notice>
          No hay maestros activos. {isDirector ? "Crea sus cuentas" : "Crea la cuenta de cada maestro"} en{" "}
          <Link href="/panel/usuarios" className="font-semibold underline underline-offset-2">
            Personal y usuarios
          </Link>{" "}
          y vuelve aquí para asignarles sus clases.
        </Notice>
      )}

      <div key={selected.id} className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{selected.label}</h2>
              <p className="text-xs text-slate-500">
                {plural(selected.enrolledCount, "alumno", "alumnos")}
                {selected.shiftName ? ` · ${selected.shiftName}` : ""}
                {st.items.length > 0 &&
                  ` · ${plural(st.items.length - st.missing, "clase", "clases")} con maestro${
                    st.missing ? `, ${st.missing} sin maestro` : ""
                  }`}
              </p>
            </div>
            <Link
              href={`/panel/horario?seccion=${selected.id}`}
              className="text-sm font-semibold text-brand-700 hover:underline"
            >
              Ver horario →
            </Link>
          </div>
          {st.items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">
              Esta sección todavía no tiene clases. Marca a la derecha las materias que recibe y elige quién
              las da.
            </p>
          ) : (
            <>
              <SectionClasses sectionId={selected.id} items={st.items} teachers={teachers} />
              <p className="text-xs text-slate-500">
                Cambiar el maestro se guarda al momento; las notas y planificaciones de la clase pasan al
                nuevo maestro.
              </p>
            </>
          )}
        </div>
        <div className="space-y-4">
          {st.items.length >= 2 && (
            <div className="card p-4">
              <SameTeacherForm sectionId={selected.id} items={st.items} teachers={teachers} />
            </div>
          )}
          <div className="card space-y-2 p-4">
            <h3 className="font-semibold text-slate-900">Agregar materias a esta sección</h3>
            {others.length === 0 ? (
              <p className="text-sm text-slate-500">
                Ya recibe todas las materias del centro. Si falta una, agrégala en{" "}
                <Link href={`${BASE}?paso=materias`} className="font-semibold text-brand-700 underline">
                  Materias
                </Link>
                .
              </p>
            ) : (
              <AddSubjectsForm sectionId={selected.id} subjects={others} teachers={teachers} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function NextStep({ href, children }: { href: Route; children: ReactNode }) {
  return (
    <div className="flex justify-end border-t border-slate-200 pt-4">
      <Link href={href} className="text-sm font-semibold text-brand-700 hover:underline">
        {children} →
      </Link>
    </div>
  );
}

/** Un apartado del paso «Año y jornadas», con su formulario al lado. */
function Block({
  title,
  count,
  children,
  aside,
}: {
  title: string;
  count: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className={`grid items-start gap-4 ${aside ? "lg:grid-cols-[1fr_22rem]" : ""}`}>
      <div className="card">
        <h2 className="flex flex-wrap items-baseline gap-2 border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">
          {title}
          <span className="text-sm font-normal text-slate-500">· {count}</span>
        </h2>
        {children}
      </div>
      {aside && <div className="card h-fit p-5">{aside}</div>}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

const Notice = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
    {children}
  </p>
);

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="px-4 py-6 text-center text-sm text-slate-500">{children}</p>
);

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
    {children}
  </span>
);
