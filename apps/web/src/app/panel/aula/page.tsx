import {
  type ClassSummaryDto,
  type ScheduleBlockDto,
  type ScheduleSlotDto,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { CountUp } from "@/components/count-up";
import { EmptyState } from "@/components/empty-state";
import { HomeSectionTitle, todayLabel } from "@/components/home-banner";
import { Icon } from "@/components/icons";
import { ProgressRing } from "@/components/progress-ring";
import { groupBySection, SectionHeading, SectionJump } from "@/components/section-groups";
import { StudentNextUp } from "@/components/student-next-up";
import { StudentPhoto } from "@/components/student-photo";
import { SubjectIcon } from "@/components/subject-icon";
import {
  CardHead,
  Hero,
  HomeHello,
  Initials,
  Mosaic,
  MosaicGrid,
  mosaicOf,
  VivoCard,
} from "@/components/vivo";
import { academic } from "@/lib/academic";
import { achievementText, BADGE_STYLE } from "@/lib/achievements";
import { formatHour, minutesNow, toMinutes } from "@/lib/class-time";
import { requireRole } from "@/lib/dal";
import { gradeTone, TONE_HEX } from "@/lib/grade-tone";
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
  if (role === "estudiante") return <StudentHome token={token} name={session.user.name} />;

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
 * El inicio del alumno («Color vivo»; «Aurora» en oscuro): el saludo con su foto; «Lo próximo» (la tarea o
 * el examen que vence primero, con cuenta regresiva) en la tarjeta principal; cuatro mosaicos (su promedio,
 * la materia que más preocupa, lo que subió y lo que tiene pendiente); sus materias en barras (anillos en
 * oscuro); sus clases de hoy, sus logros y abajo todas sus clases.
 */
async function StudentHome({ token, name }: { token: string; name: string }) {
  const [messages, locale, classes, me, schedule, progress] = await Promise.all([
    getPanelT(),
    getPanelLocale(),
    academic.classes(token, { todas: false }),
    academic.studentMe(token).catch(() => null),
    academic.studentSchedule(token).catch(() => null),
    academic.studentProgress(token).catch(() => null),
  ]);
  const b = messages.family.banner;
  const t = messages.family.student;
  const tt = t.tiles;
  // 1 = lunes … 7 = domingo, como el horario.
  const weekday = new Date(`${todayInHonduras()}T12:00:00Z`).getUTCDay() || 7;
  const todaySlots = (schedule?.slots ?? [])
    .filter((s) => s.weekday === weekday)
    .sort((x, y) => x.block - y.block);

  const period = me?.period ?? null;
  const passing = me?.passingGrade ?? 70;
  const subjects = (me?.subjects ?? []).map((s) => {
    const g = period ? s.grades[period.id] : undefined;
    const value = g?.grade ?? g?.projected ?? null;
    return { id: s.assignmentId, name: s.subjectName, value: value === null ? null : Math.round(value) };
  });
  const graded = subjects.filter((s): s is (typeof subjects)[number] & { value: number } => s.value !== null);
  const average = graded.length
    ? Math.round(graded.reduce((sum, s) => sum + s.value, 0) / graded.length)
    : null;
  const lowest = graded.reduce<(typeof graded)[number] | null>(
    (x, s) => (!x || s.value < x.value ? s : x),
    null,
  );
  const best = graded.reduce<(typeof graded)[number] | null>(
    (x, s) => (!x || s.value > x.value ? s : x),
    null,
  );
  const up = progress?.achievements.find((a) => a.key === "subiste");
  const upcoming = progress?.upcoming ?? [];
  const first = upcoming[0];
  const firstHref = first
    ? (`/panel/aula/${first.assignmentId}/${first.kind === "tarea" ? "tareas" : "examenes"}/${first.id}` as Route)
    : ("/panel/aula#mis-clases" as Route);

  return (
    <div className="space-y-4">
      <HomeHello
        date={todayLabel(locale)}
        title={t.hello(name.split(" ")[0] ?? name)}
        avatar={
          me ? (
            <StudentPhoto
              id={me.student.id}
              name={me.student.name}
              photoVersion={me.student.photoVersion}
              size="md"
            />
          ) : (
            <Initials name={name} />
          )
        }
      />

      <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
        {progress && (
          <Hero>
            <StudentNextUp
              item={first ?? null}
              more={Math.max(0, upcoming.length - 1)}
              serverNow={Date.now()}
            />
          </Hero>
        )}
        <MosaicGrid>
          <Mosaic
            color={average === null ? "cie" : mosaicOf(gradeTone(average, passing))}
            icon="chart"
            value={average === null ? "—" : <CountUp value={average} />}
            label={tt.average}
            detail={period?.name ?? tt.noGrades}
            href="/panel/mis-notas"
          />
          {lowest && lowest.value < passing ? (
            <Mosaic
              color="ros"
              icon="alert"
              value={lowest.value}
              label={lowest.name}
              detail={tt.needsWork}
              href="/panel/mis-notas"
            />
          ) : best ? (
            <Mosaic
              color="men"
              icon="check"
              value={best.value}
              label={best.name}
              detail={tt.best}
              href="/panel/mis-notas"
            />
          ) : (
            <Mosaic
              color="cie"
              icon="book"
              value={classes.length}
              label={b.myClasses}
              detail={tt.noGrades}
              href={"/panel/aula#mis-clases" as Route}
            />
          )}
          {up?.subject ? (
            <Mosaic
              color="men"
              icon="up"
              value={`+${up.count ?? 0}`}
              label={up.subject}
              detail={tt.upThisTerm}
              href="/panel/mis-notas"
            />
          ) : (
            <Mosaic
              color="lav"
              icon="clock"
              value={progress?.onTimeStreak ?? 0}
              label={tt.onTime}
              detail={tt.inARow}
              href={"/panel/aula#mis-logros" as Route}
            />
          )}
          <Mosaic
            color="cie"
            icon="list"
            value={upcoming.length}
            label={tt.pending}
            detail={upcoming.length ? tt.toTurnIn : tt.noneToTurnIn}
            href={firstHref}
          />
        </MosaicGrid>
      </div>

      {subjects.length > 0 && (
        <VivoCard aria-labelledby="mis-materias">
          <CardHead
            id="mis-materias"
            title={`${t.mySubjects}${period ? ` · ${period.name}` : ""}`}
            href="/panel/mis-notas"
            link={t.seeGrades}
          />
          <ul className="mt-2 grid auto-cols-[minmax(3.5rem,1fr)] grid-flow-col gap-1 overflow-x-auto pb-1 [scrollbar-width:none]">
            {subjects.map((s) => {
              const tone = gradeTone(s.value, passing);
              return (
                <li key={s.id}>
                  <Link
                    href="/panel/mis-notas"
                    title={s.name}
                    aria-label={`${s.name}: ${s.value ?? t.noGrade}`}
                    className="group flex flex-col items-center gap-1.5 text-center"
                  >
                    {/* Claro: barras. Oscuro (Aurora): anillos que brillan. */}
                    <span className={`text-[12.5px] font-bold tabular-nums dark:hidden ${GRADE_TEXT[tone]}`}>
                      {s.value ?? "—"}
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex h-16 w-[30px] items-end overflow-hidden rounded-[10px] bg-slate-100 dark:hidden"
                    >
                      <span
                        className="barra-v block w-full rounded-[10px]"
                        style={{
                          height: `${Math.max(8, Math.min(100, s.value ?? 0))}%`,
                          background: TONE_HEX[tone],
                        }}
                      />
                    </span>
                    <span className="hidden dark:block">
                      <ProgressRing value={(s.value ?? 0) / 100} tone={tone} size={48} stroke={4} onDark>
                        <span className="text-sm">{s.value ?? "—"}</span>
                      </ProgressRing>
                    </span>
                    <span className="w-full truncate text-[10.5px] text-slate-500 group-hover:underline dark:text-[#e6ebf2]/65">
                      {s.name}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </VivoCard>
      )}

      {todaySlots.length > 0 && (
        <section className="space-y-3 pt-2" aria-labelledby="hoy-alumno">
          <HomeSectionTitle id="hoy-alumno">{t.today(todaySlots.length)}</HomeSectionTitle>
          <TodayStrip slots={todaySlots} blocks={schedule?.blocks ?? []} />
        </section>
      )}

      {progress && (
        <section id="mis-logros" className="scroll-mt-24 space-y-3 pt-2" aria-labelledby="mis-logros-titulo">
          <HomeSectionTitle id="mis-logros-titulo">{t.myAchievements}</HomeSectionTitle>
          {progress.achievements.length === 0 ? (
            <p className="card flex items-center gap-3 p-4 text-sm text-slate-600">
              <span aria-hidden="true" className="text-2xl grayscale">
                🏅
              </span>
              {t.noAchievements}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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

      <section id="mis-clases" className="scroll-mt-24 space-y-3 pt-2">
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

// El número de cada materia sobre su barra: un tono más oscuro que la barra, para que se lea en blanco.
const GRADE_TEXT: Record<ReturnType<typeof gradeTone>, string> = {
  ok: "text-emerald-600",
  warn: "text-amber-600",
  bad: "text-red-600",
  none: "text-slate-400",
};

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
      <h1 className="titulo-pagina">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <EmptyState kind="clases" title="Nada por aquí todavía">
    {children}
  </EmptyState>
);
