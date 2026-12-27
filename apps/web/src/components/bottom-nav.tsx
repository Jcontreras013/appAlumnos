"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, iconForHref } from "@/components/icons";
import { activeHrefFor, type NavItem, useUnreadMessages } from "@/components/nav";
import type { Messages } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";

/** Nombres cortos para la barra de abajo (no caben los del menú). */
const shortNames = (t: Messages["shell"]["short"]): Record<string, string> => ({
  "/panel/alumnos": "Alumnos",
  "/panel/cuaderno": "Cuaderno",
  "/panel/aula": t.classes,
  "/panel/planificacion": "Planificar",
  "/panel/seguimiento": "Seguimiento",
  "/panel/pagos/familia": t.payments,
  "/panel/pagos/mis-pagos": t.payments,
  "/panel/mis-notas": t.grades,
  "/panel/familia": t.myChildren,
});

/** Abre el menú lateral (MobileMenu lo escucha): «Más» en la barra de abajo. */
export const OPEN_MENU_EVENT = "conecta:abrir-menu";

/**
 * Barra de abajo en el celular, como en una app: las 4 opciones que cada quien más usa y «Más», que
 * abre el menú completo. Flota sobre la pantalla: azul marino con el apartado donde estás en el color del
 * colegio (con su nombre); en modo oscuro, de vidrio. En la computadora no se muestra (el menú lateral
 * queda a la vista).
 */
export function BottomNav({ items, unreadMessages }: { items: NavItem[]; unreadMessages: number }) {
  const pathname = usePathname();
  const t = useT().shell;
  const SHORT = shortNames(t.short);
  const unread = useUnreadMessages(
    unreadMessages,
    items.some((i) => i.unreadBadge),
  );
  const activeHref = activeHrefFor(items, pathname);
  const badge = (n: number, label: string) => (
    <span className="absolute -top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#f87171] px-1 text-[10px] font-bold text-[#fff] ring-2 ring-[#0b1426] dark:ring-[#1a2340]">
      {n > 9 ? "9+" : n}
      <span className="sr-only">{label}</span>
    </span>
  );
  return (
    <nav
      aria-label={t.nav.quick}
      className="fixed inset-x-3.5 bottom-[calc(0.875rem+env(safe-area-inset-bottom))] z-30 md:hidden print:hidden"
    >
      <ul className="mx-auto flex h-[62px] max-w-md items-center justify-around rounded-[22px] bg-[#0b1426] px-2 shadow-[0_12px_30px_-10px_rgba(7,24,51,0.6)] dark:border dark:border-[#fff]/16 dark:bg-[linear-gradient(rgb(255_255_255/0.08),rgb(255_255_255/0.08)),linear-gradient(rgb(10_16_34/0.55),rgb(10_16_34/0.55))] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] dark:backdrop-blur-xl">
        {items.slice(0, 4).map((item) => {
          const active = item.href === activeHref;
          const name = SHORT[item.href as string] ?? item.label;
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={active ? undefined : name}
                className={`relative flex h-[42px] items-center gap-[7px] rounded-[14px] px-3 text-[13px] font-bold transition ${
                  active
                    ? "bg-brand-600 text-white dark:bg-[#fff]/16"
                    : "text-[#8a97ab] hover:text-[#e6ebf2] dark:text-[#e6ebf2]/55"
                }`}
              >
                <Icon name={iconForHref(item.href as string)} className="size-[22px] shrink-0" />
                <span className={active ? "max-w-[7.5rem] truncate" : "sr-only"}>{name}</span>
                {Boolean(item.badge) && badge(item.badge ?? 0, t.nav.pendingShort)}
                {item.unreadBadge && unread > 0 && badge(unread, t.nav.unread)}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
            title={t.nav.more}
            className="flex h-[42px] items-center rounded-[14px] px-3 text-[#8a97ab] transition hover:text-[#e6ebf2] dark:text-[#e6ebf2]/55"
          >
            <Icon name="more" className="size-[22px]" />
            <span className="sr-only">{t.nav.more}</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
