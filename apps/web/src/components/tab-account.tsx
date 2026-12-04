"use client";

import { useEffect } from "react";
import { isNativeApp } from "@/lib/native-app";
import { MAX_ACCOUNTS } from "@/lib/session-cookies";
import {
  aliveAccounts,
  claimAccountCookie,
  dropAlive,
  markAlive,
  saveTabAccount,
  sendAccountWithFetch,
  tabAccount,
} from "@/lib/tab-account";

// Antes que cualquier consulta de la página (precargas de enlaces incluidas).
if (typeof window !== "undefined") sendAccountWithFetch();

const RELOADED = "conecta-cuenta-recargada";
/** Ya se pidió ir a otra página: nada más que hacer en esta (React puede repetir el efecto). */
let leaving = false;
/** Esta página (no la pestaña): para saber qué pestañas siguen abiertas. */
const PAGE_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());
const BEAT_MS = 20_000;

/** ¿La pestaña se abrió desde un enlace de CONECTA (y no escribiendo o pegando la dirección)? */
function openedFromConecta(): boolean {
  try {
    return Boolean(document.referrer) && new URL(document.referrer).origin === location.origin;
  } catch {
    return false;
  }
}

/** Muestra la página (la escondía NEW_TAB_SCRIPT mientras se decidía la cuenta). */
function reveal() {
  document.documentElement.removeAttribute("data-cuenta-nueva");
}

/**
 * Cada pestaña con su propia sesión. `rendered` es la cuenta con la que el servidor armó la página y
 * `open` las que tienen sesión en este navegador.
 * - Pestaña nueva en la que se escribe o pega la dirección: CONECTA en blanco, en un lugar libre
 *   (no lo usa ninguna otra pestaña), para entrar con cualquier usuario.
 * - Pestaña nueva abierta desde un enlace de CONECTA (un recibo, un archivo): la misma cuenta.
 * - Si la página llegó con la cuenta de otra pestaña, se vuelve a pedir con la suya.
 * - En la app del teléfono hay una sola ventana: todo sigue como siempre.
 */
export function TabAccount({
  rendered,
  open,
  login = false,
}: {
  rendered: number;
  open: number[];
  login?: boolean;
}) {
  const openKey = open.join(",");
  useEffect(() => {
    if (leaving) return;
    const opened = openKey ? openKey.split(",").map(Number) : [];
    const url = new URL(location.href);
    let mine = tabAccount();

    if (url.searchParams.has("cuenta")) {
      // Llegó de «Abrir otra cuenta» o de una pestaña nueva: la cuenta ya la eligió el enlace.
      mine = rendered;
      url.searchParams.delete("cuenta");
      history.replaceState(history.state, "", url);
    } else if (mine === null && !isNativeApp() && !openedFromConecta()) {
      // Pestaña nueva con la dirección escrita: un lugar que no use ninguna pestaña abierta, de
      // preferencia sin sesión guardada (si no, el de una pestaña que ya se cerró).
      const alive = aliveAccounts(PAGE_ID);
      const free = [...Array(MAX_ACCOUNTS).keys()].filter((n) => !alive.has(n));
      const target = free.find((n) => !opened.includes(n)) ?? free[0];
      if (target !== undefined && !(login && target === rendered && !opened.includes(target))) {
        leaving = true;
        saveTabAccount(target);
        claimAccountCookie(target);
        location.replace(`/login?cuenta=${target}&nueva=1`);
        return;
      }
      // Ya es la pantalla de entrada en un lugar libre, o hay demasiadas pestañas abiertas.
      mine = target ?? rendered;
    } else if (mine !== null && mine !== rendered) {
      claimAccountCookie(mine);
      // Una sola vez: si la cookie no se pudo escribir, la pestaña se queda con la que llegó.
      if (sessionStorage.getItem(RELOADED) !== String(mine)) {
        sessionStorage.setItem(RELOADED, String(mine));
        leaving = true;
        location.reload();
        return;
      }
      mine = rendered;
    }
    sessionStorage.removeItem(RELOADED);
    const account = mine ?? rendered;
    saveTabAccount(account);
    reveal();

    const claim = () => claimAccountCookie(tabAccount() ?? account);
    const beat = () => markAlive(PAGE_ID, tabAccount() ?? account);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        claim();
        beat();
      }
    };
    const onHide = () => dropAlive(PAGE_ID);
    claim();
    beat();
    const timer = setInterval(beat, BEAT_MS);
    window.addEventListener("focus", claim);
    window.addEventListener("pageshow", claim);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pointerdown", claim, { capture: true, passive: true });
    window.addEventListener("keydown", claim, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", claim);
      window.removeEventListener("pageshow", claim);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pointerdown", claim, { capture: true });
      window.removeEventListener("keydown", claim, { capture: true });
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [rendered, openKey, login]);
  return null;
}

/**
 * Corre antes de pintar la página: si es una pestaña nueva con la dirección escrita, la esconde
 * mientras TabAccount la lleva a la pantalla de entrada (así no se asoma la cuenta de otra pestaña).
 * Por si algo falla, a los 4 segundos se muestra igual.
 */
export const NEW_TAB_SCRIPT = `try{var d=document.documentElement,c=window.Capacitor;if(!sessionStorage.getItem("conecta-cuenta")&&!(c&&c.isNativePlatform&&c.isNativePlatform())&&!/[?&]cuenta=/.test(location.search)){var r=document.referrer,s=false;try{s=!!r&&new URL(r).origin===location.origin}catch(e){}if(!s){d.setAttribute("data-cuenta-nueva","");setTimeout(function(){d.removeAttribute("data-cuenta-nueva")},4000)}}}catch(e){}`;
