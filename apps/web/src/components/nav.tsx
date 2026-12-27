"use client";

import type { UnreadMessagesDto } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";
import { Icon, type IconName, iconForHref } from "@/components/icons";
import { fetchPanelJson, usePoll } from "@/components/messages/use-poll";
import { useT } from "@/lib/i18n/client";
import { MENU_COOKIE } from "@/lib/sidebar";

export interface NavItem {
  href: Route;
  label: string;
  /** Muestra el contador de conversaciones sin leer (se actualiza solo). */
  unreadBadge?: boolean;
  /** El grupo del menú que se abre y se cierra (Mis clases, Alumnos, Personal, El centro). */
  group?: string;
  /** Un número fijo al lado (por ejemplo, solicitudes por confirmar). */
  badge?: number;
  /** Otras pantallas que también marcan esta opción (las de ajustes marcan «Configuración»). */
  also?: string[];
}

/**
 * La opción del menú que corresponde a la pantalla abierta: la más específica que coincide. En
 * /panel/region/indicadores se marca «Indicadores», no también «Tablero de centros»; en
 * /panel/pagos/configuracion, «Configuración» y no «Pagos».
 */
export function activeHrefFor(items: NavItem[], pathname: string): string | undefined {
  const within = (prefix: string) =>
    prefix === "/panel" ? pathname === "/panel" : pathname === prefix || pathname.startsWith(`${prefix}/`);
  let best: { href: string; length: number } | undefined;
  for (const item of items) {
    for (const prefix of [item.href as string, ...(item.also ?? [])]) {
      if (within(prefix) && (!best || prefix.length > best.length))
        best = { href: item.href as string, length: prefix.length };
    }
  }
  return best?.href;
}

/** Contador de mensajes sin leer: se consulta cada medio minuto mientras el panel está a la vista. */
export function useUnreadMessages(initial: number, enabled: boolean) {
  const [count, setCount] = useState(initial);
  usePoll(async () => {
    if (!enabled) return;
    const data = await fetchPanelJson<UnreadMessagesDto>("/panel/mensajes/no-leidos");
    if (data) setCount(data.conversations);
  }, 30_000);
  return count;
}

export interface UpcomingItem {
  label: string;
  phase: number;
}

/** El ícono de cada grupo del menú. */
const GROUP_ICONS: Record<string, IconName> = {
  "Mis clases": "book",
  "Mis alumnos": "users",
  Alumnos: "users",
  "Asistencia y conducta": "clipboard",
  "Clases y horario": "clock",
  Personal: "staff",
  "Avisos y documentos": "megaphone",
};

type Section = { item: NavItem } | { group: string; items: NavItem[] };

/**
 * Las opciones sueltas (Inicio, Mensajes, Configuración, Ayuda) y los grupos, en el orden en que
 * aparecen. Todo lo de un mismo grupo queda junto aunque se haya agregado en otro momento.
 */
function sectionsOf(items: NavItem[]): Section[] {
  const sections: Section[] = [];
  const groups = new Map<string, NavItem[]>();
  for (const item of items) {
    if (!item.group) {
      sections.push({ item });
      continue;
    }
    let list = groups.get(item.group);
    if (!list) {
      list = [];
      groups.set(item.group, list);
      sections.push({ group: item.group, items: list });
    }
    list.push(item);
  }
  return sections;
}

/**
 * El menú del panel (barra lateral y menú del celular). Los grupos se abren y se cierran, y pueden
 * quedar varios abiertos: cada persona deja abiertos los que más usa y se le recuerdan (cookie). La
 * primera vez salen abiertos el primer grupo, el de la pantalla y los que tienen algo pendiente. Al entrar a una
 * pantalla se abre su grupo; cerrado, el grupo muestra cuántas cosas esperan adentro.
 */
