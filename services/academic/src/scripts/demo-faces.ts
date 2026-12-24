import { createHash } from "node:crypto";

/**
 * Caras ilustradas para los alumnos del centro de demostración (no son fotos de personas reales): un
 * dibujo sencillo y alegre que sale siempre igual para la misma clave. Así la asistencia con fotos, la
 * familia y el aula se ven como se verán con las fotos del colegio.
 */
const BACKGROUNDS = ["#c7d2fe", "#bae6fd", "#bbf7d0", "#fde68a", "#fbcfe8", "#ddd6fe", "#fed7aa", "#a5f3fc"];
const SKINS = ["#f6d3b3", "#eebf98", "#d9a47a", "#c68b5e", "#a8704a", "#8a5a3b"];
const HAIRS = ["#2b1d14", "#3b2416", "#4a3020", "#1f1a17", "#6b4423", "#7a4b2a"];
const SHIRTS = ["#2563eb", "#0d9488", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#4f46e5"];

export function demoFace(key: string, girl: boolean): string {
  const h = createHash("sha256").update(`cara:${key}`).digest();
  const pick = <T>(list: T[], i: number): T => list[(h[i] ?? 0) % list.length] as T;
  const bg = pick(BACKGROUNDS, 0);
  const skin = pick(SKINS, 1);
  const hair = pick(HAIRS, 2);
  const shirt = pick(SHIRTS, 3);
  const style = (h[4] ?? 0) % 3;
  const smile = (h[5] ?? 0) % 2 === 0;
  const glasses = (h[6] ?? 0) % 7 === 0;

  // El pelo de atrás (largo o con colitas) va antes de la cara; el de arriba (fleco, copete) después.
  const back = girl
    ? style === 0
      ? `<path d="M58 118 Q52 60 100 46 Q148 60 142 118 L148 176 L52 176 Z" fill="${hair}"/>`
      : style === 1
        ? `<circle cx="46" cy="104" r="20" fill="${hair}"/><circle cx="154" cy="104" r="20" fill="${hair}"/>`
        : `<path d="M60 112 Q56 58 100 48 Q144 58 140 112 L144 150 Q100 162 56 150 Z" fill="${hair}"/>`
    : "";
  const top = girl
    ? `<path d="M60 102 Q62 52 100 50 Q140 52 140 102 Q128 76 100 74 Q74 76 60 102 Z" fill="${hair}"/>`
    : style === 0
      ? `<path d="M62 98 Q60 52 100 50 Q140 52 138 98 Q132 72 100 70 Q70 72 62 98 Z" fill="${hair}"/>`
      : style === 1
        ? `<path d="M62 96 Q64 48 104 50 Q142 56 138 96 Q130 66 112 66 L96 76 Q76 70 62 96 Z" fill="${hair}"/>`
        : `<path d="M64 92 Q66 54 100 54 Q134 54 136 92 Q122 78 100 78 Q78 78 64 92 Z" fill="${hair}"/>`;
  const mouth = smile
    ? `<path d="M86 122 Q100 136 114 122" stroke="#7a3b2e" stroke-width="5" fill="none" stroke-linecap="round"/>`
    : `<path d="M88 124 Q100 131 112 124" stroke="#7a3b2e" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  const lenses = glasses
    ? `<g stroke="#1f2937" stroke-width="3.5" fill="none"><circle cx="82" cy="102" r="11"/><circle cx="118" cy="102" r="11"/><path d="M93 102 H107"/></g>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 200 200">
<rect width="200" height="200" fill="${bg}"/>
${back}
<path d="M40 200 Q42 158 100 152 Q158 158 160 200 Z" fill="${shirt}"/>
<rect x="88" y="132" width="24" height="26" rx="10" fill="${skin}"/>
<ellipse cx="100" cy="104" rx="40" ry="44" fill="${skin}"/>
<ellipse cx="60" cy="108" rx="7" ry="10" fill="${skin}"/>
<ellipse cx="140" cy="108" rx="7" ry="10" fill="${skin}"/>
${top}
<circle cx="82" cy="102" r="5" fill="#1f2937"/>
<circle cx="118" cy="102" r="5" fill="#1f2937"/>
<circle cx="84" cy="100" r="1.6" fill="#fff"/>
<circle cx="120" cy="100" r="1.6" fill="#fff"/>
<path d="M74 90 Q82 86 90 90 M110 90 Q118 86 126 90" stroke="${hair}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
<ellipse cx="72" cy="116" rx="7" ry="4" fill="#f87171" opacity="0.35"/>
<ellipse cx="128" cy="116" rx="7" ry="4" fill="#f87171" opacity="0.35"/>
${lenses}
${mouth}
</svg>`;
}
