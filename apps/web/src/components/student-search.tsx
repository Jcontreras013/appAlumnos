import type { Route } from "next";
import Link from "next/link";

/** Buscar un alumno por nombre (formulario GET: la búsqueda queda en la dirección). */
export function StudentSearch({
  q,
  placeholder = "Nombre o apellido del alumno",
  clearHref,
}: {
  q: string;
  placeholder?: string;
  /** A dónde vuelve «Quitar búsqueda». */
  clearHref?: Route;
}) {
  return (
    <form method="get" className="card flex flex-wrap items-end gap-3 p-4">
      <div className="min-w-0 flex-1">
        <label htmlFor="buscar-alumno" className="label">
          Buscar alumno
        </label>
        <input
          id="buscar-alumno"
          name="q"
          type="search"
          defaultValue={q}
          placeholder={placeholder}
          className="input"
          autoComplete="off"
        />
      </div>
      <button type="submit" className="btn-primary">
        Buscar
      </button>
      {q && clearHref && (
        <Link href={clearHref} className="btn-secondary">
          Quitar búsqueda
        </Link>
      )}
    </form>
  );
}
