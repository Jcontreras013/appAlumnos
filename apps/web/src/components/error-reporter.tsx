"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/**
 * Escucha los errores que nadie atrapó en la página (código de una pantalla, promesas rechazadas) y
 * los manda al registro. No muestra nada.
 */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      // Solo el código de CONECTA: un script de otro sitio o de una extensión no es asunto nuestro.
      if (event.filename && !event.filename.startsWith(window.location.origin)) return;
      reportClientError("error", event.error ?? event.message);
    };
    const onRejection = (event: PromiseRejectionEvent) => reportClientError("promesa", event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
