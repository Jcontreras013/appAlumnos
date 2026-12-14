"use client";

import { OIDC_PROVIDER_LABELS, type OidcProvider } from "@escolar/shared";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { isNativeApp } from "@/lib/native-app";

/** El logo de cada proveedor, como lo piden sus guías para el botón de entrar. */
function ProviderLogo({ provider }: { provider: OidcProvider }) {
  if (provider === "google") {
    return (
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
        <path
          fill="#FFC107"
          d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
        />
        <path
          fill="#FF3D00"
          d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
        />
        <path
          fill="#4CAF50"
          d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
        />
        <path
          fill="#1976D2"
          d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 21 21" className="size-5" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

/** Si la página está dentro de la app de Android: ahí Google no deja entrar (pide un navegador). */
function useInsideApp() {
  const [inside, setInside] = useState(false);
  useEffect(() => setInside(isNativeApp()), []);
  return inside;
}

/** Botones «Continuar con Google / Microsoft» de la pantalla de entrada. */
export function OidcLoginButtons({ providers, account }: { providers: OidcProvider[]; account: number }) {
  const insideApp = useInsideApp();
  const t = useT().auth;
  if (providers.length === 0 || insideApp) return null;
  return (
    <div className="mt-6 space-y-3">
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        {t.or}
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      {providers.map((p) => (
        <a
          key={p}
          href={`/oidc/${p}?cuenta=${account}`}
          className="flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition hover:bg-slate-50"
        >
          <ProviderLogo provider={p} />
          {t.continueWith(OIDC_PROVIDER_LABELS[p])}
        </a>
      ))}
    </div>
  );
}

/** «Conectar» en «Mi cuenta»: lleva a la página del proveedor y vuelve aquí. */
export function OidcConnectLink({ provider, account }: { provider: OidcProvider; account: number }) {
  const insideApp = useInsideApp();
  const texts = useT();
  const t = texts.auth;
  const connect = texts.account.connect;
  if (insideApp) {
    return <span className="text-xs text-slate-500">{t.connectFromComputer}</span>;
  }
  return (
    <a
      href={`/oidc/${provider}?para=conectar&cuenta=${account}`}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
    >
      <ProviderLogo provider={provider} />
      {connect}
    </a>
  );
}

export { ProviderLogo };
