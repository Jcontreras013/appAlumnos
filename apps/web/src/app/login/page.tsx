import type { Metadata } from "next";
import { Icon, type IconName } from "@/components/icons";
import { ClearOfflinePages } from "@/components/offline";
import { OidcLoginButtons } from "@/components/oidc-buttons";
import { NEW_TAB_SCRIPT, TabAccount } from "@/components/tab-account";
import { APP_MARK, APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { identity } from "@/lib/identity";
import { oidcMessage } from "@/lib/oidc-messages";
import { currentAccount, openAccounts, scriptNonce } from "@/lib/session";
import { LastSchoolBadge } from "./last-school";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

/** «Buenos días / tardes / noches» con la hora de Honduras. */
function saludo(now = new Date()) {
  const h = Number(
    new Intl.DateTimeFormat("es-HN", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "America/Tegucigalpa",
    }).format(now),
  );
  return h < 12 ? "Buenos días" : h < 18 ? "Buenas tardes" : "Buenas noches";
}

const FUNCIONES: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: "clipboard", title: "Asistencia", text: "Lista en un minuto, aun sin internet." },
  { icon: "grades", title: "Notas", text: "Libreta, boleta y cuadro del SACE." },
  { icon: "book", title: "Aula virtual", text: "Tareas, exámenes y materiales." },
  { icon: "family", title: "Familias", text: "Ven el mismo día cómo va su hijo." },
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [{ expirada, inactiva, oidc, con }, account, open, nonce, external] = await Promise.all([
    searchParams,
    currentAccount(),
    openAccounts(),
    scriptNonce(),
    // Botones de Google o Microsoft: solo los que la instalación configuró (si identity no responde, ninguno).
    identity.oidcProviders().catch(() => ({ providers: [] })),
  ]);
  const oidcError = oidcMessage(oidc, con);
  const hola = saludo();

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
            <h1 className="text-4xl font-semibold leading-tight">Cada centro educativo, al día.</h1>
            <p className="text-lg text-brand-100">
              Maestros, dirección y familias en un solo lugar, desde el aula y el celular.
            </p>
          </div>
          <ul className="grid grid-cols-2 gap-3">
            {FUNCIONES.map((f) => (
              <li key={f.title} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm">
                <span className="mb-3 grid size-10 place-items-center rounded-xl bg-white/15">
                  <Icon name={f.icon} className="size-5" />
                </span>
                <p className="font-semibold">{f.title}</p>
                <p className="text-sm text-brand-100">{f.text}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-brand-100/80">Hecho en Honduras 🇭🇳</p>
      </section>

      {/* Celular: franja de color con el saludo, y el formulario en una tarjeta encima. */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-6 pb-24 pt-10 text-white lg:hidden">
        <Decoracion />
        <div className="relative">
          <Logo />
          <p className="mt-8 text-3xl font-semibold">{hola} 👋</p>
          <p className="mt-1 text-brand-100">{APP_TAGLINE}</p>
        </div>
      </section>

      <section className="relative -mt-16 flex justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:px-8 lg:py-12">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl shadow-slate-900/10 ring-1 ring-slate-200 lg:p-0 lg:shadow-none lg:ring-0">
          <p className="hidden text-sm font-medium text-brand-700 lg:block">{hola} 👋</p>
          <h2 className="text-2xl font-semibold text-slate-900 lg:mt-1">Iniciar sesión</h2>
          <p className="mb-6 mt-1 text-sm text-slate-500">Entra con el usuario que te dio tu centro.</p>
          {account !== 0 && (
            <p className="mb-4 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
              Esta pestaña es para <strong>otra cuenta</strong>. Las demás pestañas siguen abiertas con su
              propia sesión.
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
              Privacidad y datos personales
            </a>
            {" · "}
            <a href="/eliminar-cuenta" className="hover:text-slate-600 hover:underline">
              Eliminar una cuenta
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
