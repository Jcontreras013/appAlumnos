import { z } from "zod";

/*
 * Color de cada colegio: la dirección elige uno de esta lista y CONECTA se pinta con él (botones,
 * menú, enlaces). Son paletas cerradas, no un color libre, para que el texto blanco sobre los botones
 * y el texto oscuro sobre los fondos claros siempre se lean bien.
 */

/** Tonos que usa el panel (los mismos nombres de `--color-brand-*`). */
export const BRAND_SHADES = ["50", "100", "400", "500", "600", "700", "800", "900", "950"] as const;
export type BrandShade = (typeof BRAND_SHADES)[number];

export interface BrandPalette {
  label: string;
  shades: Record<BrandShade, string>;
}

const palette = (label: string, values: string[]): BrandPalette => ({
  label,
  shades: Object.fromEntries(BRAND_SHADES.map((shade, i) => [shade, values[i] as string])) as Record<
    BrandShade,
    string
  >,
});

export const BRAND_COLORS = {
  esmeralda: palette("Esmeralda (CONECTA)", [
    "#ecfdf7",
    "#d1faec",
    "#34c79c",
    "#10a37f",
    "#0b8a6b",
    "#086f57",
    "#065645",
    "#053d31",
    "#032a22",
  ]),
  verde: palette("Verde", [
    "#f0fdf4",
    "#dcfce7",
    "#4ade80",
    "#22c55e",
    "#16a34a",
    "#15803d",
    "#166534",
    "#14532d",
    "#052e16",
  ]),
  turquesa: palette("Turquesa", [
    "#f0fdfa",
    "#ccfbf1",
    "#2dd4bf",
    "#14b8a6",
    "#0d9488",
    "#0f766e",
    "#115e59",
    "#134e4a",
    "#042f2e",
  ]),
  celeste: palette("Celeste", [
    "#f0f9ff",
    "#e0f2fe",
    "#38bdf8",
    "#0ea5e9",
    "#0284c7",
    "#0369a1",
    "#075985",
    "#0c4a6e",
    "#082f49",
  ]),
  azul: palette("Azul", [
    "#eff6ff",
    "#dbeafe",
    "#60a5fa",
    "#3b82f6",
    "#2563eb",
    "#1d4ed8",
    "#1e40af",
    "#1e3a8a",
    "#172554",
  ]),
  marino: palette("Azul marino", [
    "#f0f4fa",
    "#dde6f3",
    "#6d8bbd",
    "#44669e",
    "#2f4f86",
    "#263f6c",
    "#1f3356",
    "#182841",
    "#0f192b",
  ]),
  anil: palette("Añil", [
    "#eef2ff",
    "#e0e7ff",
    "#818cf8",
    "#6366f1",
    "#4f46e5",
    "#4338ca",
    "#3730a3",
    "#312e81",
    "#1e1b4b",
  ]),
  violeta: palette("Violeta", [
    "#f5f3ff",
    "#ede9fe",
    "#a78bfa",
    "#8b5cf6",
    "#7c3aed",
    "#6d28d9",
    "#5b21b6",
    "#4c1d95",
    "#2e1065",
  ]),
  morado: palette("Morado", [
    "#faf5ff",
    "#f3e8ff",
    "#c084fc",
    "#a855f7",
    "#9333ea",
    "#7e22ce",
    "#6b21a8",
    "#581c87",
    "#3b0764",
  ]),
  vino: palette("Vino", [
    "#fff1f2",
    "#ffe4e6",
    "#fb7185",
    "#f43f5e",
    "#e11d48",
    "#be123c",
    "#9f1239",
    "#881337",
    "#4c0519",
  ]),
  rojo: palette("Rojo", [
    "#fef2f2",
    "#fee2e2",
    "#f87171",
    "#ef4444",
    "#dc2626",
    "#b91c1c",
    "#991b1b",
    "#7f1d1d",
    "#450a0a",
  ]),
  naranja: palette("Naranja", [
    "#fff7ed",
    "#ffedd5",
    "#fb923c",
    "#f97316",
    "#ea580c",
    "#c2410c",
    "#9a3412",
    "#7c2d12",
    "#431407",
  ]),
  gris: palette("Gris carbón", [
    "#f8fafc",
    "#f1f5f9",
    "#94a3b8",
    "#64748b",
    "#475569",
    "#334155",
    "#1e293b",
    "#0f172a",
    "#020617",
  ]),
} satisfies Record<string, BrandPalette>;

export type BrandColor = keyof typeof BRAND_COLORS;
export const BRAND_COLOR_KEYS = Object.keys(BRAND_COLORS) as [BrandColor, ...BrandColor[]];
export const DEFAULT_BRAND_COLOR: BrandColor = "esmeralda";

export const brandColorInputSchema = z.object({
  color: z.enum(BRAND_COLOR_KEYS, { error: "Elige uno de los colores de la lista" }),
});
export type BrandColorInput = z.infer<typeof brandColorInputSchema>;

export const isBrandColor = (value: unknown): value is BrandColor =>
  typeof value === "string" && Object.hasOwn(BRAND_COLORS, value);

/** Las variables CSS del color del colegio (`--color-brand-600: #…; …`), para ponerlas en `:root`. */
export function brandCssVariables(color: string | null | undefined): string {
  const { shades } = BRAND_COLORS[isBrandColor(color) ? color : DEFAULT_BRAND_COLOR];
  return BRAND_SHADES.map((shade) => `--color-brand-${shade}:${shades[shade]};`).join("");
}
