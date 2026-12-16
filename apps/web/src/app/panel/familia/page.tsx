import type { Metadata } from "next";
import Link from "next/link";
import { AnnouncementAnswer } from "@/components/announcement-answer";
import { AnnouncementList } from "@/components/announcement-list";
import { FamilyWeek } from "@/components/family-week";
import { type BannerAction, type BannerChip, HomeBanner } from "@/components/home-banner";
import { StudentPhoto } from "@/components/student-photo";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).family.home.title };
}

const pct = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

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

  return (
    <div className="space-y-6">
      <HomeBanner
        firstName={firstNameOf(session.user.name)}
        subtitle={`${b.family} · ${session.school?.name ?? ""}`}
        school={session.school}
        summary={summary.slice(0, 4)}
        actions={actions}
        locale={locale}
      />

      <FamilyWeek weeks={weeks} />

      {announcements.length > 0 && (
        <section aria-labelledby="avisos" className="space-y-3">
          <h2 id="avisos" className="font-semibold text-slate-900">
            {t.notices}
          </h2>
          <AnnouncementList items={announcements} action={(a) => <AnnouncementAnswer item={a} />} />
        </section>
      )}

      {children.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">{t.empty}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {children.map((c) => (
            <Link
              key={c.studentId}
              href={`/panel/familia/${c.studentId}`}
              className="card block space-y-4 p-5 transition hover:border-brand-500 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <StudentPhoto id={c.studentId} name={c.name} photoVersion={c.photoVersion} size="lg" />
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-slate-900">{c.name}</h2>
                    <p className="text-sm text-slate-500">{c.sectionLabel ?? t.noEnrollment}</p>
                  </div>
                </div>
                {needsSupport(c) ? (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                    {t.needsSupport}
                  </span>
                ) : (
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                    {t.doingWell}
                  </span>
                )}
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <Stat label={c.periodName ?? t.period} value={c.periodAverage ?? "—"} hint={t.average} />
                <Stat
                  label={t.attendance}
                  value={pct(c.attendanceRate30d)}
                  hint={t.absences30(c.absences30d)}
                />
                <Stat label={t.homework} value={c.homeworkThisWeek} hint={t.thisWeek} />
              </dl>
              {c.subjectsAtRisk.length > 0 && (
                <p className="text-sm text-red-800">{t.lowIn(c.subjectsAtRisk.join(", "))}</p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2 py-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums text-slate-900">{value}</dd>
      <dd className="text-[11px] text-slate-500">{hint}</dd>
    </div>
  );
}
