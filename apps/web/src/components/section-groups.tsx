import type { ReactNode } from "react";

/** Un grupo de clases de una misma sección («Séptimo grado A»), con su ancla para saltar a ella. */
export interface SectionGroup<T> {
  label: string;
  id: string;
  items: T[];
}

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Las clases agrupadas por sección, en el orden en que llegan (el del centro: grados y secciones). Así
 * el maestro con varias secciones ve cada grado aparte y no todo mezclado.
 */
export function groupBySection<T>(items: T[], labelOf: (item: T) => string): SectionGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const label = labelOf(item);
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }
  return [...groups.entries()].map(([label, list]) => ({ label, id: `seccion-${slug(label)}`, items: list }));
}

/** Con tres secciones o más: una fila de botones para ir directo a cada una. */
export function SectionJump({ groups }: { groups: SectionGroup<unknown>[] }) {
  if (groups.length < 3) return null;
  return (
    <nav aria-label="Ir a una sección" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex gap-2">
        {groups.map((g) => (
          <li key={g.id} className="shrink-0">
            <a
              href={`#${g.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
            >
              {g.label}
              <span className="rounded-full bg-slate-100 px-1.5 text-xs font-semibold text-slate-500">
                {g.items.length}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** El título de cada sección: el nombre, cuántas clases tiene y, a la derecha, lo que haga falta. */
export function SectionHeading({
  group,
  noun = ["clase", "clases"],
  aside,
}: {
  group: SectionGroup<unknown>;
  noun?: [string, string];
  aside?: ReactNode;
}) {
  const n = group.items.length;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={group.id} className="scroll-mt-24 text-lg font-semibold text-slate-900">
        {group.label}
        <span className="ml-2 text-sm font-normal text-slate-500">
          {n} {n === 1 ? noun[0] : noun[1]}
        </span>
      </h2>
      {aside}
    </div>
  );
}
