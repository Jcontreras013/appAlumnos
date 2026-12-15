import { addDays, EXCUSE_PAST_DAYS, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChildOverview } from "@/components/child-overview";
import { ExcusePanel } from "@/components/excuse-panel";
import { FamilyHealth } from "@/components/family-health";
import { StudentPhoto } from "@/components/student-photo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { getPanelT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).family.child.title };
}

export default async function ChildPage({ params }: PageProps<"/panel/familia/[id]">) {
  const session = await requireRole("padre");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [child, schedule, excuses, health] = await Promise.all([
    academic.familyChild(session.accessToken, id).catch((err) => {
      if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
      throw err;
    }),
    academic.childSchedule(session.accessToken, id).catch(() => null),
    academic.familyExcuses(session.accessToken, id).catch(() => []),
    academic.familyHealth(session.accessToken, id).catch(() => null),
  ]);
  const today = todayInHonduras();
  const absences = child.attendance.recent
    .filter((d) => d.status === "ausente" && d.date >= addDays(today, -EXCUSE_PAST_DAYS))
    .map((d) => d.date);
  const { student, period } = child;
  const t = await getPanelT();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/familia" className="text-sm text-slate-500 hover:text-slate-900">
          {t.family.child.back}
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <StudentPhoto id={student.id} name={student.name} photoVersion={student.photoVersion} size="lg" />
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold text-slate-900">{student.name}</h1>
              <p className="text-sm text-slate-500">
                {student.sectionLabel ?? t.family.home.noEnrollment} ·{" "}
                {t.family.child.year(student.schoolYearName ?? "—")}
                {period && ` · ${period.name}`}
              </p>
            </div>
          </div>
          <Link href={`/panel/familia/${student.id}/boleta`} className="btn-secondary">
            {t.family.child.reportCard}
          </Link>
        </div>
      </div>

      <ChildOverview child={child} schedule={schedule} viewer="familia" />

      <ExcusePanel studentId={student.id} today={today} absences={absences} excuses={excuses} />

      {health && <FamilyHealth health={health} />}
    </div>
  );
}
