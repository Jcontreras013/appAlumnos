/**
 * Avisos flotantes («✓ Asistencia guardada») que aparecen abajo y se van solos. Cualquier componente
 * del navegador llama a `toast(...)`; el `<Toaster />` del panel los muestra. Sin el Toaster (por
 * ejemplo, en la pantalla de entrada) simplemente no se ven.
 */
export type ToastKind = "ok" | "error" | "info";

export interface ToastDetail {
  message: string;
  kind: ToastKind;
}

export const TOAST_EVENT = "conecta-toast";

export function toast(message: string, kind: ToastKind = "ok") {
  if (typeof window === "undefined" || !message) return;
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message, kind } }));
}
