import {
  brandCssVariables,
  isRegionalRole,
  MESSAGING_ROLES,
  PUSH_ROLES,
  ROLE_LABELS,
  type Role,
} from "@escolar/shared";
import { cookies } from "next/headers";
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
import { PlatformNotices } from "@/components/platform-notices";
import { RememberSchool } from "@/components/remember-school";
import { SchoolLogo } from "@/components/school-logo";
import { SidebarToggle } from "@/components/sidebar-toggle";
import { NEW_TAB_SCRIPT, TabAccount } from "@/components/tab-account";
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
import { SETTINGS_PATHS, settingsSearchItems } from "@/lib/settings";
import { MENU_COOKIE, parseOpenGroups, SIDEBAR_COOKIE } from "@/lib/sidebar";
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
  // Los grupos del menú que cada quien dejó abiertos.
  const openGroups = parseOpenGroups(jar.get(MENU_COOKIE)?.value);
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
  // Los números del menú se piden a la vez (no uno tras otro). Si un servicio no responde, el menú sale
  // igual, sin ese número.
  const count = (wanted: boolean, load: () => Promise<{ count: number }>) =>
    wanted && !gated
      ? load().then(
          (r) => r.count,
          () => 0,
        )
      : Promise.resolve(0);
  const [
    unreadMessages,
    delegation,
    pendingRequests,
    pendingTransfers,
    pendingAdmissions,
    pendingReferrals,
    ownPayments,
    pendingInquiries,
    pendingExcuses,
    unseenAnswers,
    pendingAcks,
    teachesToo,
    platformNotices,
  ] = await Promise.all([
    messaging
      ? identity.unreadMessages(accessToken).then(
          (r) => r.conversations,
          () => 0,
        )
      : 0,
    // Lo que la dirección delegó a los maestros (matrícula, entrega de credenciales): si hay algo, el
    // maestro ve sus alumnos en el menú.
    !gated && is("docente")
      ? academic.enrollmentSettings(accessToken).then(
          (r) => ({ enroll: r.teachersEnroll, access: r.teachersGiveAccess }),
          () => ({ enroll: false, access: false }),
        )
      : { enroll: false, access: false },
    // Solicitudes de la secretaría de antes del cambio que esperan a la dirección.
    count(is("admin"), () => academic.pendingChangeRequests(accessToken)),
    // Alumnos que otros centros trasladaron aquí y esperan que la oficina los reciba.
    count(is("admin", "secretaria"), () => academic.pendingTransfers(accessToken)),
    // Solicitudes de admisión nuevas que nadie ha abierto.
    count(is("admin", "secretaria"), () => academic.pendingAdmissions(accessToken)),
    // Derivaciones que esperan a psicología.
    !gated && is("psicologia")
      ? academic.counselingSummary(accessToken).then(
          (r) => r.pendingReferrals,
          () => 0,
        )
      : 0,
    // El alumno que responde por sí mismo ve «Mis pagos» (a los demás, los pagos los ve su familia).
    !gated && is("estudiante")
      ? academic.myAccount(accessToken).then(
          (r) => Boolean(r),
          () => false,
        )
      : false,
    // Consultas de familias que esperan la respuesta del personal.
    count(is("docente", "admin", "coordinador"), () => academic.pendingInquiries(accessToken)),
    // Justificaciones de faltas que esperan revisión (al maestro, las de sus secciones).
    count(is("docente", "admin", "coordinador", "secretaria"), () => academic.pendingExcuses(accessToken)),
    // A la familia: respuestas que no ha visto y avisos que piden «Enterado».
    count(is("padre"), () => academic.unseenInquiryAnswers(accessToken)),
    count(is("padre"), () => academic.pendingAcks(accessToken)),
    // En escuelas pequeñas la directora (o la coordinación) también da clases: solo entonces ve «Mis clases».
    !gated && is("admin", "coordinador")
      ? academic.myAssignments(accessToken).then(
          (r) => r.length > 0,
          () => false,
        )
      : false,
    // Avisos del equipo de CONECTA (Jc-System) a los colegios. No al equipo ni en modo soporte.
    !gated && !support && !is("superadmin") ? identity.myPlatformNotices(accessToken).catch(() => []) : [],
  ]);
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
    items.push({ href: "/panel/derivaciones", label: "Derivar a psicología" });
  } else if (is("psicologia")) {
    items.push({ href: "/panel/psicologia", label: "Psicología", badge: pendingReferrals });
    items.push({ href: "/panel/enfermeria", label: "Fichas de salud" });
  } else {
    items.push({ href: "/panel", label: "Inicio" });
  }
  if (messaging) items.push({ href: "/panel/mensajes", label: nav.messages, unreadBadge: true });
  if (is("superadmin")) {
    items.push({ href: "/panel/colegios", label: "Centros educativos" });
    items.push({ href: "/panel/cobros", label: "Cobros a colegios" });
    items.push({ href: "/panel/avisos-colegios", label: "Avisos a colegios" });
    items.push({ href: "/panel/departamentos", label: "Departamentos" });
  }
  // El menú se arma por tareas, con el nombre de lo que cada quien hace (no por módulos). Cada grupo se
  // abre y se cierra; los que tienen algo pendiente salen abiertos. El número va en la opción exacta.
  const add = (group: string, href: NavItem["href"], label: string, badge?: number) =>
    items.push({ href, label, group, badge });
  const office = is("admin", "coordinador", "secretaria");
  if (is("docente")) {
    // El maestro: lo de dar clase y lo de sus alumnos.
    add("Mis clases", "/panel/cuaderno", "Asistencia y notas");
    add("Mis clases", "/panel/aula", "Aula virtual");
    add("Mis clases", "/panel/planificacion", "Planificación");
    add("Mis clases", "/panel/horario", "Horario");
    add("Mis clases", "/panel/chats", "Chats");
    if (delegation.enroll || delegation.access)
      add(
        "Mis alumnos",
        "/panel/alumnos",
        delegation.enroll && delegation.access
          ? "Matrícula y credenciales"
          : delegation.enroll
            ? "Matrícula"
            : "Credenciales",
      );
    add("Mis alumnos", "/panel/justificaciones", "Justificaciones", pendingExcuses);
    add("Mis alumnos", "/panel/consultas", "Consultas de familias", pendingInquiries);
    add("Mis alumnos", "/panel/conducta", "Conducta");
    add("Mis alumnos", "/panel/observaciones", "Observaciones de boleta");
    add("Mis alumnos", "/panel/derivaciones", "Derivar a psicología");
  }
  // Pagos es lo que más usa la oficina: queda suelto, siempre a la vista.
  if (is("admin", "secretaria")) items.push({ href: "/panel/pagos", label: "Pagos" });
  if (office) {
    add("Alumnos", "/panel/alumnos", "Alumnos y familias");
    if (is("admin", "secretaria")) {
      add("Alumnos", "/panel/admisiones", "Admisiones", pendingAdmissions);
      add("Alumnos", "/panel/traslados", "Traslados", pendingTransfers);
    }
    add("Asistencia y conducta", "/panel/seguimiento", "Seguimiento del centro");
    add("Asistencia y conducta", "/panel/justificaciones", "Justificaciones", pendingExcuses);
    add("Asistencia y conducta", "/panel/conducta", "Conducta");
    add("Asistencia y conducta", "/panel/enfermeria", "Enfermería");
    if (is("secretaria")) add("Asistencia y conducta", "/panel/derivaciones", "Derivar a psicología");
    else add("Asistencia y conducta", "/panel/psicologia", "Psicología");
    add("Clases y horario", "/panel/horario", "Horario");
    add("Clases y horario", "/panel/estructura", "Grados, materias y maestros");
    add("Clases y horario", "/panel/planificacion", "Planificación");
    add("Clases y horario", "/panel/observaciones", "Observaciones de boleta");
    add("Clases y horario", "/panel/aula", "Aula virtual");
    // La dirección y la coordinación leen y moderan los chats de todas las clases.
    if (is("admin", "coordinador")) add("Clases y horario", "/panel/chats", "Chats de clase");
    if (is("admin", "secretaria")) add("Personal", "/panel/usuarios", "Personal y usuarios");
    add("Personal", "/panel/licencias", "Licencias y sustitutos");
    if (teachesToo) add("Mis clases", "/panel/cuaderno", "Asistencia y notas");
  }
  if (office || is("docente")) {
    const docs = "Avisos y documentos";
    add(docs, "/panel/avisos", "Avisos");
    if (is("admin", "coordinador")) add(docs, "/panel/consultas", "Consultas de familias", pendingInquiries);
    add(docs, "/panel/calendario", "Calendario escolar");
    add(docs, "/panel/documentos", "Documentos");
    add(docs, "/panel/biblioteca", "Biblioteca");
    // La secretaría ya crea grados, materias, clases y licencias directamente. «Solicitudes» queda solo
    // mientras la dirección tenga alguna pendiente de antes de ese cambio.
    if (is("admin") && pendingRequests > 0) add(docs, "/panel/solicitudes", "Solicitudes", pendingRequests);
  }
  // Los ajustes de la cuenta y del centro (datos del centro, año lectivo, pagos, facturación, bitácora,
  // cierre del año…) viven en una sola pantalla: el menú queda corto.
  items.push({ href: "/panel/configuracion", label: nav.settings, also: SETTINGS_PATHS });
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
        className="group/panel min-h-dvh md:grid md:grid-cols-[17rem_1fr] md:data-[barra=oculta]:grid-cols-1 print:block"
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
        <aside className="hidden border-r border-slate-200 bg-white dark:border-[#fff]/10 dark:bg-[#0a1022]/45 dark:backdrop-blur-xl md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:group-data-[barra=oculta]/panel:hidden print:hidden">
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
              openGroups={openGroups}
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
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md dark:border-[#fff]/10 dark:bg-[#0a1022]/60 dark:backdrop-blur-xl py-3 sm:px-8 md:static print:hidden">
            <div className="flex min-w-0 items-center gap-3">
              {!gated && <SidebarToggle hidden={sidebarHidden} />}
              {!gated && (
                <MobileMenu
                  items={items}
                  upcoming={upcoming}
                  unreadMessages={unreadMessages}
                  openGroups={openGroups}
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
                  items={[...items, ...settingsSearchItems(t, user.role)]}
                  people={is("admin", "secretaria", "coordinador", "docente")}
                  staff={is("admin", "secretaria")}
                  studentPage={
                    is("docente") && !delegation.enroll && !delegation.access ? "asistencia" : "ficha"
                  }
                />
              )}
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
              !gated && bottom.length ? "pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-8" : ""
            }`}
          >
            {!gated && <BiometricOffer />}
            <PlatformNotices notices={platformNotices} />
            {unlicensed ? (
              <div className="max-w-2xl space-y-4" role="alert">
                <h1 className="titulo-pagina">Esta instalación no tiene una licencia válida</h1>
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
                  <h1 className="titulo-pagina">{t.shell.welcome(user.name.split(" ")[0] ?? "")}</h1>
                  <p className="mt-1 max-w-xl text-sm text-slate-500">{t.shell.temporaryText}</p>
                </div>
                <div className="card p-5">
                  <ChangePasswordForm temporary />
                </div>
              </div>
            ) : mfa.setupRequired ? (
              <div className="space-y-4">
                <div>
                  <h1 className="titulo-pagina">Activa la verificación en dos pasos</h1>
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
