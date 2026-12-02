import { BRAND_COLORS, BRAND_SHADES, isBrandColor } from "@escolar/shared";

/**
 * Pinta la página con el color de un colegio sin recargar: pone las variables `--color-brand-*` en
 * `<html>` (ganan a las del tema). Devuelve cómo deshacerlo. Solo en el navegador.
 */
export function paintBrandColor(color: string | null | undefined): () => void {
  const root = document.documentElement;
  if (!isBrandColor(color)) return () => {};
  const { shades } = BRAND_COLORS[color];
  for (const shade of BRAND_SHADES) root.style.setProperty(`--color-brand-${shade}`, shades[shade]);
  return () => {
    for (const shade of BRAND_SHADES) root.style.removeProperty(`--color-brand-${shade}`);
  };
}
