import type { StudentAchievementDto, StudentAchievementKey } from "@escolar/shared";
import type { Messages } from "@/lib/i18n";

type StudentTexts = Messages["family"]["student"];

/** El título y la línea de abajo de un logro, en el idioma de quien lo ve. */
export function achievementText(
  t: StudentTexts,
  a: StudentAchievementDto,
): { title: string; detail: string } {
  switch (a.key) {
    case "puntual":
      return t.achievement.puntual(a.count ?? 0);
    case "asistencia":
      return t.achievement.asistencia();
    case "subiste":
      return t.achievement.subiste(a.subject ?? "", a.count ?? 0, a.period ?? "");
    case "aprobado":
      return t.achievement.aprobado(a.period ?? "");
  }
}

/** El dibujo y el color de cada logro (colores que también se adaptan al modo oscuro). */
export const BADGE_STYLE: Record<StudentAchievementKey, { emoji: string; className: string }> = {
  puntual: { emoji: "🔥", className: "bg-amber-50 text-amber-800 ring-amber-200" },
  asistencia: { emoji: "⭐", className: "bg-yellow-50 text-yellow-800 ring-yellow-200" },
  subiste: { emoji: "📈", className: "bg-violet-50 text-violet-800 ring-violet-200" },
  aprobado: { emoji: "✅", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
};