export function Nav({
  items,
  upcoming,
  unreadMessages = 0,
  openGroups = null,
}: {
  items: NavItem[];
  upcoming: UpcomingItem[];
  unreadMessages?: number;
  /** Los grupos que la persona dejó abiertos (null: nunca ha abierto ni cerrado ninguno). */
  openGroups?: string[] | null;
}) {
  const pathname = usePathname();
  const t = useT().shell.nav;
  const id = useId();
  const unread = useUnreadMessages(
    unreadMessages,
    items.some((i) => i.unreadBadge),
  );
  const activeHref = activeHrefFor(items, pathname);
  const sections = sectionsOf(items);
  const activeGroup =
    sections.find((s) => "group" in s && s.items.some((i) => i.href === activeHref)) ?? null;
  const activeName = activeGroup && "group" in activeGroup ? activeGroup.group : null;
  const [open, setOpen] = useState<string[]>(() => {
    const groups = sections.filter((s) => "group" in s);
    const first =
      openGroups ??
      groups.flatMap((s, i) => (i === 0 || s.items.some((item) => (item.badge ?? 0) > 0) ? [s.group] : []));
    return activeName && !first.includes(activeName) ? [...first, activeName] : first;
  });
  // Al pasar a una pantalla de otro grupo, ese grupo se abre (los demás quedan como estaban).
  const [shownFor, setShownFor] = useState(activeName);
  if (activeName !== shownFor) {
    setShownFor(activeName);
    if (activeName && !open.includes(activeName)) setOpen([...open, activeName]);
  }
  const toggle = (name: string) => {
    const next = open.includes(name) ? open.filter((g) => g !== name) : [...open, name];
    setOpen(next);
    // biome-ignore lint/suspicious/noDocumentCookie: se recuerda en el navegador, como la barra lateral
    document.cookie = `${MENU_COOKIE}=${encodeURIComponent(next.join("|"))}; path=/; max-age=31536000; samesite=lax`;
  };

  const link = (item: NavItem) => {
    const active = item.href === activeHref;
    return (
      <Link
        key={item.href}
        href={item.href}
        title={item.label}
        aria-current={active ? "page" : undefined}
        // La opción abierta, como en la barra de abajo: en el color del colegio (vidrio claro en oscuro).
        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium leading-snug transition ${
          active
            ? "bg-brand-600 font-semibold text-white shadow-[0_6px_16px_-8px_var(--color-brand-600)] dark:bg-[#fff]/14 dark:shadow-none"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#fff]/[0.07]"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon
            name={iconForHref(item.href as string)}
            className={`size-[18px] shrink-0 ${active ? "text-white" : "text-slate-400"}`}
          />
          <span className="min-w-0">{item.label}</span>
        </span>
        {Boolean(item.badge) && (
          <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">
            {item.badge}
            <span className="sr-only">{t.pending}</span>
          </span>
        )}
        {item.unreadBadge && unread > 0 && (
          <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white">
            {unread > 99 ? "99+" : unread}
            <span className="sr-only">{t.unread}</span>
          </span>
        )}
      </Link>
    );
  };

  return (
    <nav aria-label={t.main} className="flex flex-col gap-1">
      {sections.map((section, index) => {
        if ("item" in section) return link(section.item);
        const name = section.group;
        const isOpen = open.includes(name);
        const here = activeName === name;
        const waiting = section.items.reduce((sum, i) => sum + (i.badge ?? 0), 0);
        const panel = `${id}-grupo-${index}`;
        return (
          <div key={name} className="flex flex-col gap-1">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panel}
              onClick={() => toggle(name)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition hover:bg-slate-100 ${
                here && !isOpen ? "text-brand-700" : "text-slate-700 hover:text-slate-900"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon
                  name={GROUP_ICONS[name] ?? "list"}
                  className={`size-[18px] ${here ? "text-brand-600" : "text-slate-400"}`}
                />
                <span className="truncate">{name}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {!isOpen && waiting > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">
                    {waiting}
                    <span className="sr-only">{t.pendingShort}</span>
                  </span>
                )}
                <Icon
                  name="chevron"
                  className={`size-4 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`}
                />
              </span>
            </button>
            <div
              id={panel}
              hidden={!isOpen}
              className="ml-3.5 flex-col gap-1 border-l border-slate-200 pl-1 [&:not([hidden])]:flex"
            >
              {section.items.map(link)}
            </div>
          </div>
        );
      })}
      {upcoming.length > 0 && (
        <div className="mt-6">
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {t.upcoming}
          </p>
          {upcoming.map((item) => (
            <span
              key={item.label}
              className="flex items-center justify-between px-3 py-2 text-sm text-slate-400"
              title={t.phase(item.phase)}
            >
              {item.label}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">
                F{item.phase}
              </span>
            </span>
          ))}
        </div>
      )}
    </nav>
  );
}
