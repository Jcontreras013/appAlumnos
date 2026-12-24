import { type AnnouncementDto, type FamilyChildSummaryDto, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { AnnouncementAnswer } from "@/components/announcement-answer";
import { AnnouncementList } from "@/components/announcement-list";
import { CountUp } from "@/components/count-up";
import { FamilyWeek } from "@/components/family-week";
import { type BannerAction, type BannerChip, HomeBanner, HomeSectionTitle } from "@/components/home-banner";
import { Icon, type IconName } from "@/components/icons";
import { ProgressRing, type RingTone } from "@/components/progress-ring";
import { StudentPhoto } from "@/components/student-photo";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { gradeTone, TONE_HEX } from "@/lib/grade-tone";
import type { Messages } from "@/lib/i18n";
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
  const b = messages.family.banner;
  const count = (load: () => Promise<{ count: number }>) =>
    load().then(
      (r) => r.count,
      () => 0,
    );
  const [children, announcements, weeks, toConfirm, newAnswers] = await Promise.all([
    academic.familyChildren(token),
    academic.familyAnnouncements(token).catch(() => []),
    academic.familyWeek(token).catch(() => []),
    count(() => academic.pendingAcks(token)),
    count(() => academic.unseenInquiryAnswers(token)),
  ]);
  const needsSupport = (c: (typeof children)[number]) => c.subjectsAtRisk.length > 0 || c.absences30d >= 5;

  // Lo que pide atención hoy: pagos vencidos, hijos que necesitan apoyo, avisos por confirmar y
  // respuestas nuevas de los maestros. Si no hay nada, «Todo al día».
  const overdue = weeks.some((w) => w.overdueCharges > 0);
  const summary: BannerChip[] = [];
  if (overdue) summary.push({ text: b.overdue, tone: "bad" });
  for (const c of children.filter(needsSupport))
    summary.push({ text: b.needsSupport(firstNameOf(c.name)), tone: "warn" });
  if (toConfirm) summary.push({ text: b.toConfirm(toConfirm), tone: "warn" });
  if (newAnswers) summary.push({ text: b.newAnswers(newAnswers), tone: "none" });
  if (children.length && !summary.some((c) => c.tone === "bad" || c.tone === "warn"))
    summary.push({ text: b.allGood, tone: "ok" });

  // Con un pago vencido, «Pagos» va primero (resaltado).
  const pay: BannerAction = { href: "/panel/pagos/familia", label: b.payments, icon: "wallet" };
  const actions: BannerAction[] = [
    ...(overdue ? [pay] : []),
    { href: "/panel/consultas", label: b.ask, icon: "message" },
    ...(overdue ? [] : [pay]),
    { href: "/panel/aula", label: b.classes, icon: "book" },
    { href: "/panel/biblioteca", label: b.library, icon: "library" },
  ];

  const events = todayEvents(children, announcements, messages);

  return (
    <div className="space-y-6">
      <HomeBanner
        firstName={firstNameOf(session.user.name)}
        subtitle={`${b.family} · ${session.school?.name ?? ""}`}
        school={session.school}
        summary={summary.slice(0, 4)}
        actions={actions}
        locale={locale}
      >
        {children.length > 1 && (
          // Con varios hijos, cada uno con su foto: lleva a su tarjeta.
          <ul className="relative mt-4 flex flex-wrap gap-2">
            {children.map((c) => (
              <li key={c.studentId}>
                <a
                  href={`#hijo-${c.studentId}`}
                  className="inline-flex items-center gap-2 rounded-full bg-[#fff]/15 py-1 pl-1 pr-3 text-sm font-semibold ring-1 ring-[#fff]/25 transition hover:bg-[#fff]/25"
                >
                  <StudentPhoto id={c.studentId} name={c.name} photoVersion={c.photoVersion} size="xs" />
                  {firstNameOf(c.name)}
                </a>
              </li>
            ))}
          </ul>
        )}
      </HomeBanner>

      {children.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">{t.empty}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {children.map((c) => (
            <ChildCard key={c.studentId} child={c} t={t} needsSupport={needsSupport(c)} />
          ))}
        </div>
      )}

      {events.length > 0 && (
        <section aria-labelledby="hoy-familia" className="space-y-3">
          <HomeSectionTitle id="hoy-familia">{t.today}</HomeSectionTitle>
          <ol className="card divide-y divide-slate-100 p-2">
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

      <FamilyWeek weeks={weeks} />

      {announcements.length > 0 && (
        <section aria-labelledby="avisos" className="scroll-mt-20 space-y-3" id="avisos-centro">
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
 * La tarjeta de cada hijo: su foto, si va bien o necesita apoyo, dos anillos (promedio del parcial y
 * asistencia) y sus notas en barras de color con la raya de la nota mínima.
 */
function ChildCard({
  child: c,
  t,
  needsSupport,
}: {
  child: FamilyChildSummaryDto;
  t: HomeTexts;
  needsSupport: boolean;
}) {
  const passing = c.passingGrade ?? 70;
  const graded = (c.subjects ?? []).filter((s) => s.grade !== null);
  return (
    <article id={`hijo-${c.studentId}`} className="card scroll-mt-20 space-y-4 p-5">
      <div className="flex items-start gap-3">
        <Link href={`/panel/familia/${c.studentId}`} className="group flex min-w-0 flex-1 items-center gap-3">
          <StudentPhoto id={c.studentId} name={c.name} photoVersion={c.photoVersion} size="lg" />
          <span className="min-w-0">
            <span className="block text-lg font-semibold text-slate-900 group-hover:underline">{c.name}</span>
            <span className="block text-sm text-slate-500">{c.sectionLabel ?? t.noEnrollment}</span>
            {needsSupport ? (
              <span className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                {c.subjectsAtRisk.length ? t.lowIn(c.subjectsAtRisk.join(", ")) : t.needsSupport}
              </span>
            ) : (
              <span className="mt-1 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                {t.doingWell}
              </span>
            )}
          </span>
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <figure className="flex flex-col items-center gap-1 text-center">
          <ProgressRing
            value={(c.periodAverage ?? 0) / 100}
            tone={gradeTone(c.periodAverage, passing)}
            size={68}
            stroke={7}
            label={`${t.average}: ${c.periodAverage ?? "—"}`}
          >
            {c.periodAverage === null ? "—" : <CountUp value={c.periodAverage} />}
          </ProgressRing>
          <figcaption className="text-xs font-semibold text-slate-700">
            {c.periodName ?? t.period}
            <span className="block font-normal text-slate-500">{t.average}</span>
          </figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-1 text-center">
          <ProgressRing
            value={c.attendanceRate30d ?? 0}
            tone={attendanceTone(c.attendanceRate30d)}
            size={68}
            stroke={7}
            label={`${t.attendance}: ${pct(c.attendanceRate30d)}`}
          >
            <span className="text-sm">
              {c.attendanceRate30d === null ? (
                "—"
              ) : (
                <CountUp value={Math.round(c.attendanceRate30d * 100)} suffix="%" />
              )}
            </span>
          </ProgressRing>
          <figcaption className="text-xs font-semibold text-slate-700">
            {t.attendance}
            <span className="block font-normal text-slate-500">{t.absences30(c.absences30d)}</span>
          </figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-1 text-center">
          <span className="grid size-[68px] place-items-center rounded-full bg-amber-50 text-2xl font-bold tabular-nums text-amber-800">
            {c.homeworkThisWeek}
          </span>
          <figcaption className="text-xs font-semibold text-slate-700">
            {t.homework}
            <span className="block font-normal text-slate-500">{t.thisWeek}</span>
          </figcaption>
        </figure>
      </div>

      {graded.length > 0 && (
        <div className="space-y-2 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t.grades(c.periodName)}
          </p>
          <ul className="space-y-1.5">
            {graded.map((s) => {
              const g = s.grade ?? 0;
              return (
                <li key={s.subjectName} className="flex items-center gap-2 text-sm">
                  <span className="w-24 shrink-0 truncate text-slate-700 sm:w-28">{s.subjectName}</span>
                  <span className="relative h-3 flex-1 rounded-full bg-slate-100">
                    <span
                      className="barra block h-full rounded-full"
                      style={{ width: `${Math.min(100, g)}%`, background: TONE_HEX[gradeTone(g, passing)] }}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -bottom-1 w-0.5 rounded bg-slate-400"
                      style={{ left: `${passing}%` }}
                    />
                  </span>
                  <span className="w-8 shrink-0 text-right font-bold tabular-nums text-slate-900">{g}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-slate-500">{t.passingLine(passing)}</p>
        </div>
      )}

      <Link
        href={`/panel/familia/${c.studentId}`}
        className="flex items-center justify-end gap-1 text-sm font-semibold text-brand-700 hover:underline"
      >
        {t.seeAll} <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
