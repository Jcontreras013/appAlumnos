import type { IconName } from "@/components/icons";

/**
 * Color e ícono de cada materia, para encontrarla de un vistazo en el horario, el aula, las tareas
 * y las notas. Sale del nombre (sin guardar nada): «Matemáticas» siempre es azul con calculadora, en
 * todos los centros. Las que no se reconocen reciben un color fijo según su nombre.
 *
 * Las clases van escritas completas para que Tailwind las incluya.
 */
export interface SubjectStyle {
  icon: IconName;
  /** Fondo suave + texto oscuro: etiquetas, celdas del horario. */
  soft: string;
  /** Fondo fuerte + texto blanco: el cuadrito del ícono. */
  solid: string;
  /** Borde izquierdo de color: tarjetas y filas. */
  bar: string;
  /** Color para gráficas (hex). */
  hex: string;
}

const COLORES = {
  azul: {
    soft: "bg-blue-50 text-blue-900",
    solid: "bg-blue-600 text-white",
    bar: "border-l-blue-500",
    hex: "#2563eb",
  },
  naranja: {
    soft: "bg-orange-50 text-orange-900",
    solid: "bg-orange-500 text-white",
    bar: "border-l-orange-500",
    hex: "#f97316",
  },
  verde: {
    soft: "bg-emerald-50 text-emerald-900",
    solid: "bg-emerald-600 text-white",
    bar: "border-l-emerald-500",
    hex: "#059669",
  },
  ambar: {
    soft: "bg-amber-50 text-amber-900",
    solid: "bg-amber-500 text-white",
    bar: "border-l-amber-500",
    hex: "#f59e0b",
  },
  violeta: {
    soft: "bg-violet-50 text-violet-900",
    solid: "bg-violet-600 text-white",
    bar: "border-l-violet-500",
    hex: "#7c3aed",
  },
  rojo: {
    soft: "bg-rose-50 text-rose-900",
    solid: "bg-rose-500 text-white",
    bar: "border-l-rose-500",
    hex: "#f43f5e",
  },
  cian: {
    soft: "bg-cyan-50 text-cyan-900",
    solid: "bg-cyan-600 text-white",
    bar: "border-l-cyan-500",
    hex: "#0891b2",
  },
  rosa: {
    soft: "bg-pink-50 text-pink-900",
    solid: "bg-pink-500 text-white",
    bar: "border-l-pink-500",
    hex: "#ec4899",
  },
  lima: {
    soft: "bg-lime-50 text-lime-900",
    solid: "bg-lime-600 text-white",
    bar: "border-l-lime-500",
    hex: "#65a30d",
  },
  indigo: {
    soft: "bg-indigo-50 text-indigo-900",
    solid: "bg-indigo-600 text-white",
    bar: "border-l-indigo-500",
    hex: "#4f46e5",
  },
  teal: {
    soft: "bg-teal-50 text-teal-900",
    solid: "bg-teal-600 text-white",
    bar: "border-l-teal-500",
    hex: "#0d9488",
  },
  pizarra: {
    soft: "bg-slate-100 text-slate-900",
    solid: "bg-slate-600 text-white",
    bar: "border-l-slate-500",
    hex: "#475569",
  },
} as const;
type Color = keyof typeof COLORES;

/** Palabras del nombre → color e ícono (la primera que coincide gana). */
const REGLAS: Array<[RegExp, Color, IconName]> = [
  [/matem|algebra|geometr|aritm|calculo|estadist|trigonom/, "azul", "calc"],
  [/ingl|english|frances|idioma|lengua extranjera/, "violeta", "language"],
  [/espanol|lengua|lectura|escritura|literatura|redaccion|gramatica|comunicacion/, "naranja", "book"],
  // Sociales antes que Ciencias: «Ciencias Sociales» no es de laboratorio.
  [/social|historia|geograf|civica|moral|ciudadan|econom/, "ambar", "globe"],
  [/fisica|quimica|biolog|ciencia|naturales|laboratorio/, "verde", "flask"],
  [/arte|artistic|dibujo|plastica|manualidad/, "rosa", "palette"],
  [/music|canto|coro/, "indigo", "music"],
  [/computa|informat|tecnolog|programa|robot|digital/, "cian", "monitor"],
  [/religi|valores|etica|biblia|catequesis/, "teal", "heart"],
  [/taller|tecnica|emprend|contab|administra/, "pizarra", "tools"],
  [/ambiente|agricul|huerto|ecolog/, "lima", "leaf"],
];

const RESERVA: Color[] = ["teal", "indigo", "cian", "lima", "rosa", "violeta", "ambar", "azul"];

const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

const cache = new Map<string, SubjectStyle>();

export function subjectStyle(name: string | null | undefined): SubjectStyle {
  const key = normalizar(name ?? "");
  const hit = cache.get(key);
  if (hit) return hit;
  // «Educación Física» no debe caer en «Física» (ciencias): se revisa primero.
  const regla: [RegExp, Color, IconName] | undefined =
    /educacion fisica|fisica y deporte|deporte|recreacion/.test(key)
      ? [/./, "rojo", "run"]
      : REGLAS.find(([re]) => re.test(key));
  let estilo: SubjectStyle;
  if (regla) {
    estilo = { ...COLORES[regla[1]], icon: regla[2] };
  } else {
    let h = 0;
    for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    estilo = { ...COLORES[RESERVA[h % RESERVA.length] as Color], icon: "book" };
  }
  cache.set(key, estilo);
  return estilo;
}
