"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/lib/i18n/client";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";

/**
 * En la computadora: esconde o muestra la barra lateral para tener más espacio (libreta, horario,
 * documentos). Se recuerda en este navegador. En el celular la barra ya va en el menú ☰.
 */
export function SidebarToggle({ hidden: initial }: { hidden: boolean }) {
  const [hidden, setHidden] = useState(initial);
  const t = useT().shell.nav;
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
      aria-label={hidden ? t.showSidebar : t.hideSidebar}
      title={hidden ? t.showSidebar : t.hideSidebar}
      className="-ml-1 hidden size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 md:grid print:hidden"
    >
      <Icon name="sidebar" className="size-5" />
    </button>
  );
}
