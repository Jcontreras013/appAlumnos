/** Cookie con el tema del panel (la lee el layout para pintar sin parpadeo). */
export const THEME_COOKIE = "conecta-tema";

export const THEMES = ["sistema", "claro", "oscuro"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
  sistema: "Como el teléfono o la computadora",
  claro: "Claro",
  oscuro: "Oscuro",
};

export const parseTheme = (value: string | undefined): Theme =>
  THEMES.includes(value as Theme) ? (value as Theme) : "sistema";
