import { type FamilyWeekDto, formatLempiras } from "@escolar/shared";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { formatDayIn } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";

/** Una línea del resumen: ícono, lo que pasó y, si hace falta, el detalle. */
function Line({
  icon,
  tone = "neutral",
  children,
}: {
  icon: "check" | "alert" | "grades" | "book" | "wallet";
  tone?: "ok" | "warn" | "bad" | "neutral";
  children: React.ReactNode;
}) {
  const color = {
    ok: "text-emerald-600",
    warn: "text-amber-600",
    bad: "text-red-600",
    neutral: "text-slate-400",
  }[tone];
  return (
    <li className="flex items-start gap-2 text-sm text-slate-700">
      <Icon name={icon} className={`mt-0.5 size-4 ${color}`} />
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/**
 * «Así va la semana» en el inicio de la familia: por cada hijo, la asistencia de lunes a hoy, las notas
 * de actividades de esta semana, las tareas y el próximo pago. Los viernes en la tarde llega un aviso
 * al teléfono para que lo revisen.
 */
export async function FamilyWeek({ weeks }: { weeks: FamilyWeekDto[] }) {
  if (weeks.length === 0) return null;
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.family.week;
  const day = (iso: string) => formatDayIn(locale, iso);
  const monday = weeks[0]?.weekStart;
  return (
    <section aria-labelledby="semana" className="card overflow-hidden">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 id="semana" className="font-semibold text-slate-900">
          {t.title}
        </h2>
        {monday && <p className="text-sm text-slate-500">{t.since(day(monday))}</p>}
      </div>
      <div className="grid divide-y divide-slate-200 md:grid-cols-2 md:divide-x md:divide-y-0">
        {weeks.map((w) => {
          const a = w.attendance;
          const missed = a.absent + a.justified;
          return (
            <div key={w.studentId} className="space-y-3 px-5 py-4">
              <Link
                href={`/panel/familia/${w.studentId}`}
                className="font-semibold text-slate-900 hover:text-brand-700 hover:underline"
              >
                {w.name}
              </Link>
              <ul className="space-y-2">
                <Line
                  icon={a.absent > 0 ? "alert" : "check"}
                  tone={a.days === 0 ? "neutral" : a.absent > 0 ? "warn" : "ok"}
                >
                  {a.days === 0 ? t.noAttendance : t.attended(a.present + a.late, a.days)}
                  {missed > 0 && t.missed(missed, a.justified)}
                  {a.late > 0 && t.late(a.late)}
                </Line>
                <Line icon="grades" tone={w.newGrades.length ? "ok" : "neutral"}>
                  {w.newGrades.length === 0 ? (
                    t.noGrades
                  ) : (
                    <>
                      {t.newGrades(w.newGrades.length)}:
                      <span className="block text-xs text-slate-500">
                        {w.newGrades
                          .slice(0, 4)
                          .map((g) => t.gradeLine(g.subjectName, g.activity, g.points, g.maxPoints))
                          .join(" · ")}
                        {w.newGrades.length > 4 && " · …"}
                      </span>
                    </>
                  )}
                </Line>
                <Line icon="book" tone={w.homework.length ? "warn" : "neutral"}>
                  {w.homework.length === 0 ? (
                    t.noHomework
                  ) : (
                    <>
                      {t.homework(w.homework.length)}:
                      <span className="block text-xs text-slate-500">
                        {w.homework.map((h) => `${h.subjectName}: ${h.homework}`).join(" · ")}
                      </span>
                    </>
                  )}
                </Line>
                <Line icon="wallet" tone={!w.nextCharge ? "ok" : w.nextCharge.overdue ? "bad" : "neutral"}>
                  {!w.nextCharge ? (
                    t.paidUp
                  ) : (
                    <>
                      {w.nextCharge.overdue ? t.overduePayment : t.nextPayment}: {w.nextCharge.name},{" "}
                      {formatLempiras(w.nextCharge.amountCents)} ·{" "}
                      {t.due(w.nextCharge.overdue, day(w.nextCharge.dueOn))}
                      {w.overdueCharges > 1 && t.overdueCount(w.overdueCharges)}.{" "}
                      <Link
                        href="/panel/pagos/familia"
                        className="font-semibold text-brand-700 hover:underline"
                      >
                        {t.viewPayments}
                      </Link>
                    </>
                  )}
                </Line>
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
