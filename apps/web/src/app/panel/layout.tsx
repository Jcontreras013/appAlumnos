import {
  brandCssVariables,
  isRegionalRole,
  MESSAGING_ROLES,
  PUSH_ROLES,
  ROLE_LABELS,
  type Role,
} from "@escolar/shared";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { AnotherAccountButton } from "@/components/another-account";
import { BiometricOffer } from "@/components/biometric-offer";
import { BottomNav } from "@/components/bottom-nav";
import { ChangePasswordForm } from "@/components/change-password-form";
import { GlobalSearch } from "@/components/global-search";
import { IdleLogout } from "@/components/idle-logout";
import { LogoutButton } from "@/components/logout-button";
import { MfaSetup } from "@/components/mfa-setup";
import { MobileMenu } from "@/components/mobile-menu";
import { NativeAppBridge } from "@/components/native-app-bridge";
import { Nav, type NavItem } from "@/components/nav";
import { OfflineAgent } from "@/components/offline";
import { RememberSchool } from "@/components/remember-school";
import { SchoolLogo } from "@/components/school-logo";
import { SidebarToggle } from "@/components/sidebar-toggle";
import { NEW_TAB_SCRIPT, TabAccount } from "@/components/tab-account";
import { ThemeToggle } from "@/components/theme-toggle";
import { Toaster } from "@/components/toaster";
import { academic } from "@/lib/academic";
import { APP_MARK, APP_NAME } from "@/lib/brand";
import { getSession } from "@/lib/dal";
import { LocaleProvider } from "@/lib/i18n/client";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";
import { identity } from "@/lib/identity";
import { currentLicense } from "@/lib/license";
import { MODULES } from "@/lib/modules";
import { currentAccount, openAccounts, scriptNonce } from "@/lib/session";
import { idleMinutes } from "@/lib/session-cookies";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { endSupportAction, logoutAction, switchMembershipAction } from "./actions";

