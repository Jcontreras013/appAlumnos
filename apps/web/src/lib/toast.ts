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

/**
 * Para formularios que desaparecen al terminar (la tarjeta se va de la lista, la ficha cambia): el aviso
 * de «listo» sale desde aquí, antes de que el formulario se desmonte, y no se repite en el formulario.
 */
export function toastOnSuccess<S extends { ok?: boolean; message?: string }>(
  action: (prev: S, formData: FormData) => Promise<S>,
) {
  return async (prev: S, formData: FormData): Promise<S> => {
    const result = await action(prev, formData);
    if (result.ok && result.message) {
      toast(result.message, "ok");
      return { ...result, message: undefined };
    }
    return result;
  };
}
