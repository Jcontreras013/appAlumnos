"use client";

import { useT } from "@/lib/i18n/client";

/** Imprimir (o "Guardar como PDF" desde el diálogo de impresión del navegador o del teléfono). */
export function PrintButton({ label }: { label?: string }) {
  const t = useT().shell.common;
  return (
    <button type="button" className="btn-primary print:hidden" onClick={() => window.print()}>
      {label ?? t.print}
    </button>
  );
}
