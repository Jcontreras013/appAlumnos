"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { isNativeApp } from "@/lib/native-app";
import { toast } from "@/lib/toast";

/**
 * «Abrir otra cuenta»: una pestaña nueva con la pantalla de entrada, para entrar con otro usuario sin
 * cerrar esta (presentar CONECTA con la dirección y una familia a la vez, en el mismo navegador). Cada
 * pestaña se queda con su cuenta. En la app del teléfono no aplica: tiene una sola ventana.
 */
export function AnotherAccountButton({
  action,
  block = false,
}: {
  action: () => Promise<number | null>;
  block?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  if (native) return null;
  return (
    <button
      type="button"
      disabled={busy}
      title="Entra con otro usuario en una pestaña nueva; esta sigue abierta con tu cuenta"
      className={`btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 ${block ? "w-full justify-center" : ""}`}
      onClick={async () => {
        // La pestaña se abre ya (dentro del clic) para que el navegador no la bloquee.
        const tab = window.open("about:blank", "_blank");
        if (tab) tab.opener = null;
        setBusy(true);
        try {
          const account = await action();
          if (account === null) {
            tab?.close();
            toast(
              "Ya hay 5 cuentas abiertas en este navegador. Cierra sesión en una para abrir otra.",
              "error",
            );
            return;
          }
          const url = `/login?cuenta=${account}`;
          if (tab) tab.location.href = url;
          else window.open(url, "_blank");
        } catch {
          tab?.close();
          toast("No se pudo abrir otra cuenta. Intenta de nuevo.", "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="plus" className="size-4" />
      Abrir otra cuenta
    </button>
  );
}
