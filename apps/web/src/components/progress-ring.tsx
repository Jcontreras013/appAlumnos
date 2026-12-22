import type { ReactNode } from "react";

export type RingTone = "ok" | "warn" | "bad" | "none";

// El color del anillo según cómo va: verde al día, ámbar pendiente, rojo urgente, el del colegio si no hay estado.
const STROKES: Record<RingTone, string> = {
  ok: "text-emerald-500",
  warn: "text-amber-500",
  bad: "text-red-500",
  none: "text-brand-500",
};

// La pista (lo que falta) lleva un tinte del mismo color: un anillo en cero también dice cómo va.
const TRACKS: Record<RingTone, string> = {
  ok: "text-emerald-100",
  warn: "text-amber-100",
  bad: "text-red-100",
  none: "text-slate-100",
};

/**
 * Un anillo de avance (0 a 1) con algo corto en el centro («2/3», «40 %», un número). Se llena con una
 * animación al aparecer (sin animación si el sistema pide menos movimiento).
 */
export function ProgressRing({
  value,
  tone = "none",
  size = 76,
  stroke = 8,
  label,
  children,
}: {
  value: number;
  tone?: RingTone;
  size?: number;
  stroke?: number;
  /** Lo que lee un lector de pantalla («Asistencia: 2 de 3»). */
  label?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const total = 2 * Math.PI * r;
  const filled = Math.min(1, Math.max(0, value));
  return (
    <span
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      // Con «label» el anillo se lee como una imagen con ese texto; sin él es decoración (el texto de al lado lo dice).
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className={`stroke-current ${TRACKS[tone]}`}
        />
        {filled > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={total}
            strokeDashoffset={total * (1 - filled)}
            style={{ "--anillo-total": `${total}` } as React.CSSProperties}
            className={`anillo stroke-current ${STROKES[tone]}`}
          />
        )}
      </svg>
      <span className="relative text-center text-base font-bold tabular-nums leading-none text-slate-900">
        {children}
      </span>
    </span>
  );
}
