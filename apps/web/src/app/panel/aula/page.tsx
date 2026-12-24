import {
  type ClassSummaryDto,
  type ScheduleBlockDto,
  type ScheduleSlotDto,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { CountUp } from "@/components/count-up";
import { EmptyState } from "@/components/empty-state";
import { type BannerAction, type BannerChip, HomeBanner, HomeSectionTitle } from "@/components/home-banner";
import { Icon } from "@/components/icons";
import { ProgressRing } from "@/components/progress-ring";
import { groupBySection, SectionHeading, SectionJump } from "@/components/section-groups";
import { StudentNextUp } from "@/components/student-next-up";
import { StudentPhoto } from "@/components/student-photo";
import { SubjectIcon } from "@/components/subject-icon";
import { academic } from "@/lib/academic";
import { achievementText, BADGE_STYLE } from "@/lib/achievements";
import { formatHour, minutesNow, toMinutes } from "@/lib/class-time";
import { requireRole } from "@/lib/dal";
import { gradeTone } from "@/lib/grade-tone";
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
 * El inicio del alumno: la bienvenida con el color del centro y «Lo próximo» (la tarea o el examen que
 * vence primero, con cuenta regresiva); sus clases de hoy; cada materia en un anillo con su nota; los
 * logros que ya ganó, y abajo todas sus clases.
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
  const [messages, locale, classes, me, schedule, ownPayments, progress] = await Promise.all([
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
    academic.studentProgress(token).catch(() => null),
  ]);
  const b = messages.family.banner;
  const t = messages.family.student;
  // 1 = lunes … 7 = domingo, como el horario.
  const weekday = new Date(`${todayInHonduras()}T12:00:00Z`).getUTCDay() || 7;
  const todaySlots = (schedule?.slots ?? [])
    .filter((s) => s.weekday === weekday)
    .sort((x, y) => x.block - y.block);
  const low = me?.subjects.filter((s) => s.atRisk).length ?? 0;
  const absences = me?.attendance.absences30d ?? 0;
  const summary: BannerChip[] = [];
  if (low) summary.push({ text: b.lowSubjects(low), tone: "warn" });
  if (absences >= 5) summary.push({ text: b.missed(absences), tone: "warn" });
  if (me && !low && absences < 5) summary.push({ text: b.onTrack, tone: "ok" });
  const actions: BannerAction[] = [
    { href: "/panel/mis-notas", label: b.myGrades, icon: "grades" },
    { href: "/panel/chats", label: b.chats, icon: "chat" },
  ];
  if (ownPayments) actions.push({ href: "/panel/pagos/mis-pagos", label: b.myPayments, icon: "wallet" });
  actions.push({ href: "/panel/biblioteca", label: b.library, icon: "library" });

  const period = me?.period ?? null;
  const subjects = (me?.subjects ?? []).map((s) => {
    const g = period ? s.grades[period.id] : undefined;
    const value = g?.grade ?? g?.projected ?? null;
    return { id: s.assignmentId, name: s.subjectName, value: value === null ? null : Math.round(value) };
  });

  return (
    <div className="space-y-6">
      <HomeBanner
        firstName={name.split(" ")[0] ?? name}
        subtitle={[me?.student.sectionLabel, school?.name].filter(Boolean).join(" · ")}
        school={school}
        summary={summary}
        actions={actions}
        locale={locale}
        highlightFirst={!progress}
      >
        {progress && (
          <StudentNextUp
            item={progress.upcoming[0] ?? null}
            more={Math.max(0, progress.upcoming.length - 1)}
            serverNow={Date.now()}
          />
        )}
      </HomeBanner>

      {todaySlots.length > 0 && (
        <section className="space-y-3" aria-labelledby="hoy-alumno">
          <HomeSectionTitle id="hoy-alumno">{t.today(todaySlots.length)}</HomeSectionTitle>
          <TodayStrip slots={todaySlots} blocks={schedule?.blocks ?? []} />
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        {subjects.length > 0 && me && (
          <section className="space-y-3" aria-labelledby="mis-materias">
            <div className="flex items-baseline justify-between gap-3">
              <HomeSectionTitle id="mis-materias">
                {t.mySubjects}
                {period ? ` · ${period.name}` : ""}
              </HomeSectionTitle>
              <Link href="/panel/mis-notas" className="text-sm font-semibold text-brand-700 hover:underline">
                {t.seeGrades}
              </Link>
            </div>
            <ul className="card grid grid-cols-3 gap-x-2 gap-y-4 p-4 sm:grid-cols-4 xl:grid-cols-5">
              {subjects.map((s) => (
                <li key={s.id}>
                  <Link
                    href="/panel/mis-notas"
                    className="group flex flex-col items-center gap-1.5 text-center"
                  >
                    <ProgressRing
                      value={(s.value ?? 0) / 100}
                      tone={gradeTone(s.value, me.passingGrade)}
                      size={64}
                      stroke={7}
                      label={`${s.name}: ${s.value ?? t.noGrade}`}
                    >
                      {s.value === null ? "—" : <CountUp value={s.value} />}
                    </ProgressRing>
                    <span className="line-clamp-2 text-xs font-semibold text-slate-700 group-hover:underline">
                      {s.name}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {progress && (
          <section className="space-y-3" aria-labelledby="mis-logros">
            <HomeSectionTitle id="mis-logros">{t.myAchievements}</HomeSectionTitle>
            {progress.achievements.length === 0 ? (
              <p className="card flex items-center gap-3 p-4 text-sm text-slate-600">
                <span aria-hidden="true" className="text-2xl grayscale">
                  🏅
                </span>
                {t.noAchievements}
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-3">
                {progress.achievements.map((a) => {
                  const text = achievementText(t, a);
                  const style = BADGE_STYLE[a.key];
                  return (
                    <li key={a.key} className={`sello rounded-2xl p-3 text-center ring-1 ${style.className}`}>
                      <span aria-hidden="true" className="block text-3xl">
                        {style.emoji}
                      </span>
                      <span className="mt-1 block text-sm font-bold">{text.title}</span>
                      <span className="block text-xs opacity-80">{text.detail}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>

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

/**
 * Las clases de hoy en una fila: las que ya pasaron, tachadas en gris; la de ahora, resaltada con el
 * color de la materia; las que siguen, con su hora. Cada una lleva a su aula.
 */
function TodayStrip({ slots, blocks }: { slots: ScheduleSlotDto[]; blocks: ScheduleBlockDto[] }) {
  const now = minutesNow();
  return (
    <ol className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {slots.map((s) => {
        const block = blocks.find((x) => x.number === s.block);
        const start = block ? toMinutes(block.startsAt) : null;
        const end = block ? toMinutes(block.endsAt) : null;
        const done = end !== null && end <= now;
        const current = start !== null && end !== null && start <= now && now < end;
        const style = subjectStyle(s.subjectName);
        return (
          <li key={`${s.block}-${s.assignmentId}`} className="shrink-0">
            <Link
              href={`/panel/aula/${s.assignmentId}`}
              aria-current={current ? "true" : undefined}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${
                done
                  ? "border-slate-200 bg-slate-50 text-slate-400"
                  : current
                    ? `border-transparent ${style.solid} shadow-sm`
                    : `border-slate-200 bg-white hover:border-slate-300`
              }`}
            >
              {done ? (
                <Icon name="check" className="size-4" />
              ) : (
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-full ${current ? "bg-[#fff]" : ""}`}
                  style={current ? undefined : { background: style.hex }}
                />
              )}
              <span className="flex flex-col leading-tight">
                {block && (
                  <span className={`text-[11px] font-semibold ${current ? "opacity-90" : "text-slate-500"}`}>
                    {formatHour(block.startsAt)}
                  </span>
                )}
                <span className={`font-semibold ${done ? "line-through decoration-slate-300" : ""}`}>
                  {s.subjectName}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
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
