import {
  type FamilyChildDto,
  formatDayOffRange,
  mondayOf,
  type ScheduleDto,
  todayInHonduras,
} from "@escolar/shared";
import type { ReactNode } from "react";
import { ConductRecordList } from "@/components/conduct-incident";
import { AttendanceCalendar, GradesTrend } from "@/components/family-charts";
import { Kpi } from "@/components/kpi";
import { ScheduleGrid } from "@/components/schedule-grid";
import { SubjectIcon } from "@/components/subject-icon";
import { formatDayIn, formatRangeIn, formatWeekRangeIn } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";

const pct = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

/**
 * Notas, asistencia, tareas de la semana, conducta y horario de un alumno: lo que ve su familia
 * («Mis hijos») y lo que ve el propio alumno («Mis notas»).
 */
export async function ChildOverview({
  child,
  schedule,
  viewer,
}: {
  child: FamilyChildDto;
  schedule: ScheduleDto | null;
  viewer: "familia" | "alumno";
}) {
  const { period, subjects, attendance, homework, passingGrade } = child;
  const week = mondayOf(todayInHonduras());
  const projected = subjects
    .map((s) => (period ? s.grades[period.id]?.projected : null))
    .filter((p): p is number => p !== null && p !== undefined);
  const periodAverage = projected.length
    ? Math.round(projected.reduce((a, b) => a + b, 0) / projected.length)
    : null;
  const atRisk = subjects.filter((s) => s.atRisk);
  const self = viewer === "alumno";
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.family.overview;
  const labels = all.family.labels;
  const day = (iso: string) => formatDayIn(locale, iso);

  return (
    <>
      {(atRisk.length > 0 || attendance.absences30d >= 5) && (
        <section
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">{t.alertTitle(self)}</p>
          <ul className="mt-1 list-disc pl-5">
            {atRisk.map((s) => (
              <li key={s.assignmentId}>
                {t.atRisk(
                  s.subjectName,
                  (period ? s.grades[period.id]?.projected : null) ?? "—",
                  passingGrade,
                )}
              </li>
            ))}
            {attendance.absences30d >= 5 && <li>{t.missed(self, attendance.absences30d)}</li>}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={t.periodAverage(period?.name ?? null)}
          value={periodAverage ?? "—"}
          hint={t.periodAverageHint}
          tone={periodAverage !== null && periodAverage < passingGrade ? "alert" : "neutral"}
        />
        <Kpi label={t.attendance} value={pct(attendance.rate30d)} hint={t.last30} />
        <Kpi
          label={t.absences}
          value={attendance.absences30d}
          hint={t.absencesHint(attendance.tardies30d, attendance.justified30d)}
          tone={attendance.absences30d >= 5 ? "alert" : "neutral"}
        />
        <Kpi label={t.yearAverage} value={child.generalAverage ?? "—"} hint={t.yearAverageHint} />
      </section>

      <Card title={t.homeworkTitle}>
        {homework.length === 0 ? (
          <Empty>{t.noHomework}</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {homework.map((h) => (
              <li key={`${h.subjectName}-${h.weekStart}`} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold text-slate-900">
                    <SubjectIcon name={h.subjectName} size="sm" />
                    {h.subjectName}
                  </span>
                  <span className="text-xs text-slate-500">
                    {h.weekStart === week ? t.thisWeek : t.nextWeek} ·{" "}
                    {formatWeekRangeIn(locale, h.weekStart)}
                  </span>
                </div>
                {h.topic && <p className="mt-0.5 text-slate-600">{t.topic(h.topic)}</p>}
                {h.homework && (
                  <p className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-slate-800">
                    {h.homework}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t.gradesTitle(period?.name ?? null)}>
        {subjects.length === 0 ? (
          <Empty>{t.noSubjects}</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {subjects.map((s) => {
              const g = period ? s.grades[period.id] : undefined;
              return (
                <li key={s.assignmentId} className="px-4 py-3">
                  <details>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <SubjectIcon name={s.subjectName} />
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900">{s.subjectName}</span>
                          <span className="block text-xs text-slate-500">{s.teacherName}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-sm tabular-nums">
                        {g?.grade !== null && g?.grade !== undefined ? (
                          <strong className={g.grade < passingGrade ? "text-red-700" : "text-slate-900"}>
                            {g.grade}
                          </strong>
                        ) : g?.projected !== null && g?.projected !== undefined ? (
                          <span className={s.atRisk ? "font-semibold text-red-700" : "text-slate-900"}>
                            {t.goingWith(g.projected)}
                          </span>
                        ) : (
                          <span className="text-slate-400">{t.noGrades}</span>
                        )}
                        {g && (
                          <span className="block text-xs text-slate-500">
                            {t.pointsGraded(g.points, g.possible)}
                          </span>
                        )}
                      </span>
                    </summary>
                    {s.activities.length > 0 && (
                      <table className="mt-3 w-full text-sm">
                        <tbody className="divide-y divide-slate-100">
                          {s.activities.map((a) => (
                            <tr key={`${a.name}-${a.date}`}>
                              <td className="py-1.5 pr-2 text-slate-700">{a.name}</td>
                              <td className="py-1.5 pr-2 text-xs text-slate-500">{day(a.date)}</td>
                              <td className="py-1.5 text-right tabular-nums">
                                {a.points === null ? (
                                  <span className="text-amber-700">{t.pending}</span>
                                ) : (
                                  <>
                                    <strong>{a.points}</strong>
                                    <span className="text-slate-500"> / {a.maxPoints}</span>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <GradesTrend child={child} t={all.family.charts} />

      {child.conduct.length > 0 && (
        <Card title={t.conduct}>
          <p className="px-4 pt-3 text-xs text-slate-500">{t.conductNote(self)}</p>
          <ConductRecordList records={child.conduct} />
        </Card>
      )}

      <AttendanceCalendar child={child} self={self} t={all.family} />

      {child.upcomingDaysOff.length > 0 && (
        <Card title={t.daysOff}>
          <ul className="divide-y divide-slate-100">
            {child.upcomingDaysOff.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-sm">
                <span className="font-medium text-slate-900">{d.name}</span>
                <span className="text-slate-500">
                  {labels.dayOff[d.kind]} ·{" "}
                  {locale === "es" ? formatDayOffRange(d, day) : formatRangeIn(locale, d.startsOn, d.endsOn)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {schedule && schedule.slots.length > 0 && (
        <Card title={t.schedule}>
          <div className="p-4">
            <ScheduleGrid schedule={schedule} show="teacher" />
          </div>
        </Card>
      )}
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 dark:bg-[#fff]/[0.05]">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="px-4 py-6 text-center text-sm text-slate-500">{children}</p>
);
