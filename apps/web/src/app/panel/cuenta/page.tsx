import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  formatDay,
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
import { PushToggle } from "@/components/messages/push-toggle";
import { MfaSetup } from "@/components/mfa-setup";
import { NotificationPreferences } from "@/components/notification-preferences";
import { OidcConnectLink, ProviderLogo } from "@/components/oidc-buttons";
import { ThemePicker } from "@/components/theme-toggle";
import { getSession } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { oidcMessage } from "@/lib/oidc-messages";
import { currentAccount } from "@/lib/session";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { unlinkAccountAction } from "../actions";

export const metadata: Metadata = { title: "Mi cuenta" };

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
  const linkError = oidcMessage(query.conectar, query.con);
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
        <h1 className="text-2xl font-semibold text-slate-900">Mi cuenta</h1>
        <p className="mt-1 text-sm text-slate-500">
          {user.name} · {ROLE_LABELS[user.role]} · {current.scopeName}
        </p>
      </div>
      <section className="card space-y-1 p-5 text-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Entras con</p>
        {user.email && <p className="font-medium text-slate-900">{user.email}</p>}
        {user.nationalId && (
          <p className="font-medium tabular-nums text-slate-900">{formatNationalId(user.nationalId)}</p>
        )}
      </section>
      {providers.length > 0 && (
        <section className="card space-y-3 p-5" id="entrar-con">
          <div>
            <h2 className="font-semibold text-slate-900">Entrar con Google o Microsoft</h2>
            <p className="mt-1 text-sm text-slate-500">
              Conecta tu cuenta una vez y desde ahí entra con un botón, sin escribir la contraseña. Tu
              contraseña de CONECTA sigue sirviendo.
            </p>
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
              Listo: la próxima vez toca «Continuar con{" "}
              {OIDC_PROVIDER_LABELS[justLinked as keyof typeof OIDC_PROVIDER_LABELS] ?? "Google"}» en la
              pantalla de entrada.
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
                          ? `${link.email ?? "Conectada"} · desde ${formatDay(todayInHonduras(new Date(link.linkedAt)))}`
                          : "Sin conectar"}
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
                        Quitar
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
      <section className="card space-y-3 p-5">
        <div>
          <h2 className="font-semibold text-slate-900">Apariencia</h2>
          <p className="mt-1 text-sm text-slate-500">
            El modo oscuro cansa menos la vista de noche y gasta menos batería. Se recuerda en este navegador;
            al imprimir siempre sale en claro.
          </p>
        </div>
        <ThemePicker initial={parseTheme(jar.get(THEME_COOKIE)?.value)} />
      </section>
      {prefs && (
        <section className="card space-y-4 p-5" id="avisos">
          <div>
            <h2 className="font-semibold text-slate-900">Avisos al teléfono</h2>
            <p className="mt-1 text-sm text-slate-500">
              Elige qué te avisamos y en qué horario. Los avisos no dicen nombres ni detalles: se pueden leer
              con el teléfono bloqueado.
            </p>
          </div>
          {push && (
            <PushToggle
              publicKey={push.publicKey}
              nativeAvailable={push.nativeAvailable}
              about="de lo que marques abajo"
            />
          )}
          <NotificationPreferences
            topics={noticeTopicsFor(user.role as SchoolRole)}
            initial={prefs}
            family={user.role === "padre"}
          />
        </section>
      )}
      <section className="card p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Cambiar contraseña</h2>
        <ChangePasswordForm />
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold text-slate-900">Verificación en dos pasos</h2>
        {mfa.enabled ? (
          <p className="text-sm text-slate-700">
            <span className="mr-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
              Activada
            </span>
            Al entrar te pedimos el código de la app de tu teléfono. Te quedan{" "}
            <strong>{mfa.recoveryCodesLeft}</strong> códigos de recuperación
            {mfa.recoveryCodesLeft <= 3 &&
              ": si se te acaban y pierdes el teléfono, pide al equipo de la plataforma que la restablezca"}
            .
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              Opcional para tu cargo: además de la contraseña, al entrar te pediremos un código de tu
              teléfono. Así nadie entra a tu cuenta aunque conozca tu contraseña.
            </p>
            <MfaSetup doneHref="/panel/cuenta" />
          </>
        )}
      </section>
    </div>
  );
}
