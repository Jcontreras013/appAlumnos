"use client";

import { useRef } from "react";
import { Icon } from "@/components/icons";
import { forgetPushOnThisDevice } from "@/components/messages/push-toggle";
import { useT } from "@/lib/i18n/client";

/**
 * Cerrar sesión. Antes, este teléfono deja de recibir avisos de mensajes: si es un teléfono compartido,
 * la siguiente persona no recibe los avisos de quien salió. Si eso tarda, se cierra sesión igual.
 */
export function LogoutButton({
  action,
  block = false,
}: {
  action: () => Promise<void>;
  /** A lo ancho (al fondo de la barra lateral). */
  block?: boolean;
}) {
  const ready = useRef(false);
  const t = useT().shell;
  return (
    <form
      action={action}
      onSubmit={async (e) => {
        if (ready.current) return;
        e.preventDefault();
        const form = e.currentTarget;
        await Promise.race([forgetPushOnThisDevice(), new Promise((resolve) => setTimeout(resolve, 2_000))]);
        ready.current = true;
        // En otra vuelta: si lo de los avisos terminó al instante (sin avisos en este teléfono), el
        // navegador todavía está enviando el formulario y ignoraría este segundo envío.
        setTimeout(() => form.requestSubmit(), 0);
      }}
    >
      <button
        type="submit"
        className={`btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 ${block ? "w-full justify-center" : ""}`}
      >
        <Icon name="logout" className="size-4" />
        {t.logout}
      </button>
    </form>
  );
}
