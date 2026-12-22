"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";

const COLORS = ["#10a37f", "#6d7cff", "#f59e0b", "#ef4444", "#4cc3ff", "#ec4899", "#22c55e"];

/**
 * El festejo al terminar la asistencia: confeti, el resumen, en cuántos segundos la pasó y su racha de
 * días seguidos. Se cierra con Escape, con «Seguir aquí» o tocando fuera.
 */
export function AttendanceDone({
  sectionLabel,
  seconds,
  totals,
  absent,
  streak,
  onClose,
}: {
  sectionLabel: string;
  /** En cuántos segundos la pasó en esta visita; null si no se sabe. */
  seconds: number | null;
  totals: { presente: number; ausente: number; tarde: number; justificada: number };
  /** Los nombres cortos de los ausentes. */
  absent: string[];
  /** Días de clase seguidos con la asistencia pasada, contando hoy; null si no es la lista de hoy. */
  streak: number | null;
  onClose: () => void;
}) {
  const main = useRef<HTMLAnchorElement>(null);
  // El confeti se arma una vez por festejo (posiciones al azar, solo en el navegador).
  const pieces = useMemo(
    () =>
      Array.from({ length: 48 }, (_, i) => ({
        left: Math.random() * 100,
        drift: (Math.random() - 0.5) * 30,
        spin: 360 + Math.random() * 540,
        delay: Math.random() * 0.6,
        time: 2.2 + Math.random() * 1.4,
        color: COLORS[i % COLORS.length],
        round: i % 3 === 0,
      })),
    [],
  );

  useEffect(() => {
    main.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pills = [
    { n: totals.presente, one: "presente", many: "presentes", dot: "bg-emerald-500" },
    { n: totals.ausente, one: "ausente", many: "ausentes", dot: "bg-red-500" },
    { n: totals.tarde, one: "tarde", many: "tarde", dot: "bg-amber-500" },
    { n: totals.justificada, one: "justificada", many: "justificadas", dot: "bg-sky-500" },
  ].filter((p) => p.n > 0);
  const bars = streak ? Math.min(streak, 10) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="asistencia-lista"
      className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-[#0f172a]/50 p-4 backdrop-blur-sm"
    >
      <button
        type="button"
        aria-label="Cerrar"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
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

      <div className="festejo relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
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
        <h2 id="asistencia-lista" className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
          ¡Asistencia lista!
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          {sectionLabel}
          {seconds !== null &&
            seconds > 0 &&
            ` · en ${seconds < 60 ? `${seconds} ${seconds === 1 ? "segundo" : "segundos"}` : `${Math.round(seconds / 60)} min`}`}
        </p>

        {pills.length > 0 && (
          <ul className="mt-4 flex flex-wrap justify-center gap-2">
            {pills.map((p) => (
              <li
                key={p.one}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700"
              >
                <span aria-hidden="true" className={`size-2 rounded-full ${p.dot}`} />
                {p.n} {p.n === 1 ? p.one : p.many}
              </li>
            ))}
          </ul>
        )}
        {absent.length > 0 && (
          <p className="mt-3 text-xs text-slate-500">
            Faltaron: {absent.slice(0, 4).join(", ")}
            {absent.length > 4 && ` y ${absent.length - 4} más`}
          </p>
        )}

        {streak !== null && (
          <div className="mt-5 flex items-center gap-3 rounded-2xl bg-amber-50 p-3 text-left">
            <span aria-hidden="true" className="text-3xl">
              🔥
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">
                {streak === 1 ? "Empiezas una racha" : `${streak} días de clase seguidos`}
              </p>
              <p className="text-xs text-slate-600">
                {streak === 1
                  ? "Pásala también la próxima clase para seguirla."
                  : "con la asistencia al día en esta sección"}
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

        <div className="mt-6 grid gap-2">
          <Link ref={main} href="/panel" className="btn-primary w-full justify-center py-3">
            Volver al inicio
          </Link>
          <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>
            Seguir aquí
          </button>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">Se guarda sola, también sin internet.</p>
      </div>
    </div>
  );
}
