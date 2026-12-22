"use client";

import type { TeacherTodayDto } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { SubjectIcon } from "@/components/subject-icon";
import {
  durationText,
  type Focus,
  focusOf,
  formatHour,
  type Moment,
  minutesNow,
  momentsOf,
  type TodayClass,
} from "@/lib/class-time";

/**
 * El día del maestro en su inicio: arriba, dentro del saludo, lo que tiene enfrente ahora (la clase que
 * va, una asistencia pendiente o la próxima clase) con un botón grande; abajo, sus clases de hoy en
 * orden. La hora sale del servidor al abrir y el navegador la va moviendo cada medio minuto.
 */

function useNow(serverNow: number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(minutesNow());
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const attendanceHref = (c: TodayClass) => `/panel/cuaderno/asistencia/${c.sectionId}` as Route;
const gradesHref = (c: TodayClass) => `/panel/cuaderno/notas/${c.assignmentId}` as Route;
const classroomHref = (c: TodayClass) => `/panel/aula/${c.assignmentId}` as Route;

function hours(c: TodayClass) {
  if (!c.startsAt) return null;
  return c.endsAt ? `${formatHour(c.startsAt)} – ${formatHour(c.endsAt)}` : formatHour(c.startsAt);
}

// En el banner el blanco es fijo (#fff): en modo oscuro «white» pasa a ser la superficie oscura.
const SOLID = "bg-[#fff] text-brand-600 shadow-sm hover:bg-[#fff]/90";
const GHOST = "bg-[#fff]/15 text-[#fff] ring-1 ring-[#fff]/25 hover:bg-[#fff]/25";

function BannerButton({
  href,
  icon,
  children,
  solid = false,
}: {
  href: Route;
  icon?: IconName;
  children: React.ReactNode;
  solid?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
        solid ? `${SOLID} w-full sm:w-auto` : `${GHOST} flex-1 sm:flex-none`
      }`}
    >
      {icon && <Icon name={icon} className="size-4" />}
      {children}
    </Link>
  );
}

export function TeacherNow({ today, serverNow }: { today: TeacherTodayDto; serverNow: number }) {
  const now = useNow(serverNow);
  const shell =
    "relative mt-5 rounded-2xl bg-[#fff]/15 p-4 ring-1 ring-[#fff]/25 backdrop-blur-sm sm:p-5 print:hidden";

  if (today.dayOff || today.classes.length === 0) {
    return (
      <div className={shell}>
        <Headline
          icon="calendar"
          eyebrow="Hoy"
          title={today.dayOff ? "Hoy no hay clases" : "Hoy no tienes clases en tu horario"}
          detail={today.dayOff ? today.dayOff.name : "Aprovecha para planificar o calificar."}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <BannerButton href="/panel/planificacion" icon="planner" solid>
            Planificación
          </BannerButton>
          <BannerButton href="/panel/horario" icon="clock">
            Tu horario
          </BannerButton>
        </div>
      </div>
    );
  }

  const focus = focusOf(today.classes, now);
  if (focus.kind === "listo") {
    const pending = today.toGrade[0];
    return (
      <div className={shell}>
        <Headline
          icon="check"
          eyebrow={focus.finished ? "Clases terminadas" : "Asistencia"}
          title={focus.finished ? "¡Terminaste tus clases de hoy!" : "¡Todo al día!"}
          detail={`Ya pasaste la asistencia de ${
            today.classes.length === 1 ? "tu clase" : `tus ${today.classes.length} clases`
          } de hoy.`}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          {pending ? (
            <BannerButton
              href={
                `/panel/aula/${pending.assignmentId}/${pending.kind === "examen" ? "examenes" : "tareas"}/${pending.id}` as Route
              }
              icon="check"
              solid
            >
              Calificar ({today.toGradeTotal})
            </BannerButton>
          ) : (
            <BannerButton href="/panel/planificacion" icon="planner" solid>
              Planificación
            </BannerButton>
          )}
          <BannerButton href="/panel/cuaderno" icon="clipboard">
            Asistencia y notas
          </BannerButton>
        </div>
      </div>
    );
  }

  const { cls } = focus;
  return (
    <div className={shell}>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#fff]/85">
        {focus.kind === "ahora" && (
          <span aria-hidden="true" className="en-vivo size-2 rounded-full bg-[#fff]" />
        )}
        {eyebrowOf(focus)}
      </p>
      <div className="mt-2 flex items-center gap-3">
        <SubjectIcon name={cls.subjectName} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold tracking-tight sm:text-xl">
            {cls.subjectName} · {cls.sectionLabel}
          </p>
          <p className="truncate text-sm text-[#fff]/85">
            {[hours(cls), cls.substituting && "cubres como sustituto"].filter(Boolean).join(" · ") ||
              (focus.kind === "pendiente" ? "Falta pasar la asistencia" : "")}
          </p>
        </div>
      </div>
      {focus.kind === "ahora" && (
        <div
          className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#fff]/20"
          role="progressbar"
          aria-label="Avance de la clase"
          aria-valuenow={Math.round(focus.progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-[#fff] transition-[width] duration-700"
            style={{ width: `${Math.round(focus.progress * 100)}%` }}
          />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {cls.attendanceTaken ? (
          <span
            className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold sm:w-auto ${GHOST}`}
          >
            <Icon name="check" className="size-4" /> Asistencia lista
          </span>
        ) : (
          <BannerButton href={attendanceHref(cls)} icon="clipboard" solid>
            Pasar asistencia
          </BannerButton>
        )}
        <BannerButton href={gradesHref(cls)} icon="grades">
          Notas
        </BannerButton>
        <BannerButton href={classroomHref(cls)} icon="book">
          Aula
        </BannerButton>
      </div>
    </div>
  );
}

