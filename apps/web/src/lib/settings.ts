import { PUSH_ROLES, type Role } from "@escolar/shared";
import type { Route } from "next";
import type { IconName } from "@/components/icons";
import type { NavItem } from "@/components/nav";
import { type Messages, TRANSLATED_ROLES } from "@/lib/i18n";

/** Una tarjeta de «Configuración»: a dónde lleva, qué se cambia ahí y su ícono. */
export interface SettingsLink {
  href: Route;
  title: string;
  about: string;
  icon: IconName;
}

/**
 * Las pantallas de ajustes que viven dentro de «Configuración»: al abrir cualquiera, el menú marca
 * «Configuración» (y no otra opción).
 */
export const SETTINGS_PATHS = [
  "/panel/configuracion",
  "/panel/cuenta",
  "/panel/colegio",
  "/panel/pagos/configuracion",
  "/panel/pagos/facturacion",
  "/panel/exportar",
  "/panel/bitacora",
  "/panel/cierre",
];

/**
 * Los ajustes de la propia cuenta (todos los cargos). Llevan a la parte de «Mi cuenta» donde se
 * cambian. `oidc`: la instalación ofrece entrar con Google o Microsoft.
 */
export function accountSettings(t: Messages, role: Role, oidc: boolean): SettingsLink[] {
  const c = t.settings.cards;
  const links: SettingsLink[] = [
    { href: "/panel/cuenta#seguridad", title: c.security.title, about: c.security.about, icon: "shield" },
  ];
  if (oidc) links.push({ href: "/panel/cuenta#entrar-con", ...c.oidc, icon: "user" });
  if (TRANSLATED_ROLES.includes(role))
    links.push({ href: "/panel/cuenta#idioma", ...c.language, icon: "language" });
  links.push({ href: "/panel/cuenta#apariencia", ...c.appearance, icon: "moon" });
  if ((PUSH_ROLES as readonly Role[]).includes(role))
    links.push({ href: "/panel/cuenta#avisos", ...c.notifications, icon: "bell" });
  return links;
}

/** Los ajustes del centro que cada cargo puede cambiar (las mismas reglas que cada pantalla). */
export function schoolSettings(role: Role): SettingsLink[] {
  const admin = role === "admin";
  const office = admin || role === "coordinador" || role === "secretaria";
  const links: SettingsLink[] = [];
  if (admin)
    links.push({
      href: "/panel/colegio",
      title: "Datos del centro",
      about: "Nombre, logo y color del centro en el panel y en los PDF.",
      icon: "building",
    });
  // Los grados, las materias y los maestros están en el menú («Clases y horario»); aquí queda lo
  // que se arregla una vez al año. La secretaria lo ve, pero no lo cambia.
  if (admin || role === "coordinador")
    links.push({
      href: "/panel/estructura?paso=anio",
      title: "Año lectivo y jornadas",
      about: "El año vigente, los parciales con sus fechas, la nota mínima y las jornadas.",
      icon: "layers",
    });
  if (admin) {
    links.push({
      href: "/panel/pagos/configuracion",
      title: "Configurar pagos",
      about: "Cuentas del banco, pago con tarjeta (Tilopay) y recordatorios de pago.",
      icon: "wallet",
    });
    links.push({
      href: "/panel/pagos/facturacion",
      title: "Facturación con CAI",
      about: "Datos del centro ante la SAR, el CAI y los rangos de facturas.",
      icon: "file",
    });
  }
  if (office)
    links.push({
      href: "/panel/exportar",
      title: "Exportar datos",
      about: "Matrícula, notas y asistencia del año en Excel.",
      icon: "download",
    });
  if (admin) {
    links.push({
      href: "/panel/bitacora",
      title: "Bitácora",
      about: "Quién hizo qué y cuándo en el centro.",
      icon: "list",
    });
    links.push({
      href: "/panel/cierre",
      title: "Cierre del año",
      about: "Quién pasa de grado y quién repite, y el paso al año siguiente.",
      icon: "flag",
    });
  }
  return links;
}

/** Para el buscador (Ctrl+K): cada ajuste como una pantalla más, dentro de «Configuración». */
export function settingsSearchItems(t: Messages, role: Role): NavItem[] {
  const group = t.shell.items.settings;
  return [...accountSettings(t, role, false), ...schoolSettings(role)].map((link) => ({
    href: link.href,
    label: link.title,
    group,
  }));
}
