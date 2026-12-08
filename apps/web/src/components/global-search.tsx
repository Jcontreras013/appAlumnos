"use client";

import { type GlobalSearchDto, matchesSearch } from "@escolar/shared";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Icon, type IconName, iconForHref } from "@/components/icons";
import type { NavItem } from "@/components/nav";

type Found = GlobalSearchDto & { staff: { id: string; name: string; role: string }[] };

interface Result {
  key: string;
  group: string;
  icon: IconName;
  title: string;
  detail?: string;
  href: string;
}

/**
 * Búsqueda global: la lupa del encabezado o Ctrl+K (⌘K en Mac) desde cualquier pantalla. Encuentra
 * pantallas del menú y, para el personal, alumnos, familias, maestros y documentos. Con las flechas se
 * elige y con Enter se abre.
 */
export function GlobalSearch({
  items,
  people,
  staff,
  studentPage,
}: {
  items: NavItem[];
  /** Busca alumnos, familias y documentos en el servidor (personal del centro). */
  people: boolean;
  /** También el personal (solo la dirección). */
  staff: boolean;
  /** A dónde lleva un alumno: su ficha o, al maestro sin matrícula, su lista de asistencia. */
  studentPage: "ficha" | "asistencia";
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  // Ctrl+K o ⌘K abre desde cualquier pantalla; «/» también, si no se está escribiendo.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing =
        e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.select();
    } else if (!open && d.open) d.close();
  }, [open]);

  // Busca en el servidor un instante después de dejar de escribir; la respuesta vieja no pisa la nueva.
  useEffect(() => {
    const q = query.trim();
    if (!people || q.length < 2) {
      setFound(null);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q });
        if (staff) params.set("personal", "1");
        const res = await fetch(`/panel/buscar?${params}`, {
          signal: ctrl.signal,
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (res.ok) setFound((await res.json()) as Found);
      } catch {
        // Se canceló por otra búsqueda o no hay conexión: se queda lo que había.
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, people, staff]);

  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    const out: Result[] = [];
    const pages = (q ? items.filter((i) => matchesSearch(`${i.label} ${i.group ?? ""}`, q)) : items).slice(
      0,
      q ? 5 : 8,
    );
    for (const p of pages)
      out.push({
        key: `p:${p.href}`,
        group: "Ir a",
        icon: iconForHref(p.href),
        title: p.label,
        detail: p.group,
        href: p.href,
      });
    if (!found || q.length < 2) return out;
    for (const s of found.students)
      out.push({
        key: `a:${s.id}`,
        group: "Alumnos",
        icon: "user",
        title: s.name,
        detail: [s.sectionLabel ?? "Sin matrícula este año", s.nationalId].filter(Boolean).join(" · "),
        href:
          studentPage === "ficha" || !s.sectionId
            ? `/panel/alumnos/${s.id}`
            : `/panel/cuaderno/asistencia/${s.sectionId}`,
      });
    for (const g of found.guardians)
      out.push({
        key: `f:${g.id}`,
        group: "Familias",
        icon: "family",
        title: g.fullName,
        detail: [g.phone, g.students.map((s) => s.name).join(", ")].filter(Boolean).join(" · "),
        href: g.students[0] ? `/panel/alumnos/${g.students[0].id}` : "/panel/alumnos",
      });
    for (const u of found.staff)
      out.push({
        key: `u:${u.id}`,
        group: "Personal",
        icon: "staff",
        title: u.name,
        detail: u.role,
        href: `/panel/usuarios?${new URLSearchParams({ q: u.name })}`,
      });
    for (const d of found.documents)
      out.push({
        key: `d:${d.id}`,
        group: "Documentos",
        icon: "file",
        title: d.title,
        href: `/panel/documentos/${d.id}`,
      });
    return out;
  }, [query, found, items, studentPage]);

  // Al cambiar los resultados, la opción elegida no se sale de la lista.
  const current = Math.max(0, Math.min(active, results.length - 1));

  function go(r: Result | undefined) {
    if (!r) return;
    setOpen(false);
    setQuery("");
    router.push(r.href as Route);
  }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[current]);
    }
  }

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current, listId]);

  const q = query.trim();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buscar (Ctrl+K)"
        title="Buscar (Ctrl+K)"
        className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 hover:border-slate-300 hover:text-slate-700 print:hidden"
      >
        <Icon name="search" className="size-4" />
        <span className="hidden lg:inline">Buscar…</span>
        <kbd className="hidden rounded border border-slate-300 bg-white px-1.5 text-[11px] font-medium text-slate-500 lg:inline">
          Ctrl K
        </kbd>
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: el clic afuera cierra; con el teclado cierra Esc (lo da el propio dialog). */}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setOpen(false);
        }}
        aria-label="Buscar en el panel"
        className="mx-auto mt-[10vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/40"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4">
          <Icon name="search" className="size-5 shrink-0 text-slate-400" />
          <input
            ref={input}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
            placeholder={people ? "Alumno, familia, maestro, documento o pantalla…" : "¿Qué pantalla buscas?"}
            aria-label="Buscar"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-activedescendant={results.length ? `${listId}-${current}` : undefined}
            autoComplete="off"
            spellCheck={false}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400"
          />
          {loading && (
            <span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
          )}
          <kbd className="hidden rounded border border-slate-300 px-1.5 text-[11px] text-slate-500 sm:inline">
            Esc
          </kbd>
        </div>
        <div id={listId} role="listbox" className="max-h-[60vh] overflow-y-auto p-2">
          {results.map((r, i) => {
            const first = i === 0 || results[i - 1]?.group !== r.group;
            return (
              <div key={r.key} role="presentation">
                {first && (
                  <p className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {r.group}
                  </p>
                )}
                <button
                  type="button"
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                    i === current ? "bg-brand-50 text-brand-900" : "text-slate-700"
                  }`}
                >
                  <Icon name={r.icon} className="size-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.title}</span>
                    {r.detail && <span className="block truncate text-xs text-slate-500">{r.detail}</span>}
                  </span>
                  {i === current && <Icon name="arrow" className="size-4 shrink-0 text-brand-600" />}
                </button>
              </div>
            );
          })}
          {results.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-slate-500">
              {q.length < 2
                ? "Escribe al menos dos letras."
                : loading
                  ? "Buscando…"
                  : `Nada coincide con «${q}».`}
            </p>
          )}
        </div>
        <p className="hidden border-t border-slate-200 px-4 py-2 text-xs text-slate-400 sm:block">
          ↑ ↓ para elegir · Enter para abrir · Esc para cerrar
        </p>
      </dialog>
    </>
  );
}
