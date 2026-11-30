"use client";

import { useRef } from "react";
import { Icon } from "@/components/icons";
import { forgetPushOnThisDevice } from "@/components/messages/push-toggle";

/**
 * Cerrar sesión. Antes, este teléfono deja de recibir avisos de mensajes: si es un teléfono compartido,
 * la siguiente persona no recibe los avisos de quien salió. Si eso tarda, se cierra sesión igual.
 */
export function LogoutButton({
  action,
  compact = false,
}: {
  action: () => Promise<void>;
  /** Solo el ícono (encabezado del celular). */
  compact?: boolean;
}) {
  const ready = useRef(false);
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
      {compact ? (
        <button
          type="submit"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          className="flex flex-col items-center rounded-lg px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <Icon name="logout" className="size-5" />
          <span className="text-[10px] font-medium leading-tight">Salir</span>
        </button>
      ) : (
        <button type="submit" className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5">
          <Icon name="logout" className="size-4" />
          Cerrar sesión
        </button>
      )}
    </form>
  );
}
