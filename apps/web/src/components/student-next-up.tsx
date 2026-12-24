"use client";

import type { StudentUpcomingDto } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";

/** Días, horas y minutos que faltan (todo en cero si ya pasó). */
function left(target: number, now: number) {
  const minutes = Math.max(0, Math.floor((target - now) / 60_000));
  return {
    days: Math.floor(minutes / 1440),
    hours: Math.floor((minutes % 1440) / 60),
    minutes: minutes % 60,
  };
}

export const upcomingHref = (u: StudentUpcomingDto) =>
  (u.kind === "tarea"
    ? `/panel/aula/${u.assignmentId}/tareas/${u.id}`
    : `/panel/aula/${u.assignmentId}/examenes/${u.id}`) as Route;

/**
 * «Lo próximo» en el banner del alumno: la tarea o el examen que vence primero, con cuenta regresiva
 * (se actualiza sola cada medio minuto) y el botón para ir a entregarla. Sin pendientes, «¡Estás al día!».
 */
export function StudentNextUp({
  item,
  more,
  serverNow,
}: {
  item: StudentUpcomingDto | null;
  /** Cuántos pendientes más hay después de este. */
  more: number;
  /** La hora del servidor al armar la página: la cuenta empieza con ella y sigue con la del teléfono. */
  serverNow: number;
}) {
  const t = useT().family.student;
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  if (!item)
    return (
      <div className="relative mt-5 flex items-center gap-3 rounded-2xl bg-[#fff]/15 p-4 ring-1 ring-[#fff]/25">
        <span className="sello grid size-11 shrink-0 place-items-center rounded-full bg-[#fff] text-brand-600">
          <Icon name="check" className="size-6" />
        </span>
        <div>
          <p className="font-bold">{t.allDone}</p>
          <p className="text-sm text-[#fff]/85">{t.allDoneHint}</p>
        </div>
      </div>
    );

  const target = Date.parse(item.opensAt ?? item.dueAt);
  const overdue = target <= now;
  const { days, hours, minutes } = left(target, now);
  const action =
    item.kind === "tarea"
      ? item.started
        ? t.keepGoing
        : t.turnIn
      : item.opensAt
        ? t.seeQuiz
        : item.started
          ? t.keepQuiz
          : t.takeQuiz;
  const boxes = [
    { n: days, unit: t.days(days) },
    { n: hours, unit: t.hours(hours) },
    { n: minutes, unit: t.minutes },
  ];

  return (
    <div className="relative mt-5 rounded-2xl bg-[#fff]/15 p-4 ring-1 ring-[#fff]/25 sm:max-w-md">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[#fff]/85">
        {t.nextUp} · {item.kind === "tarea" ? t.task : t.quiz} · {item.subjectName}
      </p>
      <p className="mt-1 text-lg font-bold leading-snug">{item.title}</p>
      {overdue ? (
        <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-400/90 px-3 py-1.5 text-sm font-semibold text-[#422006]">
          <Icon name="clock" className="size-4" />
          {t.lateOk}
        </p>
      ) : (
        <>
          <p className="mt-3 text-xs font-medium text-[#fff]/80">{item.opensAt ? t.opensIn : t.dueIn}</p>
          <div className="mt-1 grid grid-cols-3 gap-2" role="timer" aria-live="off">
            {boxes.map((b) => (
              <span key={b.unit} className="rounded-xl bg-[#fff] py-1.5 text-center text-brand-700 shadow-sm">
                <span
                  className="block text-2xl font-extrabold tabular-nums leading-none"
                  suppressHydrationWarning
                >
                  {b.n}
                </span>
                <span className="block text-[11px] font-semibold" suppressHydrationWarning>
                  {b.unit}
                </span>
              </span>
            ))}
          </div>
        </>
      )}
      <Link
        href={upcomingHref(item)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#fff] px-4 py-2.5 text-sm font-bold text-brand-600 shadow-sm transition hover:bg-[#fff]/90"
      >
        {action}
        <span aria-hidden="true">→</span>
      </Link>
      {more > 0 && <p className="mt-2 text-center text-xs text-[#fff]/80">{t.andMore(more)}</p>}
    </div>
  );
}
