import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  formatNationalId,
  noticeTopicsFor,
  OIDC_PROVIDER_LABELS,
  PUSH_ROLES,
  ROLE_LABELS,
  type Role,
  type SchoolRole,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ChangePasswordForm } from "@/components/change-password-form";
import { LanguagePicker } from "@/components/language-picker";
import { PushToggle } from "@/components/messages/push-toggle";
import { MfaSetup } from "@/components/mfa-setup";
import { NotificationPreferences } from "@/components/notification-preferences";
import { OidcConnectLink, ProviderLogo } from "@/components/oidc-buttons";
import { SettingsBack } from "@/components/settings-back";
import { ThemePicker } from "@/components/theme-toggle";
import { getSession } from "@/lib/dal";
import { formatDayIn, TRANSLATED_ROLES } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";
import { identity } from "@/lib/identity";
import { oidcMessage } from "@/lib/oidc-messages";
import { currentAccount } from "@/lib/session";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { unlinkAccountAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).shell.myAccount };
}

export default async function AccountPage({ searchParams }: PageProps<"/panel/cuenta">) {
  const [{ user, current, mfa, accessToken }, jar, query, account] = await Promise.all([
    getSession(),
    cookies(),
    searchParams,
    currentAccount(),
  ]);
  // Entrar con Google o Microsoft: los que la instalación configuró y los que esta persona conectó.
  const [{ providers }, linked] = await Promise.all([
    identity.oidcProviders().catch(() => ({ providers: [] })),
    identity.linkedAccounts(accessToken).catch(() => []),
  ]);
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.account;
  const linkError = oidcMessage(all, query.conectar, query.con);
  const justLinked = typeof query.conectada === "string" ? query.conectada : null;
  // Avisos al teléfono: solo los roles que pueden recibirlos.
  const pushable = (PUSH_ROLES as readonly Role[]).includes(user.role);
  const [prefs, push] = pushable
    ? await Promise.all([
        identity.notificationPreferences(accessToken).catch(() => DEFAULT_NOTIFICATION_PREFERENCES),
        identity.pushKey(accessToken).catch(() => null),
      ])
    : [null, null];
  return (
    <div className="space-y-6">
      <div>
        <SettingsBack label={all.settings.back} />
        <h1 className="titulo-pagina mt-2">{all.shell.myAccount}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {user.name} · {all.shell.roles[user.role] ?? ROLE_LABELS[user.role]} · {current.scopeName}
        </p>
      </div>
      <section className="card space-y-1 p-5 text-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t.signInWith}</p>
        {user.email && <p className="font-medium text-slate-900">{user.email}</p>}
        {user.nationalId && (
          <p className="font-medium tabular-nums text-slate-900">{formatNationalId(user.nationalId)}</p>
        )}
      </section>
      {providers.length > 0 && (
        <section className="card scroll-mt-24 space-y-3 p-5" id="entrar-con">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{t.oidcTitle}</h2>
            <p className="mt-1 text-sm text-slate-500">{t.oidcIntro}</p>
          </div>
          {linkError && (
            <p
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              {linkError}
            </p>
          )}
          {justLinked && !linkError && (
            <p
              role="status"
              className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900"
            >
              {t.linked(OIDC_PROVIDER_LABELS[justLinked as keyof typeof OIDC_PROVIDER_LABELS] ?? "Google")}
            </p>
          )}
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {providers.map(({ id }) => {
              const link = linked.find((l) => l.provider === id);
              return (
                <li
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <span className="flex items-center gap-3">
                    <ProviderLogo provider={id} />
                    <span>
                      <span className="font-medium text-slate-900">{OIDC_PROVIDER_LABELS[id]}</span>
                      <span className="block text-xs text-slate-500">
                        {link
                          ? `${link.email ?? t.connected} · ${t.since(formatDayIn(locale, todayInHonduras(new Date(link.linkedAt))))}`
                          : t.notConnected}
                      </span>
                    </span>
                  </span>
                  {link ? (
                    <form action={unlinkAccountAction}>
                      <input type="hidden" name="provider" value={id} />
                      <button
                        type="submit"
                        className="text-sm font-semibold text-slate-500 hover:text-red-700"
                      >
                        {t.remove}
                      </button>
                    </form>
                  ) : (
                    <OidcConnectLink provider={id} account={account} />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {TRANSLATED_ROLES.includes(user.role) && (
        <section className="card scroll-mt-24 space-y-3 p-5" id="idioma">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{t.languageHeading}</h2>
            <p className="mt-1 text-sm text-slate-500">{t.languageIntro}</p>
          </div>
          <LanguagePicker label={t.language} />
        </section>
      )}
      <section className="card scroll-mt-24 space-y-3 p-5" id="apariencia">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{t.appearance}</h2>
          <p className="mt-1 text-sm text-slate-500">{t.appearanceIntro}</p>
        </div>
        <ThemePicker initial={parseTheme(jar.get(THEME_COOKIE)?.value)} />
      </section>
      {prefs && (
        <section className="card scroll-mt-24 space-y-4 p-5" id="avisos">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{t.notifications}</h2>
            <p className="mt-1 text-sm text-slate-500">{t.notificationsIntro}</p>
          </div>
          {push && (
            <PushToggle
              publicKey={push.publicKey}
              nativeAvailable={push.nativeAvailable}
              about={t.pushAbout}
            />
          )}
          <NotificationPreferences
            topics={noticeTopicsFor(user.role as SchoolRole)}
            initial={prefs}
            family={user.role === "padre"}
          />
        </section>
      )}
      <section className="card scroll-mt-24 p-5" id="seguridad">
        <h2 className="mb-3 font-semibold text-slate-900">{t.changePassword}</h2>
        <ChangePasswordForm />
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{t.mfa.title}</h2>
        {mfa.enabled ? (
          <p className="text-sm text-slate-700">
            <span className="mr-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
              {t.mfa.on}
            </span>
            {t.mfa.onText(mfa.recoveryCodesLeft)}
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-600">{t.mfa.offText}</p>
            <MfaSetup doneHref="/panel/cuenta" />
          </>
        )}
      </section>
    </div>
  );
}
