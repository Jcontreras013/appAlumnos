import {
  type AnnouncementDto,
  type FamilyChildSummaryDto,
  type FamilyWeekDto,
  formatLempiras,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { ackAnnouncementAction } from "@/app/panel/avisos/actions";
import { AnnouncementAnswer } from "@/components/announcement-answer";
import { AnnouncementList } from "@/components/announcement-list";
import { ChildSwitcher } from "@/components/child-switcher";
import { CountUp } from "@/components/count-up";
import { FamilyWeek } from "@/components/family-week";
import { HomeSectionTitle, todayLabel } from "@/components/home-banner";
import { Icon, type IconName } from "@/components/icons";
import { ProgressRing, type RingTone } from "@/components/progress-ring";
import { StudentPhoto } from "@/components/student-photo";
import { Hero, HomeHello, Initials, Mosaic, MosaicGrid, VivoCard, VivoRow } from "@/components/vivo";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { gradeTone, TONE_HEX } from "@/lib/grade-tone";
import type { Messages } from "@/lib/i18n";
import { formatDateTimeIn, formatDayIn } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/locale";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).family.home.title };
}

const pct = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

/** La asistencia en color: verde desde 95 %, ámbar desde 85 %, rojo por debajo. */
const attendanceTone = (rate: number | null): RingTone =>
  rate === null ? "none" : rate >= 0.95 ? "ok" : rate >= 0.85 ? "warn" : "bad";

const firstNameOf = (name: string) => name.split(" ")[0] ?? name;

