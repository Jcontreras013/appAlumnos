import type { ReactNode } from "react";
import { colorVars, type MosaicColor } from "@/components/vivo";

/**
 * Indicador grande para tableros, como los mosaicos de Inicio: en claro, un degradado de color con letras
 * blancas; en oscuro (Aurora), vidrio con una raya de color abajo. El color dice cómo va: rojo cuando hay
 * un problema (`tone="alert"`), verde cuando va bien (`ok`) y azul para lo demás, o el que se pida.
 */
export function Kpi({
  label,
  value,
  hint,
  tone = "neutral",
  color,
  cta,
}: {
  label: string;
  value: number | string;
  hint?: ReactNode;
  tone?: "neutral" | "alert" | "ok";
  /** Para darle otro color con significado (naranja cuidado, violeta pagos y fechas…). */
  color?: MosaicColor;
  /** Texto de acción cuando el indicador se puede tocar (por ejemplo, «Ver quiénes →»). */
  cta?: string;
}) {
  const c = color ?? ({ neutral: "cie", alert: "ros", ok: "men" } as const)[tone];
  return (
    <div style={colorVars(c)} className="mosaico h-full px-4 pb-4 pt-3.5">
      <div className="relative z-[1]">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.06em] opacity-90 dark:text-[#e6ebf2]/75 dark:opacity-100">
          {label}
        </p>
        <p className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.02em] tabular-nums dark:text-[#fff]">
          {value}
        </p>
        {hint && <p className="mt-0.5 text-xs opacity-90 dark:text-[#e6ebf2]/65 dark:opacity-100">{hint}</p>}
        {cta && <p className="mt-2 text-xs font-bold underline-offset-2 group-hover:underline">{cta}</p>}
      </div>
    </div>
  );
}
