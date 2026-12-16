/** Cookie que recuerda si la barra lateral va escondida (la lee el layout para no parpadear). */
export const SIDEBAR_COOKIE = "conecta-barra";

/**
 * Cookie que recuerda qué grupos del menú dejó abiertos cada persona (los nombres, separados por «|»).
 * El layout la lee para dibujar el menú igual desde el primer momento.
 */
export const MENU_COOKIE = "conecta-menu";

export function parseOpenGroups(value: string | undefined): string[] | null {
  if (value === undefined) return null;
  try {
    return decodeURIComponent(value).split("|").filter(Boolean);
  } catch {
    return null;
  }
}
