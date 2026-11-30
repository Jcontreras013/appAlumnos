"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";

/**
 * En la computadora: esconde o muestra la barra lateral para tener más espacio (libreta, horario,
 * documentos). Se recuerda en este navegador. En el celular la barra ya va en el menú ☰.
 */
export function SidebarToggle({ hidden: initial }: { hidden: boolean }) {
  const [hidden, setHidden] = useState(initial);
  function toggle() {
    const next = !hidden;
    setHidden(next);
    document.getElementById("panel-raiz")?.setAttribute("data-barra", next ? "oculta" : "visible");
    // biome-ignore lint/suspicious/noDocumentCookie: preferencia de pantalla, sin datos personales
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "oculta" : "visible"}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={hidden}
      aria-label={hidden ? "Mostrar el menú lateral" : "Esconder el menú lateral"}
      title={hidden ? "Mostrar el menú lateral" : "Esconder el menú lateral"}
      className="-ml-1 hidden size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 md:grid print:hidden"
    >
      <Icon name="sidebar" className="size-5" />
    </button>
  );
}
