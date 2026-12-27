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
 * «Lo próximo», dentro de la tarjeta principal del alumno: la tarea o el examen que vence primero, con
 * cuenta regresiva (se actualiza sola cada medio minuto) y el botón para ir a entregarla. Sin pendientes,
 * «¡Estás al día!».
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
      <div className="flex items-center gap-3">
        <span className="sello boton-vivo grid size-12 shrink-0 place-items-center rounded-2xl">
          <Icon name="check" className="size-7" />
        </span>
        <div>
          <p className="text-[19px] font-bold text-[#fff]">{t.allDone}</p>
          <p className="text-[13.5px] text-[#8a97ab] dark:text-[#e6ebf2]/70">{t.allDoneHint}</p>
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
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8a97ab] dark:text-[#e6ebf2]/70">
        {t.nextUp} · {item.subjectName}
        <span className="sr-only"> · {item.kind === "tarea" ? t.task : t.quiz}</span>
      </p>
      <p className="mt-1 text-[19px] font-bold leading-snug text-[#fff]">{item.title}</p>
      {overdue ? (
        <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-400/90 px-3 py-1.5 text-sm font-semibold text-[#422006]">
          <Icon name="clock" className="size-4" />
          {t.lateOk}
        </p>
      ) : (
        <>
          <p className="sr-only">{item.opensAt ? t.opensIn : t.dueIn}</p>
          <div className="mt-3 grid grid-cols-3 gap-2.5" role="timer" aria-live="off">
            {boxes.map((b) => (
              <span
                key={b.unit}
                className="rounded-[14px] bg-[#fff]/[0.06] pb-1.5 pt-2 text-center dark:bg-[#fff]/[0.07]"
              >
                <span
                  className="cifra-vivo block text-[29px] font-extrabold tabular-nums leading-none"
                  suppressHydrationWarning
                >
                  {String(b.n).padStart(2, "0")}
                </span>
                <span
                  className="mt-1 block text-[11px] text-[#8a97ab] dark:text-[#e6ebf2]/65"
                  suppressHydrationWarning
                >
                  {b.unit}
                </span>
              </span>
            ))}
          </div>
        </>
      )}
      <Link
        href={upcomingHref(item)}
        className="boton-vivo mt-3 flex h-[46px] w-full items-center justify-center gap-2 rounded-[14px] px-4 text-[15px] font-bold transition hover:brightness-110"
      >
        {action}
        <Icon name="arrow" className="size-[18px]" />
      </Link>
      {more > 0 && (
        <p className="mt-2 text-center text-xs text-[#8a97ab] dark:text-[#e6ebf2]/65">{t.andMore(more)}</p>
      )}
    </div>
  );
}
