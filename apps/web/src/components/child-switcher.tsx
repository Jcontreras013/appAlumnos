"use client";

import { type ReactNode, useState } from "react";
import { StudentPhoto } from "@/components/student-photo";

export interface SwitcherKid {
  id: string;
  name: string;
  photoVersion: number | null;
  /** Va bien (punto verde) o necesita apoyo (punto ámbar). */
  ok: boolean;
}

/**
 * Con varios hijos, el inicio de la familia muestra uno a la vez: arriba se elige a quién ver (con su
 * foto y un punto de cómo va) y abajo sale su tarjeta. Cambia al instante, sin volver a cargar.
 */
export function ChildSwitcher({
  kids,
  initial,
  label,
  children,
}: {
  kids: SwitcherKid[];
  initial: number;
  label: string;
  /** Lo de cada hijo, en el mismo orden que `kids`. */
  children: ReactNode[];
}) {
  const [active, setActive] = useState(initial);
  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        className="vidrio flex gap-1 rounded-2xl bg-[#e7ebf2] p-1 print:hidden"
      >
        {kids.map((k, i) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            id={`hijo-tab-${k.id}`}
            aria-selected={i === active}
            aria-controls={`hijo-${k.id}`}
            onClick={() => setActive(i)}
            className={`flex h-[42px] min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold transition ${
              i === active
                ? "bg-[#0b1426] text-[#fff] dark:bg-[#fff]/16"
                : "text-[#475569] hover:bg-[#fff]/60 dark:text-[#e6ebf2]/70 dark:hover:bg-[#fff]/[0.06]"
            }`}
          >
            <StudentPhoto id={k.id} name={k.name} photoVersion={k.photoVersion} size="xs" />
            <span className="truncate">{k.name.split(" ")[0]}</span>
            <span
              aria-hidden="true"
              className={`size-[7px] shrink-0 rounded-full ${k.ok ? "bg-[#10b981] dark:bg-[#34d399]" : "bg-[#f59e0b] dark:bg-[#fbbf24]"}`}
            />
          </button>
        ))}
      </div>
      {children.map((panel, i) => {
        const kid = kids[i];
        return (
          <div
            key={kid?.id ?? i}
            id={kid ? `hijo-${kid.id}` : undefined}
            role="tabpanel"
            aria-labelledby={kid ? `hijo-tab-${kid.id}` : undefined}
            hidden={i !== active}
            className="scroll-mt-20"
          >
            {panel}
          </div>
        );
      })}
    </>
  );
}