export default async function FamilyHomePage() {
  const session = await requireRole("padre");
  const token = session.accessToken;
  const [messages, locale] = await Promise.all([getPanelT(), getPanelLocale()]);
  const t = messages.family.home;
  const [children, announcements, weeks] = await Promise.all([
    academic.familyChildren(token),
    academic.familyAnnouncements(token).catch(() => []),
    academic.familyWeek(token).catch(() => []),
  ]);
  const needsSupport = (c: (typeof children)[number]) => c.subjectsAtRisk.length > 0 || c.absences30d >= 5;
  // Con varios hijos se ve uno a la vez: primero el que necesita apoyo.
  const initial = Math.max(0, children.findIndex(needsSupport));
  // El primer aviso que espera la respuesta de la familia, a la vista arriba.
  const pendingNotice = announcements.find((a) => a.requiresAck && a.acked === false) ?? null;
  const events = todayEvents(children, announcements, messages);
  const panel = (c: FamilyChildSummaryDto) => (
    <ChildPanel
      child={c}
      week={weeks.find((w) => w.studentId === c.studentId) ?? null}
      t={t}
      locale={locale}
      needsSupport={needsSupport(c)}
    />
  );

  return (
    <div className="space-y-4">
      <HomeHello
        date={todayLabel(locale)}
        title={messages.family.student.hello(firstNameOf(session.user.name))}
        avatar={<Initials name={session.user.name} />}
      />

      {children.length === 0 ? (
        <div className="tarjeta-vivo p-8 text-center text-sm text-slate-500">{t.empty}</div>
      ) : children.length === 1 && children[0] ? (
        <div id={`hijo-${children[0].studentId}`}>{panel(children[0])}</div>
      ) : (
        <ChildSwitcher
          label={t.title}
          initial={initial}
          kids={children.map((c) => ({
            id: c.studentId,
            name: c.name,
            photoVersion: c.photoVersion,
            ok: !needsSupport(c),
          }))}
        >
          {children.map(panel)}
        </ChildSwitcher>
      )}

      {pendingNotice && (
        <VivoCard aria-label={t.notices}>
          <VivoRow
            color="amb"
            icon="megaphone"
            title={pendingNotice.title}
            detail={`${pendingNotice.authorName} · ${formatDateTimeIn(locale, pendingNotice.createdAt)}`}
            href={"#avisos-centro" as Route}
            end={
              pendingNotice.responseKind === "enterado" ? (
                <form action={ackAnnouncementAction}>
                  <input type="hidden" name="id" value={pendingNotice.id} />
                  <input type="hidden" name="answer" value="" />
                  <button
                    type="submit"
                    className="pastilla-vivo h-[34px] shrink-0 rounded-full px-3.5 text-[13px] font-bold transition hover:brightness-110"
                  >
                    {messages.family.labels.response.enterado.yes}
                  </button>
                </form>
              ) : (
                <a
                  href="#avisos-centro"
                  className="pastilla-vivo flex h-[34px] shrink-0 items-center rounded-full px-3.5 text-[13px] font-bold"
                >
                  {t.tiles.answer}
                </a>
              )
            }
          />
        </VivoCard>
      )}

      {events.length > 0 && (
        <section aria-labelledby="hoy-familia" className="space-y-3 pt-2">
          <HomeSectionTitle id="hoy-familia">{t.today}</HomeSectionTitle>
          <ol className="card divide-y divide-slate-100 p-2 dark:divide-[#fff]/10">
            {events.map((e) => (
              <li key={e.key}>
                <a href={e.href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50">
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-full text-[#fff]"
                    style={{ background: e.color }}
                  >
                    <Icon name={e.icon} className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">{e.title}</span>
                    {e.detail && <span className="block text-xs text-slate-500">{e.detail}</span>}
                  </span>
                  {e.badge && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      {e.badge}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="pt-2">
        <FamilyWeek weeks={weeks} />
      </div>

      {announcements.length > 0 && (
        <section aria-labelledby="avisos" className="scroll-mt-20 space-y-3 pt-2" id="avisos-centro">
          <h2 id="avisos" className="font-semibold text-slate-900">
            {t.notices}
          </h2>
          <AnnouncementList items={announcements} action={(a) => <AnnouncementAnswer item={a} />} />
        </section>
      )}
    </div>
  );
}

type HomeTexts = Messages["family"]["home"];

/** Lo que pasó hoy en la escuela: cómo quedó cada hijo en la lista, sus notas nuevas y los avisos de hoy. */
function todayEvents(
  children: FamilyChildSummaryDto[],
  announcements: AnnouncementDto[],
  messages: Messages,
) {
  const t = messages.family.home;
  const today = todayInHonduras();
  const ATTENDANCE: Record<string, { icon: IconName; color: string }> = {
    presente: { icon: "check", color: TONE_HEX.ok },
    tarde: { icon: "clock", color: TONE_HEX.warn },
    ausente: { icon: "alert", color: TONE_HEX.bad },
    justificada: { icon: "file", color: "#0ea5e9" },
  };
  const events: Array<{
    key: string;
    icon: IconName;
    color: string;
    title: string;
    detail: string | null;
    badge: string | null;
    href: string;
  }> = [];
  for (const c of children) {
    const name = firstNameOf(c.name);
    const status = c.today?.attendance;
    if (status) {
      const look = ATTENDANCE[status] ?? ATTENDANCE.presente;
      events.push({
        key: `asistencia-${c.studentId}`,
        icon: look?.icon ?? "check",
        color: look?.color ?? TONE_HEX.ok,
        title: t.todayAttendance(name, messages.family.labels.attendance[status]),
        detail: null,
        badge: null,
        href: `/panel/familia/${c.studentId}`,
      });
    }
    for (const [i, g] of (c.today?.grades ?? []).entries())
      events.push({
        key: `nota-${c.studentId}-${i}`,
        icon: "grades",
        color: "#6d7cff",
        title: t.todayGrade(name, g.subjectName),
        detail: t.todayGradeDetail(g.activity, g.points, g.maxPoints),
        badge: null,
        href: `/panel/familia/${c.studentId}`,
      });
  }
  for (const a of announcements.filter((x) => todayInHonduras(new Date(x.createdAt)) === today))
    events.push({
      key: `aviso-${a.id}`,
      icon: "megaphone",
      color: TONE_HEX.warn,
      title: a.title,
      detail: t.todayNotice,
      badge: a.acked === false ? t.toConfirm : null,
      href: "#avisos-centro",
    });
  return events;
}

/**
 * Lo de cada hijo en el inicio: la tarjeta principal (su foto, si va bien o necesita apoyo y tres anillos:
 * promedio, asistencia y tareas) y cuatro mosaicos con lo de la semana (la nota que preocupa, la nota
 * nueva, los días que asistió y los pagos).
 */
function ChildPanel({
  child: c,
  week,
  t,
  locale,
  needsSupport,
}: {
  child: FamilyChildSummaryDto;
  week: FamilyWeekDto | null;
  t: HomeTexts;
  locale: Locale;
  needsSupport: boolean;
}) {
  const tt = t.tiles;
  const passing = c.passingGrade ?? 70;
  const href = `/panel/familia/${c.studentId}` as Route;
  const graded = (c.subjects ?? []).filter(
    (s): s is { subjectName: string; grade: number } => s.grade !== null,
  );
  const lowest = graded.reduce<(typeof graded)[number] | null>(
    (x, s) => (!x || s.grade < x.grade ? s : x),
    null,
  );
  const newGrade = week?.newGrades.at(-1) ?? c.today.grades[0] ?? null;
  const att = week?.attendance;
  const present = att ? att.present + att.late : 0;
  const missed = att?.absent ?? 0;
  const charge = week?.nextCharge ?? null;
  const overdue = (week?.overdueCharges ?? 0) > 0;
  const rings = [
    {
      key: "promedio",
      tone: gradeTone(c.periodAverage, passing),
      value: (c.periodAverage ?? 0) / 100,
      center: c.periodAverage === null ? "—" : <CountUp value={c.periodAverage} />,
      label: `${t.average}: ${c.periodAverage ?? "—"}`,
      caption: c.periodName ?? t.period,
      sub: t.average,
    },
    {
      key: "asistencia",
      tone: attendanceTone(c.attendanceRate30d),
      value: c.attendanceRate30d ?? 0,
      center:
        c.attendanceRate30d === null ? (
          "—"
        ) : (
          <span className="text-sm">
            <CountUp value={Math.round(c.attendanceRate30d * 100)} suffix="%" />
          </span>
        ),
      label: `${t.attendance}: ${pct(c.attendanceRate30d)}`,
      caption: t.attendance,
      sub: t.absences30(c.absences30d),
    },
    {
      key: "tareas",
      tone: "none" as RingTone,
      value: c.homeworkThisWeek > 0 ? 1 : 0,
      center: c.homeworkThisWeek,
      label: `${t.homework}: ${c.homeworkThisWeek}`,
      caption: t.homework,
      sub: t.thisWeek,
    },
  ];

  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
      <Hero>
        <Link href={href} className="group flex items-center gap-3">
          <StudentPhoto id={c.studentId} name={c.name} photoVersion={c.photoVersion} size="md" />
          <span className="min-w-0 flex-1">
            {/* El nombre y el primer apellido: el nombre completo está en su ficha. */}
            <span
              className="block truncate text-base font-bold text-[#fff] group-hover:underline"
              title={c.name}
            >
              {c.name.split(" ").slice(0, 2).join(" ")}
            </span>
            <span className="block truncate text-[12.5px] text-[#8a97ab] dark:text-[#e6ebf2]/65">
              {c.sectionLabel ?? t.noEnrollment}
            </span>
          </span>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${
              needsSupport ? "bg-[#fbbf24]/15 text-[#fbbf24]" : "bg-[#34d399]/15 text-[#34d399]"
            }`}
          >
            {needsSupport ? t.needsSupport : t.doingWell}
          </span>
        </Link>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {rings.map((r) => (
            <figure key={r.key} className="flex flex-col items-center gap-1.5 text-center">
              <ProgressRing value={r.value} tone={r.tone} size={58} stroke={5} label={r.label} onDark>
                {r.center}
              </ProgressRing>
              <figcaption className="text-[11.5px] leading-tight text-[#8a97ab] dark:text-[#e6ebf2]/70">
                <span className="block font-semibold text-[#e6ebf2]">{r.caption}</span>
                {r.sub}
              </figcaption>
            </figure>
          ))}
        </div>
        <Link
          href={href}
          className="mt-3 flex items-center justify-end gap-1 text-[12.5px] font-semibold text-[#7dd3fc] hover:underline"
        >
          {t.seeAll} <Icon name="arrow" className="size-4" />
        </Link>
      </Hero>

      <MosaicGrid>
        {lowest && lowest.grade < passing ? (
          <Mosaic
            color="ros"
            icon="alert"
            value={lowest.grade}
            label={lowest.subjectName}
            detail={tt.belowPassing}
            href={href}
          />
        ) : (
          <Mosaic
            color={graded.length ? "men" : "cie"}
            icon="check"
            value={graded.length || "—"}
            label={tt.subjects}
            detail={graded.length ? tt.allPassing : t.period}
            href={href}
          />
        )}
        {newGrade ? (
          <Mosaic
            color="cie"
            icon="grades"
            value={`${newGrade.points}/${newGrade.maxPoints}`}
            label={tt.newGrade}
            detail={`${newGrade.subjectName} · ${newGrade.activity}`}
            href={href}
          />
        ) : (
          <Mosaic
            color="cie"
            icon="list"
            value={c.homeworkThisWeek}
            label={tt.homeworkWeek}
            detail={c.homeworkThisWeek ? t.thisWeek : tt.homeworkNone}
            href={href}
          />
        )}
        {att && att.days > 0 ? (
          <Mosaic
            color={missed === 0 ? "men" : missed === 1 ? "amb" : "ros"}
            icon="calendar"
            value={tt.daysOf(present, att.days)}
            label={tt.daysThisWeek}
            detail={missed ? tt.missed(missed) : tt.attendedAll}
            href={href}
          />
        ) : (
          <Mosaic
            color="cie"
            icon="calendar"
            value="—"
            label={tt.daysThisWeek}
            detail={tt.noDays}
            href={href}
          />
        )}
        <Mosaic
          color={overdue ? "ros" : "lav"}
          icon="wallet"
          value={overdue ? tt.overdue : tt.upToDate}
          label={tt.payments}
          detail={
            overdue && charge
              ? formatLempiras(charge.amountCents)
              : charge
                ? tt.nextDue(formatDayIn(locale, charge.dueOn))
                : tt.nothingDue
          }
          href="/panel/pagos/familia"
        />
      </MosaicGrid>
    </div>
  );
}
