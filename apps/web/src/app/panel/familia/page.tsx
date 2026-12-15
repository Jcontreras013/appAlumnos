import type { Metadata } from "next";
import Link from "next/link";
import { AnnouncementAnswer } from "@/components/announcement-answer";
import { AnnouncementList } from "@/components/announcement-list";
import { FamilyWeek } from "@/components/family-week";
import { StudentPhoto } from "@/components/student-photo";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { getPanelT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).family.home.title };
}

const pct = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

export default async function FamilyHomePage() {
  const session = await requireRole("padre");
  const t = (await getPanelT()).family.home;
  const [children, announcements, weeks] = await Promise.all([
    academic.familyChildren(session.accessToken),
    academic.familyAnnouncements(session.accessToken).catch(() => []),
    academic.familyWeek(session.accessToken).catch(() => []),
  ]);
  const firstName = session.user.name.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{t.hello(firstName ?? "")}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.intro(session.school?.name ?? "")}</p>
      </div>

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
                {c.subjectsAtRisk.length > 0 || c.absences30d >= 5 ? (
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
