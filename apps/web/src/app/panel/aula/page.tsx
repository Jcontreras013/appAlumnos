import { type ClassSummaryDto, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { type BannerAction, type BannerChip, HomeBanner, HomeSectionTitle } from "@/components/home-banner";
import { groupBySection, SectionHeading, SectionJump } from "@/components/section-groups";
import { StudentPhoto } from "@/components/student-photo";
import { SubjectIcon } from "@/components/subject-icon";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";
import { subjectStyle } from "@/lib/subject-style";

export const metadata: Metadata = { title: "Aula virtual" };

/**
 * Aula virtual: las clases de quien entra. El maestro ve las que da (o cubre); el alumno, las de su
 * sección; la familia, las de cada hijo; la dirección y la secretaría pueden ver todas.
 */
export default async function ClassesPage({ searchParams }: PageProps<"/panel/aula">) {
  const session = await requireRole("docente", "admin", "coordinador", "secretaria", "estudiante", "padre");
  const token = session.accessToken;
  const role = session.user.role;
  const params = await searchParams;
  const all = params.todas === "1" || role === "secretaria";

  if (role === "padre") {
    const children = await academic.familyChildren(token);
    const lists = await Promise.all(children.map((c) => academic.classes(token, { alumno: c.studentId })));
    return (
      <div className="space-y-8">
        <Title
          title="Clases de mis hijos"
          subtitle="Temas, materiales, avisos y la clase en línea de cada materia."
        />
        {children.length === 0 && <Empty>No hay hijos ligados a esta cuenta.</Empty>}
        {children.map((c, i) => (
          <section key={c.studentId} className="space-y-3">
            <h2 className="flex items-center gap-3 text-lg font-semibold text-slate-900">
              <StudentPhoto id={c.studentId} name={c.name} photoVersion={c.photoVersion} size="md" />
              <span>
                {c.name} <span className="text-sm font-normal text-slate-500">{c.sectionLabel ?? ""}</span>
              </span>
            </h2>
            <ClassGrid classes={lists[i] ?? []} />
          </section>
        ))}
      </div>
    );
  }

  // El alumno entra aquí al iniciar sesión: la bienvenida y sus clases.
  if (role === "estudiante")
    return <StudentHome token={token} school={session.school} name={session.user.name} />;

  const classes = await academic.classes(token, { todas: all });
  const office = ["admin", "coordinador", "secretaria"].includes(role);
  // El personal ve sus clases divididas por sección (grado), en el orden del centro.
  const groups = groupBySection(classes, (c) => c.sectionLabel);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Title
          title="Aula virtual"
          subtitle="Cada clase tiene su página: temas con explicación, videos, guías, avisos y la clase en línea."
        />
        {office && role !== "secretaria" && (
          <Link href={all ? "/panel/aula" : "/panel/aula?todas=1"} className="btn-secondary">
            {all ? "Solo mis clases" : "Ver todas las clases"}
          </Link>
        )}
      </div>
      {classes.length === 0 ? (
        <Empty>
          {all ? "Todavía no hay clases asignadas este año." : "No tienes clases asignadas este año."}
        </Empty>
      ) : (
        <>
          <SectionJump groups={groups} />
          {groups.map((g) => (
            <section key={g.id} className="space-y-3">
              <SectionHeading group={g} noun={["materia", "materias"]} />
              {/* En sus propias clases el maestro no necesita ver su nombre en cada tarjeta. */}
              <ClassGrid classes={g.items} showTeacher={all} />
            </section>
          ))}
        </>
      )}
    </div>
  );
}

/**
 * El inicio del alumno: la bienvenida con el color del centro (sus clases de hoy y si va bajo en algo)
 * y debajo sus materias.
 */
async function StudentHome({
  token,
  school,
  name,
}: {
  token: string;
  school: Parameters<typeof HomeBanner>[0]["school"];
  name: string;
}) {
  const [messages, locale, classes, me, schedule, ownPayments] = await Promise.all([
    getPanelT(),
    getPanelLocale(),
    academic.classes(token, { todas: false }),
    academic.studentMe(token).catch(() => null),
    academic.studentSchedule(token).catch(() => null),
    // El alumno que responde por sí mismo paga en línea; a los demás los pagos los ve su familia.
    academic.myAccount(token).then(
      (r) => Boolean(r),
      () => false,
    ),
  ]);
  const b = messages.family.banner;
  // 1 = lunes … 7 = domingo, como el horario.
  const weekday = new Date(`${todayInHonduras()}T12:00:00Z`).getUTCDay() || 7;
  const today = schedule?.slots.filter((s) => s.weekday === weekday).length ?? 0;
  const low = me?.subjects.filter((s) => s.atRisk).length ?? 0;
  const absences = me?.attendance.absences30d ?? 0;
  const summary: BannerChip[] = [];
  if (today) summary.push({ text: b.classesToday(today), tone: "none" });
  if (low) summary.push({ text: b.lowSubjects(low), tone: "warn" });
  if (absences >= 5) summary.push({ text: b.missed(absences), tone: "warn" });
  if (me && !low && absences < 5) summary.push({ text: b.onTrack, tone: "ok" });
  const actions: BannerAction[] = [
    { href: "/panel/mis-notas", label: b.myGrades, icon: "grades" },
    { href: "/panel/chats", label: b.chats, icon: "chat" },
  ];
  if (ownPayments) actions.push({ href: "/panel/pagos/mis-pagos", label: b.myPayments, icon: "wallet" });
  actions.push({ href: "/panel/biblioteca", label: b.library, icon: "library" });

  return (
    <div className="space-y-6">
      <HomeBanner
        firstName={name.split(" ")[0] ?? name}
        subtitle={[me?.student.sectionLabel, school?.name].filter(Boolean).join(" · ")}
        school={school}
        summary={summary}
        actions={actions}
        locale={locale}
      />
      <section className="space-y-3">
        <HomeSectionTitle>{b.myClasses}</HomeSectionTitle>
        {classes.length === 0 ? (
          <Empty>Todavía no tienes clases este año. Si crees que es un error, avisa en la secretaría.</Empty>
        ) : (
          <ClassGrid classes={classes} />
        )}
      </section>
    </div>
  );
}

function ClassGrid({ classes, showTeacher = true }: { classes: ClassSummaryDto[]; showTeacher?: boolean }) {
  if (classes.length === 0) return <Empty>Sin clases.</Empty>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {classes.map((c) => (
        <li
          key={c.assignmentId}
          className={`card flex flex-col border-l-4 p-4 ${subjectStyle(c.subjectName).bar}`}
        >
          <Link href={`/panel/aula/${c.assignmentId}`} className="group flex flex-1 gap-3">
            <SubjectIcon name={c.subjectName} size="lg" />
            <span className="min-w-0">
              <span className="block font-semibold text-slate-900 group-hover:underline">
                {c.subjectName}
              </span>
              {(showTeacher || c.substituting) && (
                <span className="block text-sm text-slate-500">
                  {showTeacher ? c.teacherName : "Cubres como sustituto"}
                  {showTeacher && c.substituting && " · sustitución"}
                </span>
              )}
              <span className="mt-2 block text-xs text-slate-500">
                {c.topics === 0 ? "Sin temas todavía" : `${c.topics} ${c.topics === 1 ? "tema" : "temas"}`}
              </span>
            </span>
          </Link>
          {c.meetingUrl && (
            <a
              href={c.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex w-fit items-center rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
            >
              Clase en línea{c.meetingNote ? ` · ${c.meetingNote}` : ""}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Title({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <EmptyState kind="clases" title="Nada por aquí todavía">
    {children}
  </EmptyState>
);
