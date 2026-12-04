"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { isNativeApp } from "@/lib/native-app";

/**
 * «Abrir otra cuenta»: una pestaña nueva con CONECTA en blanco, para entrar con otro usuario sin cerrar
 * esta (igual que escribir la dirección en una pestaña nueva). En la app del teléfono no aplica: tiene
 * una sola ventana.
 */
export function AnotherAccountButton({ block = false }: { block?: boolean }) {
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  if (native) return null;
  return (
    <button
      type="button"
      title="Entra con otro usuario en una pestaña nueva; esta sigue abierta con tu cuenta"
      className={`btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 ${block ? "w-full justify-center" : ""}`}
      // Sin «de dónde viene»: la pestaña nueva se trata como una dirección escrita (CONECTA en blanco).
      onClick={() => window.open("/login", "_blank", "noopener,noreferrer")}
    >
      <Icon name="plus" className="size-4" />
      Abrir otra cuenta
    </button>
  );
}
