import {
  classDayKeys,
  type DaysValue,
  formatDay,
  formatWeekRange,
  isMeetingSchedule,
  todayInHonduras,
  WEEKDAY_LABELS,
  type Weekday,
} from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { SchoolLogo } from "@/components/school-logo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Imprimir planificación" };

/** «Lunes» o, en una jornada de fin de semana, «Encuentro del sábado». */
const dayTitle = (day: Weekday, meetings: boolean) =>
  meetings ? `Encuentro del ${WEEKDAY_LABELS[day].toLowerCase()}` : WEEKDAY_LABELS[day];

/** Hoja de la planificación para imprimir o guardar en PDF, con el membrete del centro. */
export default async function PrintPlanPage({ params }: PageProps<"/panel/planificacion/[id]/imprimir">) {
  const session = await requireRole("docente", "admin", "coordinador", "secretaria");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { plan } = await academic.getPlan(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  const days = classDayKeys(plan.assignment.classDays);
  const meetings = isMeetingSchedule(plan.assignment.classDays);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/panel/planificacion/${plan.id}`}
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← {plan.assignment.subjectName} · {plan.assignment.sectionLabel}
        </Link>
        <PrintButton />
      </div>
      <article className="card mx-auto max-w-4xl space-y-6 p-6 print:border-0 print:p-0 print:shadow-none sm:p-10">
        {session.school && (
          <header className="flex items-center justify-center gap-4 border-b-2 border-brand-700 pb-3">
            <SchoolLogo school={session.school} className="size-14" />
            <p className="text-lg font-semibold text-slate-900">{session.school.name}</p>
          </header>
        )}
        <div className="text-center">
          <h1 className="text-xl font-semibold text-slate-900">Planificación de clase</h1>
          <p className="mt-1 text-sm text-slate-700">
            {plan.assignment.subjectName} · {plan.assignment.sectionLabel} · {plan.assignment.teacherName}
          </p>
          <p className="text-sm text-slate-500">
            Semana del {formatWeekRange(plan.weekStart, plan.assignment.classDays)}
          </p>
        </div>

        {plan.fields.map((field) => {
          const value = plan.content[field.key];
          return (
            <section key={field.key} className="break-inside-avoid space-y-1">
              <h2 className="border-b border-slate-300 pb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">
                {field.label}
              </h2>
              {field.type === "dias" ? (
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  {days.map((day) => (
                    <div key={day} className="break-inside-avoid">
                      <p className="text-xs font-semibold text-slate-700">{dayTitle(day, meetings)}</p>
                      <p className="whitespace-pre-wrap text-sm text-slate-800">
                        {(value as DaysValue | undefined)?.[day] || "—"}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="whitespace-pre-wrap pt-1 text-sm text-slate-800">
                  {(value as string | undefined) || "—"}
                </p>
              )}
            </section>
          );
        })}

        <footer className="pt-4 text-xs text-slate-500">
          Entrega: {formatDay(plan.deadline)} · Impresa el {formatDay(todayInHonduras())}
        </footer>
      </article>
    </div>
  );
}
