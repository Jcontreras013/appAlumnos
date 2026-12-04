"use client";

import { useEffect } from "react";
import { claimAccountCookie, saveTabAccount, sendAccountWithFetch, tabAccount } from "@/lib/tab-account";

// Antes que cualquier consulta de la página (precargas de enlaces incluidas).
if (typeof window !== "undefined") sendAccountWithFetch();

const RELOADED = "conecta-cuenta-recargada";
/** Ya se pidió recargar: nada más que hacer en esta página (React puede repetir el efecto). */
let reloading = false;

/**
 * Mantiene esta pestaña en su cuenta. `rendered` es la cuenta con la que el servidor armó la página:
 * - Una pestaña nueva se queda con esa (la última que se usó en el navegador), o con la que pide el
 *   enlace «Abrir otra cuenta» (?cuenta=N).
 * - Si la página llegó con otra cuenta (otra pestaña cambió la cookie), se vuelve a pedir con la suya.
 * - Al usar la pestaña, la cookie pasa a ser la suya: lo que se abra desde aquí llega con su cuenta.
 */
export function TabAccount({ rendered }: { rendered: number }) {
  useEffect(() => {
    if (reloading) return;
    const url = new URL(location.href);
    let mine = tabAccount();
    if (url.searchParams.has("cuenta")) {
      mine = rendered;
      url.searchParams.delete("cuenta");
      history.replaceState(history.state, "", url);
    } else if (mine !== null && mine !== rendered) {
      claimAccountCookie(mine);
      // Una sola vez: si la cookie no se pudo escribir, la pestaña se queda con la que llegó.
      if (sessionStorage.getItem(RELOADED) !== String(mine)) {
        sessionStorage.setItem(RELOADED, String(mine));
        reloading = true;
        location.reload();
        return;
      }
      mine = rendered;
    }
    sessionStorage.removeItem(RELOADED);
    const account = mine ?? rendered;
    saveTabAccount(account);
    const claim = () => claimAccountCookie(tabAccount() ?? account);
    const onVisible = () => {
      if (document.visibilityState === "visible") claim();
    };
    claim();
    window.addEventListener("focus", claim);
    window.addEventListener("pageshow", claim);
    window.addEventListener("pointerdown", claim, { capture: true, passive: true });
    window.addEventListener("keydown", claim, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", claim);
      window.removeEventListener("pageshow", claim);
      window.removeEventListener("pointerdown", claim, { capture: true });
      window.removeEventListener("keydown", claim, { capture: true });
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [rendered]);
  return null;
}
