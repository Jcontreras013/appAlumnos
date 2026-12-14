import { ROLE_LABELS } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getSession } from "@/lib/dal";
import { getPanelT } from "@/lib/i18n/server";
import { identity } from "@/lib/identity";
import { accountSettings, type SettingsLink, schoolSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).shell.items.settings };
}

/**
 * Configuración: los ajustes de la cuenta y, en la oficina, los del centro, en tarjetas. Cada tarjeta
 * lleva a la pantalla donde se cambia; así el menú queda corto.
 */
export default async function SettingsPage() {
  const [{ user, school, current }, t] = await Promise.all([getSession(), getPanelT()]);
  // «Entrar con Google o Microsoft» solo si la instalación lo ofrece.
  const { providers } = await identity.oidcProviders().catch(() => ({ providers: [] }));
  const mine = accountSettings(t, user.role, providers.length > 0);
  const centre = schoolSettings(user.role);
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{t.shell.items.settings}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {user.name} · {t.shell.roles[user.role] ?? ROLE_LABELS[user.role]} ·{" "}
          {school?.name ?? current.scopeName}
        </p>
        <p className="mt-1 text-sm text-slate-500">{t.settings.intro}</p>
      </div>
      <section aria-labelledby="ajustes-cuenta" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ajustes-cuenta" className="text-lg font-semibold text-slate-900">
            {t.settings.account}
          </h2>
          <Link href="/panel/cuenta" className="text-sm font-semibold text-brand-700 hover:underline">
            {t.settings.seeAll}
          </Link>
        </div>
        <Cards links={mine} />
      </section>
      {centre.length > 0 && (
        <section aria-labelledby="ajustes-centro" className="space-y-3">
          <h2 id="ajustes-centro" className="text-lg font-semibold text-slate-900">
            {t.settings.school}
          </h2>
          <Cards links={centre} />
        </section>
      )}
    </div>
  );
}

function Cards({ links }: { links: SettingsLink[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {links.map((link) => (
        <li key={link.href}>
          <Link
            href={link.href}
            className="card flex h-full items-start gap-3 p-4 transition hover:border-brand-300 hover:bg-brand-50/40"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
              <Icon name={link.icon} className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">{link.title}</span>
              <span className="mt-0.5 block text-sm text-slate-500">{link.about}</span>
            </span>
            <Icon name="arrow" className="mt-0.5 size-4 text-slate-400" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
