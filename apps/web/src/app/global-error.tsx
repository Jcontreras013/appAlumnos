"use client";

import { useEffect, useState } from "react";
import { reportClientError } from "@/lib/report-error";

/**
 * Último recurso: falló el diseño principal de la página. Reemplaza todo el documento, así que no
 * tiene los estilos de la app; lleva los suyos y sigue el modo claro u oscuro del teléfono.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error && error.digest
      ? String(error.digest)
      : null;
  const [reference, setReference] = useState<string | null>(digest);

  useEffect(() => {
    setReference(digest ?? reportClientError("pantalla", error));
  }, [digest, error]);

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          colorScheme: "light dark",
          padding: 16,
        }}
      >
        <title>CONECTA</title>
        <main style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Algo falló al abrir CONECTA</h1>
          <p style={{ margin: 0, opacity: 0.75 }}>
            Intenta de nuevo. Si se repite, comparte esta referencia con soporte.
          </p>
          {reference && (
            <p style={{ fontFamily: "monospace", fontSize: 12, opacity: 0.6, marginTop: 12 }}>
              Ref: {reference}
            </p>
          )}
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 20,
              padding: "10px 20px",
              borderRadius: 10,
              border: 0,
              background: "#4f46e5",
              color: "#fff",
              fontSize: 15,
              cursor: "pointer",
            }}
          >
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