function eyebrowOf(focus: Exclude<Focus, { kind: "listo" }>) {
  if (focus.kind === "ahora") return `Ahora · termina en ${durationText(focus.left)}`;
  if (focus.kind === "pendiente")
    return focus.cls.startsAt ? "Te quedó pendiente la asistencia" : "Te falta la asistencia";
  return focus.inMinutes <= 90
    ? `Tu próxima clase · empieza en ${durationText(focus.inMinutes)}`
    : `Tu próxima clase · a las ${formatHour(focus.cls.startsAt ?? "")}`;
}

function Headline({
  icon,
  eyebrow,
  title,
  detail,
}: {
  icon: IconName;
  eyebrow: string;
  title: string;
  detail: string;
}) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#fff]/85">{eyebrow}</p>
      <div className="mt-2 flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#fff] text-brand-600">
          <Icon name={icon} className="size-7" />
        </span>
        <div className="min-w-0">
          <p className="text-lg font-bold tracking-tight sm:text-xl">{title}</p>
          <p className="text-sm text-[#fff]/85">{detail}</p>
        </div>
      </div>
    </>
  );
}

// ───────────────────────────── La línea del día ─────────────────────────────

const CHIPS: Record<Exclude<Moment, "luego">, { text: string; className: string }> = {
  ahora: { text: "Ahora", className: "bg-brand-600 text-white" },
  hecha: { text: "Asistencia", className: "bg-emerald-50 text-emerald-700" },
  siguiente: { text: "Siguiente", className: "bg-indigo-50 text-indigo-700" },
  pendiente: { text: "Sin asistencia", className: "bg-amber-50 text-amber-800" },
};

export function TeacherTimeline({ today, serverNow }: { today: TeacherTodayDto; serverNow: number }) {
  const now = useNow(serverNow);
  const moments = momentsOf(today.classes, now);
  return (
    <section id="clases-de-hoy" className="scroll-mt-24 space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Tus clases de hoy</h2>
      {today.dayOff ? (
        <p className="card flex items-center gap-3 p-4 text-sm text-slate-600">
          <Icon name="calendar" className="size-5 text-brand-600" />
          Hoy no hay clases: {today.dayOff.name}.
        </p>
      ) : today.classes.length === 0 ? (
        <p className="card p-4 text-sm text-slate-500">Hoy no tienes clases en tu horario.</p>
      ) : (
        <ol className="card space-y-1 p-2">
          {today.classes.map((c, i) => {
            const moment = moments[i] ?? "luego";
            const chip = moment === "luego" ? null : CHIPS[moment];
            return (
              <li
                key={`${c.assignmentId}-${c.startsAt}`}
                aria-current={moment === "ahora" ? "time" : undefined}
                className={`flex flex-wrap items-center gap-3 rounded-xl p-3 ${
                  moment === "ahora" ? "bg-brand-50 ring-1 ring-brand-200" : ""
                }`}
              >
                {c.startsAt && (
                  <div
                    className="w-12 shrink-0 text-sm tabular-nums text-slate-500"
                    title={hours(c) ?? undefined}
                  >
                    <span
                      className={`block font-semibold ${moment === "ahora" ? "text-brand-700" : "text-slate-900"}`}
                    >
                      {formatHour(c.startsAt, true)}
                    </span>
                    {c.endsAt && formatHour(c.endsAt, true)}
                  </div>
                )}
                <SubjectIcon name={c.subjectName} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-medium text-slate-900">{c.subjectName}</span>
                    {chip && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${chip.className}`}
                      >
                        {moment === "hecha" && <Icon name="check" className="size-3" />}
                        {chip.text}
                      </span>
                    )}
                  </p>
                  <p className="truncate text-sm text-slate-500">
                    {c.sectionLabel}
                    {c.substituting && " · cubres como sustituto"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!c.attendanceTaken && (
                    <Link href={attendanceHref(c)} className="btn-primary px-3 py-1.5 text-xs">
                      Pasar asistencia
                    </Link>
                  )}
                  <Link href={gradesHref(c)} className="btn-secondary px-3 py-1.5 text-xs">
                    Notas
                  </Link>
                  <Link href={classroomHref(c)} className="btn-secondary px-3 py-1.5 text-xs">
                    Aula
                  </Link>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
