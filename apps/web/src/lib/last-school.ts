/**
 * El último colegio que se usó en este dispositivo, para saludar con su nombre y su escudo en la
 * pantalla de inicio de sesión. Solo nombre y logo (nada de datos de alumnos), en el navegador.
 */
export const LAST_SCHOOL_KEY = "conecta-ultimo-colegio";

export interface LastSchool {
  id: string;
  name: string;
  /** data:… del logo (pequeño) o null si el colegio no subió uno. */
  logo: string | null;
  logoVersion: number | null;
  /** Color del colegio (clave de BRAND_COLORS), para pintar la pantalla de entrada. */
  brandColor?: string | null;
}

export function readLastSchool(): LastSchool | null {
  try {
    const raw = window.localStorage.getItem(LAST_SCHOOL_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as LastSchool;
    return typeof v?.name === "string" && typeof v?.id === "string" ? v : null;
  } catch {
    return null;
  }
}

export function saveLastSchool(s: LastSchool) {
  try {
    window.localStorage.setItem(LAST_SCHOOL_KEY, JSON.stringify(s));
  } catch {
    // Navegación privada o almacenamiento lleno: no pasa nada, solo no se recuerda.
  }
}

export function forgetLastSchool() {
  try {
    window.localStorage.removeItem(LAST_SCHOOL_KEY);
  } catch {}
}
