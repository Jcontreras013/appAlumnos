import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

/*
 * Pantallas vacías: en vez de un texto suelto («No hay…»), un dibujo sencillo, qué significa y qué
 * hacer. Los dibujos son trazos propios en el color del colegio (`brand`), sin imágenes externas.
 */

export type EmptyKind =
  | "alumnos"
  | "avisos"
  | "documentos"
  | "clases"
  | "pagos"
  | "mensajes"
  | "calendario"
  | "listo"
  | "buscar"
  | "general";

const ART: Record<EmptyKind, ReactNode> = {
  alumnos: (
    <>
      <circle cx="40" cy="38" r="9" />
      <path d="M24 64c2-9 8-14 16-14s14 5 16 14" />
      <circle cx="62" cy="42" r="7" />
      <path d="M58 52c6 0 11 4 13 12" />
    </>
  ),
  avisos: (
    <>
      <path d="M26 44v-8l30-12v40L26 52v-8" />
      <path d="M26 36h-4a4 4 0 0 0-4 4v0a4 4 0 0 0 4 4h4" />
      <path d="M32 54l3 12h7l-2-10" />
      <path d="M64 34l6-4M64 44h8M64 54l6 4" />
    </>
  ),
  documentos: (
    <>
      <path d="M30 20h22l12 12v36a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4z" />
      <path d="M52 20v12h12" />
      <path d="M34 44h22M34 52h22M34 60h14" />
    </>
  ),
  clases: (
    <>
      <path d="M48 28c-6-4-14-6-24-6v42c10 0 18 2 24 6 6-4 14-6 24-6V22c-10 0-18 2-24 6z" />
      <path d="M48 28v42" />
      <path d="M30 34h10M30 42h10M56 34h10M56 42h10" />
    </>
  ),
  pagos: (
    <>
      <rect x="20" y="30" width="56" height="38" rx="6" />
      <path d="M20 40h56" />
      <path d="M62 54h6" />
      <path d="M30 30l26-10 6 10" />
    </>
  ),
  mensajes: (
    <>
      <path d="M20 26h38a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H34l-10 8v-8h-4a4 4 0 0 1-4-4V30a4 4 0 0 1 4-4z" />
      <path d="M66 38h6a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4h-2v7l-9-7H50" />
      <path d="M28 38h22M28 45h14" />
    </>
  ),
  calendario: (
    <>
      <rect x="22" y="26" width="52" height="44" rx="6" />
      <path d="M22 38h52M34 20v12M62 20v12" />
      <path d="M34 50h6M46 50h6M58 50h6M34 60h6M46 60h6" />
    </>
  ),
  listo: (
    <>
      <circle cx="48" cy="46" r="24" />
      <path d="M37 47l8 8 15-17" />
    </>
  ),
  buscar: (
    <>
      <circle cx="44" cy="42" r="16" />
      <path d="M56 54l14 14" />
      <path d="M38 42h12" />
    </>
  ),
  general: (
    <>
      <path d="M24 38l24-12 24 12v26L48 76 24 64z" />
      <path d="M24 38l24 12 24-12M48 50v26" />
    </>
  ),
};

export function EmptyState({
  kind = "general",
  title,
  children,
  action,
  framed = true,
  compact = false,
}: {
  kind?: EmptyKind;
  title: string;
  /** Qué significa o qué hacer (una o dos frases). */
  children?: ReactNode;
  /** Botón para dar el primer paso. */
  action?: { href: Route; label: string };
  /** Con borde de tarjeta (false si ya va dentro de una). */
  framed?: boolean;
  /** Más pequeño, para dentro de listas desplegables. */
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center text-center ${compact ? "gap-2 px-4 py-5" : "gap-3 px-6 py-10"} ${
        framed ? "card" : ""
      }`}
    >
      <span
        aria-hidden="true"
        className={`relative grid place-items-center rounded-full bg-brand-50 ${compact ? "size-16" : "size-24"}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 96 96"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`text-brand-600 ${compact ? "size-12" : "size-[4.5rem]"}`}
        >
          {ART[kind]}
        </svg>
        <span className="absolute -right-1 top-2 size-2.5 rounded-full bg-brand-400/60" />
        <span className="absolute bottom-3 -left-1.5 size-1.5 rounded-full bg-brand-400/50" />
      </span>
      <div className="max-w-sm space-y-1">
        <p className={`font-semibold text-slate-900 ${compact ? "text-sm" : ""}`}>{title}</p>
        {children && <div className="text-sm leading-relaxed text-slate-500">{children}</div>}
      </div>
      {action && (
        <Link href={action.href} className="btn-primary mt-1">
          {action.label}
        </Link>
      )}
    </div>
  );
}
