import type { Metadata } from "next";
import { Icon, type IconName } from "@/components/icons";
import { LanguagePicker } from "@/components/language-picker";
import { ClearOfflinePages } from "@/components/offline";
import { OidcLoginButtons } from "@/components/oidc-buttons";
import { NEW_TAB_SCRIPT, TabAccount } from "@/components/tab-account";
import { APP_MARK, APP_NAME } from "@/lib/brand";
import { getT } from "@/lib/i18n/server";
import { identity } from "@/lib/identity";
import { oidcMessage } from "@/lib/oidc-messages";
import { currentAccount, openAccounts, scriptNonce } from "@/lib/session";
import { LastSchoolBadge } from "./last-school";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).auth.title };
}

/** La hora de Honduras, para «Buenos días / tardes / noches». */
function hondurasHour(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("es-HN", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "America/Tegucigalpa",
    }).format(now),
  );
}

const FEATURE_ICONS: IconName[] = ["clipboard", "grades", "book", "family"];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [{ expirada, inactiva, oidc, con }, account, open, nonce, external, t] = await Promise.all([
    searchParams,
    currentAccount(),
    openAccounts(),
    scriptNonce(),
    // Botones de Google o Microsoft: solo los que la instalación configuró (si identity no responde, ninguno).
    identity.oidcProviders().catch(() => ({ providers: [] })),
    getT(),
  ]);
  const oidcError = oidcMessage(t, oidc, con);
  const hola = t.auth.greeting(hondurasHour());
  const languages = <LanguagePicker label={t.auth.language} />;

  return (
    <main className="min-h-dvh bg-slate-50 lg:grid lg:grid-cols-[1.05fr_1fr] lg:bg-white">
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: texto fijo del propio código, con nonce. */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: NEW_TAB_SCRIPT }} />
      <TabAccount rendered={account} open={open} login />
      {/* En un dispositivo compartido, las páginas guardadas del maestro anterior no quedan a la vista
          (no al abrir otra cuenta: la de las otras pestañas sigue en uso). */}
      {account === 0 && <ClearOfflinePages />}

      {/* Computadora: panel de la marca con lo que hace CONECTA. */}
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Decoracion />
        <Logo />
        <div className="relative max-w-lg space-y-8">
          <div className="space-y-3">
            <h1 className="text-4xl font-semibold leading-tight">{t.auth.heroTitle}</h1>
            <p className="text-lg text-brand-100">{t.auth.heroText}</p>
          </div>
          <ul className="grid grid-cols-2 gap-3">
            {t.auth.features.map((f, i) => (
              <li key={f.title} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm">
                <span className="mb-3 grid size-10 place-items-center rounded-xl bg-white/15">
                  <Icon name={FEATURE_ICONS[i] ?? "book"} className="size-5" />
                </span>
                <p className="font-semibold">{f.title}</p>
                <p className="text-sm text-brand-100">{f.text}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-brand-100/80">{t.auth.madeIn}</p>
      </section>

      {/* Celular: franja de color con el saludo, y el formulario en una tarjeta encima. */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-6 pb-24 pt-10 text-white lg:hidden">
        <Decoracion />
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <Logo />
            <LanguagePicker tone="dark" label={t.auth.language} />
          </div>
          <p className="mt-8 text-3xl font-semibold">{hola} 👋</p>
          <p className="mt-1 text-brand-100">{t.auth.tagline}</p>
        </div>
      </section>

      <section className="relative -mt-16 flex justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:px-8 lg:py-12">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl shadow-slate-900/10 ring-1 ring-slate-200 lg:p-0 lg:shadow-none lg:ring-0">
          <div className="hidden items-center justify-between gap-2 lg:flex">
            <p className="text-sm font-medium text-brand-700">{hola} 👋</p>
            {languages}
          </div>
          <h2 className="text-2xl font-semibold text-slate-900 lg:mt-1">{t.auth.title}</h2>
          <p className="mb-6 mt-1 text-sm text-slate-500">{t.auth.subtitle}</p>
          {account !== 0 && (
            <p className="mb-4 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
              {t.auth.otherAccountTab} <strong>{t.auth.otherAccount}</strong>
              {t.auth.otherAccountRest}
            </p>
          )}
          <LastSchoolBadge />
          {oidcError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              {oidcError}
            </p>
          )}
          <LoginForm expired={expirada === "1"} idle={inactiva === "1"} />
          <OidcLoginButtons providers={external.providers.map((p) => p.id)} account={account} />
          <p className="mt-8 text-center text-xs text-slate-400">
            <a href="/privacidad" className="hover:text-slate-600 hover:underline">
              {t.auth.privacy}
            </a>
            {" · "}
            <a href="/eliminar-cuenta" className="hover:text-slate-600 hover:underline">
              {t.auth.deleteAccount}
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}

function Logo() {
  return (
    <div className="relative flex items-center gap-2.5 text-lg font-semibold text-white">
      <span className="grid size-10 place-items-center rounded-xl bg-white text-base font-bold text-brand-700 shadow-sm">
        {APP_MARK}
      </span>
      {APP_NAME}
    </div>
  );
}

/** Círculos suaves de fondo (adorno, sin imágenes que descargar). */
function Decoracion() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="absolute -right-24 -top-24 size-72 rounded-full bg-white/10" />
      <div className="absolute -bottom-32 -left-20 size-80 rounded-full bg-white/5" />
      <div className="absolute right-10 top-1/2 size-24 rounded-full bg-brand-400/20" />
    </div>
  );
}
