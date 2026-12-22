"use client";

import { useEffect, useState } from "react";
import { reportClientError } from "@/lib/report-error";

/**
 * Una pantalla del panel que falló. Si falló en el servidor, ya quedó registrada allá con su
 * referencia (digest); si falló en el navegador, se registra aquí con una referencia nueva. Esa
 * referencia es la que soporte busca con «Buscar un error».
 */
export default function PanelError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error && error.digest
      ? String(error.digest)
      : null;
  const [reference, setReference] = useState<string | null>(digest);

  useEffect(() => {
    setReference(digest ?? reportClientError("pantalla", error));
  }, [digest, error]);

  return (
    <div className="card mx-auto max-w-lg p-6 text-center">
      <h2 className="text-lg font-semibold text-slate-900">No se pudo cargar esta pantalla</h2>
      <p className="mt-2 text-sm text-slate-600">
        Puede ser un problema de conexión con el servidor. Si se repite, comparte esta referencia con soporte.
      </p>
      {reference && <p className="mt-3 font-mono text-xs text-slate-400">Ref: {reference}</p>}
      <button type="button" onClick={() => retry()} className="btn-primary mt-5">
        Reintentar
      </button>
    </div>
  );
}
