"use client";

import { callNative, isNativeApp } from "./native-app";

/** «toque»: al marcar algo (un presente, una nota). «exito»: al terminar (la lista, una entrega). */
export type BuzzKind = "toque" | "exito";

/**
 * Una vibración corta. En la app de Android usa la del sistema (respeta si la persona la apagó); en el
 * navegador del teléfono, la del navegador; en la computadora no hace nada. Tampoco si el sistema pide
 * menos movimiento. Una versión vieja de la app sin este método simplemente no vibra.
 */
export function buzz(kind: BuzzKind = "toque"): void {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  if (isNativeApp()) {
    callNative("ConectaApp", "haptic", { kind }).catch(() => {});
    return;
  }
  try {
    navigator.vibrate?.(kind === "exito" ? [14, 70, 28] : 10);
  } catch {
    // Algunos navegadores lo bloquean sin un toque previo: no pasa nada.
  }
}