/** Hora en Honduras (el final del modo soporte). */
const SUPPORT_TIME = new Intl.DateTimeFormat("es-HN", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Tegucigalpa",
});

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const [
    { user, school, current, memberships, mfa, support, accessToken },
    license,
    jar,
    account,
    open,
    nonce,
  ] = await Promise.all([
    getSession(),
    currentLicense(),
    cookies(),
    currentAccount(),
    openAccounts(),
    scriptNonce(),
  ]);
  // Familias y alumnos ven el panel en el idioma que eligieron; el personal, en español.
  const [locale, t] = await Promise.all([getPanelLocale(), getPanelT()]);
  const roleLabel = (role: Role) => t.shell.roles[role] ?? ROLE_LABELS[role];
  const nav = t.shell.items;
  // En la computadora la barra lateral se puede esconder (se recuerda en el navegador).
  const sidebarHidden = jar.get(SIDEBAR_COOKIE)?.value === "oculta";
  // Claro, oscuro o como el teléfono (globals.css pinta según data-tema).
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  // Una copia vendida sin licencia válida no muestra el panel.
  const unlicensed = license.state === "invalida";
  // Antes de usar el panel: cambiar la contraseña temporal y, en los cargos que lo exigen, activar
  // la verificación en dos pasos.
  const gated = unlicensed || user.mustChangePassword || mfa.setupRequired;

  const is = (...roles: Role[]) => roles.includes(user.role);
  // En modo soporte no hay mensajes: nadie recibe mensajes personales a nombre de la dirección.
  const messaging = !gated && !support && is(...MESSAGING_ROLES);
  // Si el servicio no responde, el menú sale igual (sin contador).
  const unreadMessages = messaging
    ? ((await identity.unreadMessages(accessToken).catch(() => null))?.conversations ?? 0)
    : 0;
  // Si la dirección activó la matrícula por maestros, el maestro ve «Matrícula» en el menú.
  const teachersEnroll =
    !gated && is("docente")
      ? ((await academic.enrollmentSettings(accessToken).catch(() => null))?.teachersEnroll ?? false)
      : false;
  // Solicitudes de la secretaría que esperan a la dirección (número en el menú).
  const pendingRequests =
    !gated && is("admin")
      ? ((await academic.pendingChangeRequests(accessToken).catch(() => null))?.count ?? 0)
      : 0;
  // Alumnos que otros centros trasladaron aquí y esperan que la oficina los reciba (número en el menú).
  const pendingTransfers =
    !gated && is("admin", "secretaria")
      ? ((await academic.pendingTransfers(accessToken).catch(() => null))?.count ?? 0)
      : 0;
  // Solicitudes de admisión nuevas que nadie ha abierto (número en el menú).
  const pendingAdmissions =
    !gated && is("admin", "secretaria")
      ? ((await academic.pendingAdmissions(accessToken).catch(() => null))?.count ?? 0)
      : 0;
  // Derivaciones que esperan a psicología (número en el menú).
  const pendingReferrals =
    !gated && is("psicologia")
      ? ((await academic.counselingSummary(accessToken).catch(() => null))?.pendingReferrals ?? 0)
      : 0;
  // El alumno que responde por sí mismo ve «Mis pagos» (a los demás, los pagos los ve su familia).
  const ownPayments =
    !gated && is("estudiante") ? Boolean(await academic.myAccount(accessToken).catch(() => null)) : false;
  // Consultas de familias: al personal, las que esperan su respuesta; a la familia, las respuestas que
  // no ha visto y los avisos que piden «Enterado».
  const pendingInquiries =
    !gated && is("docente", "admin", "coordinador")
      ? ((await academic.pendingInquiries(accessToken).catch(() => null))?.count ?? 0)
      : 0;
  // Justificaciones de faltas que esperan revisión (al maestro, las de sus secciones).
  const pendingExcuses =
    !gated && is("docente", "admin", "coordinador", "secretaria")
      ? ((await academic.pendingExcuses(accessToken).catch(() => null))?.count ?? 0)
      : 0;
  const [unseenAnswers, pendingAcks] =
    !gated && is("padre")
      ? await Promise.all([
          academic.unseenInquiryAnswers(accessToken).then(
            (r) => r.count,
            () => 0,
          ),
          academic.pendingAcks(accessToken).then(
            (r) => r.count,
            () => 0,
          ),
        ])
      : [0, 0];
  const items: NavItem[] = [];
  if (isRegionalRole(user.role)) {
    items.push({ href: "/panel/region", label: "Tablero de centros" });
    items.push({ href: "/panel/region/indicadores", label: "Indicadores del piloto" });
  } else if (is("padre")) {
    items.push({ href: "/panel/familia", label: nav.myChildren, badge: pendingAcks });
    items.push({ href: "/panel/consultas", label: nav.inquiries, badge: unseenAnswers });
    items.push({ href: "/panel/aula", label: nav.classes });
    items.push({ href: "/panel/pagos/familia", label: nav.payments });
    items.push({ href: "/panel/biblioteca", label: nav.library });
  } else if (is("estudiante")) {
    items.push({ href: "/panel/aula", label: nav.myClasses });
    items.push({ href: "/panel/chats", label: nav.chats });
    items.push({ href: "/panel/mis-notas", label: nav.myGrades });
    if (ownPayments) items.push({ href: "/panel/pagos/mis-pagos", label: nav.myPayments });
    items.push({ href: "/panel/biblioteca", label: nav.library });
  } else if (is("enfermeria")) {
    items.push({ href: "/panel/enfermeria", label: "Enfermería" });
  } else if (is("psicologia")) {
    items.push({ href: "/panel/psicologia", label: "Psicología", badge: pendingReferrals });
    items.push({ href: "/panel/enfermeria", label: "Fichas de salud" });
  } else {
    items.push({ href: "/panel", label: "Inicio" });
  }
  if (messaging) items.push({ href: "/panel/mensajes", label: nav.messages, unreadBadge: true });
  if (is("superadmin")) {
    items.push({ href: "/panel/colegios", label: "Centros educativos" });
    items.push({ href: "/panel/departamentos", label: "Departamentos" });
  }
  // Agrupado por tema para que cada cosa se encuentre sin adivinar. En escuelas pequeñas la
  // directora también da clases: también tiene su cuaderno de asistencia y notas.
  const add = (group: string, href: NavItem["href"], label: string) => items.push({ href, label, group });
  if (is("docente", "admin", "coordinador")) add("Mis clases", "/panel/cuaderno", "Asistencia y notas");
  if (is("docente", "admin", "coordinador", "secretaria")) {
    add("Mis clases", "/panel/aula", "Aula virtual");
    if (!is("secretaria")) add("Mis clases", "/panel/chats", "Chats");
    if (!is("secretaria"))
      items.push({
        href: "/panel/consultas",
        label: "Consultas de familias",
        group: "Mis clases",
        badge: pendingInquiries,
      });
    add("Mis clases", "/panel/planificacion", "Planificación");
  }
  if (is("docente", "admin", "coordinador", "secretaria"))
    items.push({
      href: "/panel/justificaciones",
      label: "Justificaciones",
      group: "Mis clases",
      badge: pendingExcuses,
    });
  if (is("admin", "coordinador", "secretaria", "docente"))
    add("Mis clases", "/panel/observaciones", "Observaciones");
  if (is("admin", "coordinador", "secretaria", "docente")) {
    add("Mis clases", "/panel/horario", "Horario");
    add("Mis clases", "/panel/conducta", "Conducta");
  }
  if (is("admin", "secretaria", "coordinador")) add("Alumnos", "/panel/alumnos", "Alumnos y familias");
  if (teachersEnroll) add("Alumnos", "/panel/alumnos", "Matrícula");
  if (is("admin", "secretaria"))
    items.push({
      href: "/panel/admisiones",
      label: "Admisiones",
      group: "Alumnos",
      badge: pendingAdmissions,
    });
  if (is("admin", "secretaria")) add("Alumnos", "/panel/pagos", "Pagos");
  if (is("admin", "secretaria"))
    items.push({ href: "/panel/traslados", label: "Traslados", group: "Alumnos", badge: pendingTransfers });
  if (is("admin", "coordinador", "secretaria"))
    add("Alumnos", "/panel/seguimiento", "Seguimiento del centro");
  if (is("admin", "coordinador", "secretaria")) add("Alumnos", "/panel/enfermeria", "Enfermería");
  if (is("admin", "coordinador")) add("Alumnos", "/panel/psicologia", "Psicología");
  if (is("docente")) add("Mis clases", "/panel/derivaciones", "Derivar a psicología");
  if (is("secretaria", "enfermeria")) add("Alumnos", "/panel/derivaciones", "Derivar a psicología");
  if (is("admin", "coordinador", "secretaria")) add("Personal", "/panel/licencias", "Licencias y sustitutos");
  if (is("admin")) add("Personal", "/panel/usuarios", "Personal y usuarios");
  if (is("admin", "coordinador", "secretaria", "docente")) {
    add("El centro", "/panel/avisos", "Avisos");
    add("El centro", "/panel/calendario", "Calendario escolar");
    add("El centro", "/panel/documentos", "Documentos");
    add("El centro", "/panel/biblioteca", "Biblioteca");
  }
  if (is("admin"))
    items.push({
      href: "/panel/solicitudes",
      label: "Solicitudes",
      group: "El centro",
      badge: pendingRequests,
    });
  if (is("secretaria")) add("El centro", "/panel/solicitudes", "Mis solicitudes");
  if (is("admin", "coordinador", "secretaria")) {
    add("El centro", "/panel/estructura", "Año, grados y materias");
    add("El centro", "/panel/exportar", "Exportar datos");
  }
  if (is("admin")) {
    add("El centro", "/panel/cierre", "Cierre del año");
    add("El centro", "/panel/bitacora", "Bitácora");
    add("El centro", "/panel/colegio", "Datos del centro");
  }
  items.push({ href: "/panel/ayuda", label: nav.help });
  // La barra de abajo del celular: lo que cada rol más usa (el resto, en «Más»).
  const BOTTOM: Partial<Record<Role, string[]>> = {
    padre: ["/panel/familia", "/panel/consultas", "/panel/aula", "/panel/pagos/familia"],
    estudiante: [
      "/panel/aula",
      "/panel/mis-notas",
      "/panel/chats",
      "/panel/pagos/mis-pagos",
      "/panel/biblioteca",
    ],
    docente: ["/panel", "/panel/cuaderno", "/panel/aula", "/panel/mensajes"],
    admin: ["/panel", "/panel/alumnos", "/panel/pagos", "/panel/mensajes"],
    secretaria: ["/panel", "/panel/alumnos", "/panel/pagos", "/panel/mensajes"],
    coordinador: ["/panel", "/panel/planificacion", "/panel/seguimiento", "/panel/cuaderno"],
    enfermeria: ["/panel/enfermeria", "/panel/derivaciones", "/panel/ayuda"],
    psicologia: ["/panel/psicologia", "/panel/enfermeria", "/panel/ayuda"],
  };
  const bottom = (BOTTOM[user.role] ?? [])
    .map((href) => items.find((i) => i.href === href))
    .filter((i): i is NavItem => Boolean(i))
    .slice(0, 4);
  const upcoming = MODULES.filter((m) => !m.href && m.roles.includes(user.role)).map((m) => ({
    label: m.label,
    phase: m.phase,
  }));
  const others = memberships.filter((m) => m.id !== current.id);

  return (
    <LocaleProvider locale={locale}>
      <div
        id="panel-raiz"
        data-barra={sidebarHidden && !gated ? "oculta" : "visible"}
        data-tema={theme}
        className="group/panel min-h-dvh md:grid md:grid-cols-[15rem_1fr] md:data-[barra=oculta]:grid-cols-1 print:block"
      >
        {/* El color del colegio: valores de una lista cerrada (BRAND_COLORS), nunca texto libre. */}
        {school?.brandColor && <style>{`:root{${brandCssVariables(school.brandColor)}}`}</style>}
        <OfflineAgent owner={current.id} />
        <Toaster />
        {/* Cada pestaña con su propia sesión: una pestaña nueva con la dirección escrita va a la pantalla
          de entrada (el script la esconde antes de pintarse). */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: texto fijo del propio código, con nonce. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: NEW_TAB_SCRIPT }} />
        <TabAccount rendered={account} open={open} />
        {/* Todos manejan datos de alumnos: la sesión se cierra si queda sin usar (también lo cuida el proxy). */}
        <IdleLogout minutes={idleMinutes()} />
        {/* La próxima pantalla de inicio de sesión saluda con el nombre y el escudo del colegio. */}
        {school && (
          <RememberSchool
            school={{
              id: school.id,
              name: school.name,
              logoVersion: school.logoVersion ?? null,
              brandColor: school.brandColor ?? null,
            }}
          />
        )}
        <NativeAppBridge notify={!gated && is(...PUSH_ROLES)} />
        {/* En el celular la barra va escondida (botón ☰ del encabezado); en la computadora se ve, y el botón
          del encabezado la esconde o la muestra. */}
        <aside className="hidden border-r border-slate-200 bg-white md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:group-data-[barra=oculta]/panel:hidden print:hidden">
          <div className="mx-4 mb-4 mt-6 flex items-center gap-2 px-1 font-semibold md:mb-8">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm text-white">
              {APP_MARK}
            </span>
            <span className="truncate">{APP_NAME}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <Nav
              items={gated ? [] : items}
              upcoming={gated ? [] : upcoming}
              unreadMessages={unreadMessages}
            />
          </div>
          {/* Al fondo de la barra, siempre a la vista aunque el menú sea largo. */}
          <div className="border-t border-slate-200 px-4 py-4">
            <p className="truncate px-1 text-sm font-medium text-slate-900">{user.name}</p>
            <p className="mb-3 truncate px-1 text-xs text-slate-500">{roleLabel(user.role)}</p>
            <div className="space-y-2">
              <LogoutButton action={logoutAction} block />
              {!gated && <AnotherAccountButton block />}
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-8 md:static print:hidden">
            <div className="flex min-w-0 items-center gap-3">
              {!gated && <SidebarToggle hidden={sidebarHidden} />}
              {!gated && (
                <MobileMenu
                  items={items}
                  upcoming={upcoming}
                  unreadMessages={unreadMessages}
                  brand={
                    <div className="flex items-center gap-2 font-semibold">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm text-white">
                        {APP_MARK}
                      </span>
                      <span className="truncate">{APP_NAME}</span>
                    </div>
                  }
                  who={
                    <>
                      <p className="truncate font-medium text-slate-900">{user.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {roleLabel(user.role)} · {school?.name ?? current.scopeName}
                      </p>
                    </>
                  }
                  footer={
                    <>
                      <Link
                        href="/panel/cuenta"
                        className="text-sm font-medium text-slate-600 hover:text-slate-900"
                      >
                        {t.shell.myAccount}
                      </Link>
                      <LogoutButton action={logoutAction} />
                      <AnotherAccountButton />
                    </>
                  }
                />
              )}
              {school ? (
                <SchoolLogo school={school} className="size-10" />
              ) : (
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-xs font-bold text-brand-700"
                  aria-hidden="true"
                >
                  {current.scopeType === "departamento"
                    ? "DD"
                    : current.scopeType === "distrito"
                      ? "DT"
                      : APP_MARK}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {school?.name ?? current.scopeName}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {user.name} · {roleLabel(user.role)}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {!gated && (
                <GlobalSearch
                  items={items}
                  people={is("admin", "secretaria", "coordinador", "docente")}
                  staff={is("admin")}
                  studentPage={is("docente") && !teachersEnroll ? "asistencia" : "ficha"}
                />
              )}
              <ThemeToggle initial={theme} />
              {others.length > 0 && (
                // Una maestra en dos escuelas cambia de centro aquí, sin volver a iniciar sesión.
                <details className="relative">
                  <summary className="btn-secondary cursor-pointer list-none px-3 py-1.5">
                    {t.shell.switchSchool}
                  </summary>
                  <div className="absolute right-0 z-10 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                    {others.map((m) => (
                      <form key={m.id} action={switchMembershipAction}>
                        <input type="hidden" name="membershipId" value={m.id} />
                        <button
                          type="submit"
                          className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"
                        >
                          <span className="block font-medium text-slate-900">{m.scopeName}</span>
                          <span className="block text-xs text-slate-500">{roleLabel(m.role)}</span>
                        </button>
                      </form>
                    ))}
                  </div>
                </details>
              )}
              <Link
                href="/panel/cuenta"
                className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:block"
              >
                {t.shell.myAccount}
              </Link>
              {/* «Cerrar sesión» vive al fondo de la barra lateral (y del menú ☰ en el celular). Aquí solo en el
                celular antes de poder usar el panel, cuando todavía no hay menú ☰. */}
              {gated && (
                <div className="md:hidden">
                  <LogoutButton action={logoutAction} />
                </div>
              )}
            </div>
          </header>
          {support && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-8 print:hidden"
            >
              <p>
                <span className="font-semibold">Modo soporte en {current.scopeName}.</span> Todo lo que hagas
                queda en su bitácora con tu nombre. Termina a las{" "}
                {/* La hora ya termina en «p. m.»: sin otro punto. */}
                {SUPPORT_TIME.format(new Date(support.until))}
              </p>
              <form action={endSupportAction}>
                <button
                  type="submit"
                  className="rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Salir del modo soporte
                </button>
              </form>
            </div>
          )}
          <main
            className={`mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 print:max-w-none print:p-0 ${
              !gated && bottom.length ? "pb-28 md:pb-8" : ""
            }`}
          >
            {!gated && <BiometricOffer />}
            {unlicensed ? (
              <div className="max-w-2xl space-y-4" role="alert">
                <h1 className="text-2xl font-semibold text-slate-900">
                  Esta instalación no tiene una licencia válida
                </h1>
                <p className="text-sm text-slate-600">
                  {APP_NAME} no puede usarse hasta que la licencia esté al día. Los datos del centro están
                  guardados y no se pierde nada.
                </p>
                <div className="card space-y-2 p-5 text-sm">
                  <p className="font-medium text-slate-900">Motivo</p>
                  <p className="text-slate-600">{license.reason}</p>
                  <p className="pt-2 text-slate-500">
                    Si compraste la licencia, revisa que la clave esté bien escrita en la configuración del
                    servidor o escribe a quien te vendió {APP_NAME}.
                  </p>
                </div>
              </div>
            ) : user.mustChangePassword ? (
              // Entró con la contraseña temporal que le dio el centro: primero la cambia.
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900">
                    {t.shell.welcome(user.name.split(" ")[0] ?? "")}
                  </h1>
                  <p className="mt-1 max-w-xl text-sm text-slate-500">{t.shell.temporaryText}</p>
                </div>
                <div className="card p-5">
                  <ChangePasswordForm temporary />
                </div>
              </div>
            ) : mfa.setupRequired ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900">
                    Activa la verificación en dos pasos
                  </h1>
                  <p className="mt-1 max-w-2xl text-sm text-slate-500">
                    Tu cuenta ve los datos de muchos centros. Para protegerla, además de la contraseña te
                    pediremos un código de tu teléfono al entrar. Toma un par de minutos y se hace una sola
                    vez.
                  </p>
                </div>
                <div className="card p-5">
                  <MfaSetup />
                </div>
              </div>
            ) : (
              children
            )}
          </main>
          {!gated && bottom.length > 0 && <BottomNav items={bottom} unreadMessages={unreadMessages} />}
        </div>
      </div>
    </LocaleProvider>
  );
}
