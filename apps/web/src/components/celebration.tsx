"use client";

import type { StudentAchievementDto } from "@escolar/shared";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { achievementText, BADGE_STYLE } from "@/lib/achievements";
import { buzz } from "@/lib/haptics";
import { useT } from "@/lib/i18n/client";

const COLORS = ["#10a37f", "#6d7cff", "#f59e0b", "#ef4444", "#4cc3ff", "#ec4899", "#22c55e"];

/** Confeti que cae una vez sobre toda la pantalla (no se ve si el sistema pide menos movimiento). */
export function Confetti({ count = 48 }: { count?: number }) {
  // Las posiciones se arman una vez por festejo (al azar, solo en el navegador).
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: Math.random() * 100,
        drift: (Math.random() - 0.5) * 30,
        spin: 360 + Math.random() * 540,
        delay: Math.random() * 0.6,
        time: 2.2 + Math.random() * 1.4,
        color: COLORS[i % COLORS.length],
        round: i % 3 === 0,
      })),
    [count],
  );
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {pieces.map((p, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: piezas fijas mientras dura el festejo
          key={i}
          className="confeti"
          style={
            {
              left: `${p.left}%`,
              background: p.color,
              borderRadius: p.round ? "9999px" : undefined,
              "--confeti-x": `${p.drift}vw`,
              "--confeti-giro": `${p.spin}deg`,
              "--confeti-d": `${p.delay}s`,
              "--confeti-t": `${p.time}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** El sello verde con la palomita del centro del festejo. */
export function DoneSeal() {
  return (
    <div className="sello mx-auto grid size-24 place-items-center rounded-full bg-brand-500 shadow-lg shadow-brand-500/30">
      <span className="grid size-[4.75rem] place-items-center rounded-full bg-white">
        <svg viewBox="0 0 24 24" className="size-11 text-brand-600" aria-hidden="true">
          <path
            d="M5 12.5l4.2 4.2L19 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </div>
  );
}

/**
 * La ventana del festejo: fondo oscuro, confeti y la tarjeta. Se cierra con Escape o tocando fuera, y
 * el teléfono vibra una vez al abrirse (en la app).
 */
export function CelebrationDialog({
  labelledBy,
  onClose,
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    buzz("exito");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-[#0f172a]/50 p-4 backdrop-blur-sm"
    >
      <button
        type="button"
        aria-label="Cerrar"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
      <Confetti />
      <div className="festejo relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        {children}
      </div>
    </div>
  );
}

/** «1 día», «3 horas», «20 min»: cuánto antes de la fecha entregó. */
function aheadText(ms: number, t: ReturnType<typeof useT>["family"]["student"]) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes >= 1440) {
    const d = Math.floor(minutes / 1440);
    return `${d} ${t.days(d)}`;
  }
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    return `${h} ${t.hours(h)}`;
  }
  return `${Math.max(1, minutes)} ${t.minutes}`;
}

export interface TurnInResult {
  kind: "tarea" | "examen";
  title: string;
  subject: string | null;
  /** Cuándo vence (la tarea) o cerraba (el examen). */
  dueAt: string | null;
  submittedAt: string | null;
  late: boolean;
  /** La racha de tareas a tiempo después de esta (solo la cuenta del alumno). */
  streak: number | null;
  best: number | null;
  /** El logro que ganó con esta entrega, si ganó uno. */
  badge: StudentAchievementDto | null;
}

/**
 * El festejo del alumno al entregar una tarea o terminar un examen: confeti, cuánto antes de la fecha,
 * su racha de tareas a tiempo y el logro nuevo si lo ganó.
 */
export function TurnInDone({ result, onClose }: { result: TurnInResult; onClose: () => void }) {
  const t = useT().family.student;
  const d = t.done;
  const main = useRef<HTMLAnchorElement>(null);
  useEffect(() => main.current?.focus(), []);
  const ahead =
    result.dueAt && result.submittedAt ? Date.parse(result.dueAt) - Date.parse(result.submittedAt) : null;
  const when = result.late
    ? d.late
    : ahead !== null && ahead > 0
      ? d.early(aheadText(ahead, t))
      : ahead !== null
        ? d.onTime
        : null;
  const streak = result.streak;
  const badge = result.badge ? achievementText(t, result.badge) : null;
  const bars = streak ? Math.min(streak, 10) : 0;

  return (
    <CelebrationDialog labelledBy="entrega-lista" onClose={onClose}>
      <DoneSeal />
      <h2 id="entrega-lista" className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
        {result.kind === "tarea" ? d.task : d.quiz}
      </h2>
      <p className="mt-1 text-sm text-slate-600">{result.title}</p>
      {(result.subject || when) && (
        <p className="text-sm text-slate-500">{[result.subject, when].filter(Boolean).join(" · ")}</p>
      )}

      {streak !== null && streak > 0 && (
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-amber-50 p-3 text-left">
          <span aria-hidden="true" className="text-3xl">
            🔥
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">
              {streak === 1 ? d.streakStart : d.streak(streak)}
            </p>
            <p className="text-xs text-slate-600">
              {streak === 1 ? d.streakStartHint : streak >= (result.best ?? 0) ? d.best : d.keepItUp}
            </p>
            {bars > 1 && (
              <div aria-hidden="true" className="mt-2 flex gap-1">
                {Array.from({ length: 10 }, (_, i) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: diez rayitas fijas
                    key={i}
                    className={`h-1.5 flex-1 rounded-full ${i < bars ? "bg-amber-500" : "bg-amber-200"}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {badge && result.badge && (
        <div
          className={`sello mt-3 flex items-center gap-3 rounded-2xl p-3 text-left ring-1 ${BADGE_STYLE[result.badge.key].className}`}
        >
          <span aria-hidden="true" className="text-3xl">
            🏅
          </span>
          <div>
            <p className="text-sm font-bold">{d.newBadge(badge.title)}</p>
            <p className="text-xs opacity-80">{badge.detail}</p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-2">
        <Link ref={main} href="/panel" className="btn-primary w-full justify-center py-3">
          {d.next} →
        </Link>
        <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>
          {d.stay}
        </button>
      </div>
    </CelebrationDialog>
  );
}
