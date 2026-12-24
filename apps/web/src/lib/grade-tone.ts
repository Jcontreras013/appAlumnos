import type { RingTone } from "@/components/progress-ring";

/**
 * El color de una nota: verde si va holgada (10 puntos o más sobre la mínima), ámbar si apenas pasa y
 * rojo si va bajo la mínima. Sin nota todavía, el color del centro.
 */
export function gradeTone(grade: number | null | undefined, passing: number): RingTone {
  if (grade == null) return "none";
  return grade >= passing + 10 ? "ok" : grade >= passing ? "warn" : "bad";
}

/** El hex de cada tono, para barras y gráficas dibujadas a mano. */
export const TONE_HEX: Record<RingTone, string> = {
  ok: "#10b981",
  warn: "#f59e0b",
  bad: "#ef4444",
  none: "#94a3b8",
};
