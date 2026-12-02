import type { ReactNode } from "react";

/*
 * Pantallas de carga: el dibujo gris de la página mientras llegan los datos (como en las apps
 * conocidas). Se usan en los `loading.tsx` del panel; el menú y el encabezado se quedan quietos.
 */

export function Bone({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`esqueleto ${className}`} />;
}

/** Envoltura común: avisa al lector de pantalla que está cargando. */
function Loading({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-6">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

function Title() {
  return (
    <div className="space-y-2">
      <Bone className="h-7 w-56 max-w-full" />
      <Bone className="h-4 w-80 max-w-full" />
    </div>
  );
}

/** Página general: título, números arriba y tarjetas con renglones. */
export function PageSkeleton({ label = "Cargando…" }: { label?: string }) {
  return (
    <Loading label={label}>
      <Title />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-3 p-4">
            <Bone className="h-3 w-20" />
            <Bone className="h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="card space-y-4 p-5">
            <Bone className="h-5 w-40" />
            {[0, 1, 2, 3].map((j) => (
              <div key={j} className="flex items-center gap-3">
                <Bone className="size-9 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Bone className="h-3.5 w-3/4" />
                  <Bone className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** Listas y libretas: título, buscador y una tabla. */
export function TableSkeleton({ label = "Cargando…", rows = 8 }: { label?: string; rows?: number }) {
  return (
    <Loading label={label}>
      <Title />
      <div className="flex flex-wrap gap-3">
        <Bone className="h-10 w-64 max-w-full" />
        <Bone className="h-10 w-36" />
      </div>
      <div className="card overflow-hidden">
        <div className="flex gap-4 border-b border-slate-100 bg-slate-50 px-4 py-3">
          <Bone className="h-3.5 w-40" />
          <Bone className="ml-auto h-3.5 w-16" />
          <Bone className="h-3.5 w-16" />
        </div>
        {Array.from({ length: rows }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: renglones fijos de relleno
          <div key={i} className="flex items-center gap-4 border-b border-slate-100 px-4 py-3 last:border-0">
            <Bone className="size-8 shrink-0 rounded-full" />
            <Bone className="h-3.5 w-48 max-w-[40%]" />
            <Bone className="ml-auto h-7 w-16" />
            <Bone className="h-7 w-16" />
          </div>
        ))}
      </div>
    </Loading>
  );
}
