import {
  type CoverageDto,
  formatLempiras,
  isRegionalRole,
  monthLabel,
  type PlanBoardDto,
  ROLE_LABELS,
  type SchoolFollowUpDto,
  type TeacherTodayDto,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { FamilyActions } from "@/components/family-actions";
import { type BannerAction, type BannerChip, type BannerTone, todayLabel } from "@/components/home-banner";
import { Icon, type IconName } from "@/components/icons";
import { ProgressRing } from "@/components/progress-ring";
import { AttendanceHeatmap, PulseRings, TeacherProgress } from "@/components/school-pulse";
import { SetupChecklist, setupSteps } from "@/components/setup-checklist";
import { TeacherNow, TeacherTimeline } from "@/components/teacher-day";
import {
  CardHead,
  CountBadge,
  colorVars,
  Hero,
  HeroEyebrow,
  HeroText,
  HeroTitle,
  HomeHello,
  Initials,
  Mosaic,
  MosaicGrid,
  mosaicOf,
  VivoButton,
  VivoCard,
  VivoRow,
} from "@/components/vivo";
import { academic } from "@/lib/academic";
import { minutesNow } from "@/lib/class-time";
import { getSession } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { SETUP_COOKIE } from "@/lib/session-cookies";
import { healthOf } from "./colegios/platform";

export const metadata: Metadata = { title: "Inicio" };

/**
 * Inicio: lo que cada quien tiene que hacer hoy, según su cargo. La secretaría, una lista de lo que
 * tiene que resolver (admisiones, justificaciones, traslados, maestros ausentes, cobros vencidos,
 * asistencia). La dirección y la coordinación, los indicadores del centro y lo que espera su respuesta.
 * El maestro, sus clases de hoy, la planificación de la semana y lo que tiene por calificar.
 */
export default async function PanelHome() {
  const { user, accessToken, mfa, school, current } = await getSession();
  // Las direcciones departamental y distrital empiezan en su tablero de centros.
  // Mientras falte activar la verificación en dos pasos, el panel (el layout) la pide aquí.
  if (isRegionalRole(user.role) && !mfa.setupRequired) redirect("/panel/region");
  // Las familias van directo a ver a sus hijos.
  if (user.role === "padre" && !user.mustChangePassword) redirect("/panel/familia");
  // Los alumnos, a su aula virtual.
  if (user.role === "estudiante" && !user.mustChangePassword) redirect("/panel/aula");
  // Enfermería y psicología, a su trabajo del día.
  if (user.role === "enfermeria" && !user.mustChangePassword) redirect("/panel/enfermeria");
  if (user.role === "psicologia" && !user.mustChangePassword) redirect("/panel/psicologia");
  // Arriba, como en los demás inicios: el saludo y la tarjeta azul marino con lo que pide atención hoy
  // y los accesos directos de su cargo (el primero, en el color del colegio).
  const banner = (summary: SummaryChip[]) => (
    <>
      <HomeHello
        date={todayLabel()}
        title={`¡Hola, ${user.name.split(" ")[0] ?? ""}! 👋`}
        avatar={<Initials name={user.name} />}
      />
      <OfficeHero
        eyebrow={`${ROLE_LABELS[user.role]} · ${school?.name ?? current.scopeName}`}
        summary={summary}
        actions={quickActions(user.role)}
      />
    </>
  );

  if (user.role === "superadmin") {
    const [schools, billing, usage, signals] = await Promise.all([
      identity.listSchools(accessToken),
      // Si academic no responde, Inicio sale igual, sin la tarjeta de cobros.
      academic.platformBilling(accessToken).catch(() => null),
      identity.platformUsage(accessToken).catch(() => null),
      academic.platformSchoolSignals(accessToken).catch(() => null),
    ]);
    const active = schools.filter((s) => s.active).length;
    // Los colegios activos que no usan CONECTA o deben meses (el mismo semáforo de la lista de centros).
    const now = new Date();
    const health =
      usage && signals
        ? schools
            .filter((s) => s.active)
            .map((s) =>
              healthOf(
                s,
                usage.find((u) => u.schoolId === s.id),
                signals.find((x) => x.schoolId === s.id),
                billing?.schools.find((b) => b.schoolId === s.id)?.owedMonths ?? 0,
                now,
              ),
            )
        : null;
    const atRisk = health?.filter((h) => h.level === "riesgo").length ?? 0;
    const toReview = health?.filter((h) => h.level === "atencion").length ?? 0;
    const healthTile: TileData[] = health
      ? [
          {
            icon: "chart",
            title: "Colegios en riesgo",
            value: String(atRisk),
            detail:
              atRisk + toReview === 0
                ? "Todos usan CONECTA y están al día"
                : `${toReview} más para revisar: no entran, no toman asistencia o deben meses`,
            tone: atRisk > 0 ? "bad" : toReview > 0 ? "warn" : "ok",
            href: "/panel/colegios",
            action: "Ver la salud de cada colegio",
          },
        ]
      : [];
    const billingTile: TileData[] = billing
      ? [
          billing.totals.charges === 0
            ? {
                icon: "wallet",
                title: `Cobros de ${monthLabel(billing.period)}`,
                value: "Sin registrar",
                detail: `Estimado ${formatLempiras(billing.totals.estimatedCents)} con la matrícula de hoy`,
                tone: "warn",
                href: "/panel/cobros",
                action: "Registrar el mes",
              }
            : {
                icon: "wallet",
                title: `Pendiente de ${monthLabel(billing.period)}`,
                value: formatLempiras(billing.totals.pendingCents),
                detail: `Pagado ${formatLempiras(billing.totals.paidCents)} de ${formatLempiras(billing.totals.chargedCents)}`,
                tone: billing.totals.pendingCents > 0 ? "warn" : "ok",
                href: "/panel/cobros",
                action: "Ver los cobros",
                progress: billing.totals.chargedCents
                  ? billing.totals.paidCents / billing.totals.chargedCents
                  : undefined,
              },
        ]
      : [];
    return (
      <div className="space-y-4">
        {banner([{ text: `${active} ${active === 1 ? "centro activo" : "centros activos"}`, tone: "ok" }])}
        <TileGrid
          tiles={[
            ...healthTile,
            ...billingTile,
            {
              icon: "building",
              title: "Centros activos",
              value: String(active),
              tone: "ok",
              href: "/panel/colegios",
              action: "Ver los centros",
            },
            {
              icon: "building",
              title: "Centros desactivados",
              value: String(schools.length - active),
              tone: "none",
              href: "/panel/colegios",
              action: "Ver los centros",
            },
          ]}
        />
      </div>
    );
  }

  const role = user.role;
  const office = role === "admin" || role === "coordinador" || role === "secretaria";
  const secretary = role === "secretaria";
  const teaches = role === "docente" || role === "admin" || role === "coordinador";
  // Admisiones, traslados y cobros los lleva la oficina de la dirección y la secretaría.
  const admits = role === "admin" || role === "secretaria";
  // La lista «Para empezar» (solo la dirección), hasta que esté completa o la oculte.
  const showSetup = role === "admin" && !(await cookies()).get(SETUP_COOKIE);
  // Lo que espera a alguien: si un servicio no responde, esa fila no sale (cuenta 0).
  const count = (wanted: boolean, load: () => Promise<{ count: number }>) =>
    wanted
      ? load().then(
          (r) => r.count,
          () => 0,
        )
      : Promise.resolve(0);
  const [
    follow,
    board,
    requests,
    balances,
    today,
    myPlans,
    setup,
    coverage,
    admissions,
    transfers,
    excuses,
    inquiries,
    collection,
    unread,
  ] = await Promise.all([
    office ? academic.followUp(accessToken).catch(() => null) : null,
    office && !secretary ? academic.planBoard(accessToken).catch(() => null) : null,
    count(role === "admin", () => academic.pendingChangeRequests(accessToken)),
    admits ? academic.balances(accessToken).catch(() => null) : null,
    teaches ? academic.teacherToday(accessToken).catch(() => null) : null,
    role === "docente" ? academic.myPlans(accessToken).catch(() => null) : null,
    showSetup ? setupSteps(accessToken, school) : null,
    office ? academic.coverage(accessToken).catch(() => null) : null,
    count(admits, () => academic.pendingAdmissions(accessToken)),
    count(admits, () => academic.pendingTransfers(accessToken)),
    count(office, () => academic.pendingExcuses(accessToken)),
    count(role === "admin" || role === "coordinador", () => academic.pendingInquiries(accessToken)),
    role === "admin" ? academic.monthCollection(accessToken).catch(() => null) : null,
    // El maestro ve en su inicio cuántas conversaciones tiene sin leer.
    role === "docente"
      ? identity.unreadMessages(accessToken).then(
          (r) => r.conversations,
          () => 0,
        )
      : 0,
  ]);
  const setupPending = setup?.some((s) => !s.done && !s.optional) ?? false;
  const pending: Pending = {
    admissions,
    transfers,
    excuses,
    inquiries,
    requests,
    toReview: board?.totals.enviada ?? 0,
    overdue: balances ? balances.reduce((sum, b) => sum + b.overdueCents, 0) : null,
    overdueStudents: balances ? balances.filter((b) => b.overdueCents > 0).length : 0,
    coverage,
  };

  // La secretaría: una sola lista de lo que tiene que resolver hoy, siempre en el mismo orden.
  if (secretary) {
    const todo = secretaryTodo(pending, follow);
    const open = todo.filter((r) => r.count > 0);
    const summary: SummaryChip[] = open.map((r) => ({ text: r.chip, tone: r.tone ?? "warn" }));
    if (!open.length && todo.length) summary.push({ text: "Todo al día", tone: "ok" });
    return (
      <div className="space-y-4">
        {banner(summary.slice(0, 4))}
        <section className="space-y-3 pt-2">
          <SectionTitle>Para resolver hoy</SectionTitle>
          <TodoList rows={todo} />
        </section>
      </div>
    );
  }

  // El maestro («Color vivo»; «Aurora» en oscuro): el saludo; lo que le toca ahora en la tarjeta principal
  // con «Cómo vas» en anillos; mosaicos de mensajes y avisos; lo que falta calificar y sus clases de hoy.
  if (role === "docente") {
    const serverNow = minutesNow();
    const rings = today ? teacherRings(today, myPlans) : [];
    const messagesTile = (only: "light" | "dark") => (
      <Mosaic
        only={only}
        color="cie"
        icon="message"
        value={unread}
        label="Mensajes"
        detail={unread ? (unread === 1 ? "Conversación sin leer" : "Conversaciones sin leer") : "Todo leído"}
        href="/panel/mensajes"
      />
    );
    return (
      <div className="space-y-4">
        <HomeHello
          date={todayLabel()}
          title={`¡Hola, ${user.name.split(" ")[0] ?? ""}! 👋`}
          avatar={<Initials name={user.name} />}
        />
        <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          <Hero>
            {today ? (
              <TeacherNow today={today} serverNow={serverNow} />
            ) : (
              <>
                <HeroEyebrow>Hoy</HeroEyebrow>
                <HeroTitle>Tus clases</HeroTitle>
                <HeroText>No pudimos cargar tu día. Tus clases siguen en Asistencia y notas.</HeroText>
                <VivoButton href="/panel/cuaderno" icon="clipboard" className="mt-3">
                  Asistencia y notas
                </VivoButton>
              </>
            )}
            {/* Claro: «Cómo vas» en anillos dentro de la tarjeta. Oscuro (Aurora): van como mosaicos. */}
            {rings.length > 0 && (
              <section
                className={`mt-4 grid gap-1 dark:hidden ${rings.length >= 4 ? "grid-cols-4" : "grid-cols-3"}`}
                aria-label="Cómo vas"
              >
                {rings.map((r) => (
                  <Link
                    key={r.title}
                    href={r.href}
                    className="group flex flex-col items-center gap-1.5 rounded-xl py-1 text-center transition hover:bg-[#fff]/[0.06]"
                  >
                    <ProgressRing value={r.value} tone={r.tone} size={56} stroke={5} label={r.label} onDark>
                      {r.icon ? (
                        <Icon name={r.icon} className="size-6" />
                      ) : (
                        <span className="text-[15px]">{r.center}</span>
                      )}
                    </ProgressRing>
                    <span className="text-[11px] leading-tight text-[#8a97ab]">
                      <span className="block font-semibold text-[#e6ebf2]">{r.short}</span>
                      <span className={r.tone === "bad" ? "font-semibold text-[#f87171]" : ""}>
                        {r.shortDetail}
                      </span>
                    </span>
                  </Link>
                ))}
              </section>
            )}
          </Hero>
          <MosaicGrid>
            {messagesTile("light")}
            <Mosaic
              only="light"
              color="men"
              icon="megaphone"
              value="+"
              label="Publicar aviso"
              detail="A tus secciones"
              href="/panel/avisos"
            />
            {rings.slice(0, 3).map((r) => (
              <Mosaic
                key={r.title}
                only="dark"
                color={mosaicOf(r.tone)}
                icon={r.tileIcon}
                value={r.icon === "check" ? "✓" : r.tileValue}
                label={r.short}
                detail={r.tileDetail}
                href={r.href}
              />
            ))}
            {messagesTile("dark")}
          </MosaicGrid>
        </div>
        {today && today.toGrade.length > 0 && <ToGrade today={today} />}
        {/* Sin clases hoy, la tarjeta de arriba ya lo dice: la línea del día no se repite. */}
        {today && today.classes.length > 0 && (
          <div className="pt-2">
            <TeacherTimeline today={today} serverNow={serverNow} />
          </div>
        )}
      </div>
    );
  }

  const tiles = office && follow ? officeTiles({ follow, board, pending, canPay: role === "admin" }) : [];
  // Lo que espera una respuesta de la dirección (o la coordinación): solo lo que tiene algo.
  const waiting = office ? answerTodo(pending, role === "admin").filter((r) => r.count > 0) : [];
  const waitingTotal = waiting.reduce((sum, r) => sum + r.count, 0);
  // El resumen del banner: lo que pide atención (lo más urgente primero) o, si no hay nada, «al día».
  const summary: SummaryChip[] = tiles
    .filter((t) => t.chip && (t.tone === "bad" || t.tone === "warn"))
    .map((t) => ({ text: t.chip ?? "", tone: t.tone }));
  if (waitingTotal)
    summary.unshift({
      text: `${waitingTotal} ${waitingTotal === 1 ? "pendiente espera" : "pendientes esperan"} tu respuesta`,
      tone: "warn",
    });
  if (today && !office && today.classes.length)
    summary.unshift({
      text: `${today.classes.length} ${today.classes.length === 1 ? "clase hoy" : "clases hoy"}`,
      tone: "none",
    });
  if (tiles.length && !summary.some((c) => c.tone === "bad" || c.tone === "warn"))
    summary.push({ text: "Todo al día", tone: "ok" });

  return (
    <div className="space-y-4">
      {banner(summary.slice(0, 4))}
      {setup && setupPending && <SetupChecklist steps={setup} />}
      {office && follow && (
        <section className="space-y-3 pt-2">
          <SectionTitle>Pulso del centro</SectionTitle>
          <PulseRings follow={follow} collection={collection} />
          <div className="grid gap-4 lg:grid-cols-2">
            {follow.attendance.week && (
              <AttendanceHeatmap week={follow.attendance.week} today={follow.date} />
            )}
            <TeacherProgress items={follow.gradeProgress.items} canMessage={role === "admin"} />
          </div>
        </section>
      )}
      {office && follow && (
        <OfficeToday follow={follow} tiles={tiles.filter((t) => !t.inPulse)} waiting={waiting} />
      )}
      {!office && tiles.length > 0 && (
        <section className="space-y-3 pt-2">
          <SectionTitle>Tu día</SectionTitle>
          <TileGrid tiles={tiles} />
        </section>
      )}
      {today && today.classes.length > 0 && <TeacherTimeline today={today} serverNow={minutesNow()} />}
      {today && today.toGrade.length > 0 && <ToGrade today={today} />}
    </div>
  );
}

// Los puntos de las píldoras de la tarjeta principal (sobre azul marino o vidrio).
const DOTS: Record<Tone, string> = {
  ok: "bg-[#34d399]",
  warn: "bg-[#fbbf24]",
  bad: "bg-[#f87171]",
  none: "bg-[#7dd3fc]",
};

/**
 * La tarjeta principal de la oficina (dirección, coordinación, secretaría y superadmin): lo que pide
 * atención hoy en píldoras y sus accesos directos; el primero, grande, en el color del colegio.
 */
function OfficeHero({
  eyebrow,
  summary,
  actions,
}: {
  eyebrow: string;
  summary: SummaryChip[];
  actions: QuickAction[];
}) {
  const urgent = summary.some((c) => c.tone === "bad" || c.tone === "warn");
  const [first, ...rest] = actions;
  return (
    <Hero>
      <HeroEyebrow>{eyebrow}</HeroEyebrow>
      <HeroTitle>{urgent ? "Lo que pide atención hoy" : "Todo al día"}</HeroTitle>
      {summary.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {summary.map((c) => (
            <li
              key={c.text}
              className="inline-flex items-center gap-2 rounded-full bg-[#fff]/[0.08] px-3 py-1.5 text-[12.5px] font-semibold text-[#e6ebf2]"
            >
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOTS[c.tone]}`} />
              {c.text}
            </li>
          ))}
        </ul>
      )}
      {first && (
        <VivoButton href={first.href} icon={first.icon} className="mt-4">
          {first.label}
        </VivoButton>
      )}
      {rest.length > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {rest.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="boton-vivo-suave flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold transition hover:bg-[#fff]/15 dark:rounded-full"
            >
              <Icon name={a.icon} className="size-4 shrink-0" />
              <span className="truncate">{a.label}</span>
            </Link>
          ))}
        </div>
      )}
    </Hero>
  );
}

// El banner de bienvenida (componente compartido con familias y alumnos).
type Tone = BannerTone;
type SummaryChip = BannerChip;

// ───────────────────────────── Dirección, coordinación y secretaría ─────────────────────────────

/** Lo que espera a alguien en la oficina (los números del menú, más lo de hoy). */
interface Pending {
  admissions: number;
  transfers: number;
  excuses: number;
  inquiries: number;
  requests: number;
  /** Planificaciones enviadas que esperan revisión. */
  toReview: number;
  overdue: number | null;
  overdueStudents: number;
  coverage: CoverageDto | null;
}

interface OfficeData {
  follow: SchoolFollowUpDto;
  board: PlanBoardDto | null;
  pending: Pending;
  canPay: boolean;
}

/**
 * Los indicadores de la dirección y la coordinación, con su estado; lo urgente (rojo) primero. Lo que
 * espera su respuesta (planificaciones por revisar, consultas…) va aparte, en «Espera tu respuesta».
 */
function officeTiles({ follow, board, pending, canPay }: OfficeData): TileData[] {
  const { attendance, plans } = follow;
  const missing = attendance.sections - attendance.sectionsRecordedToday;
  const atRisk = follow.studentsAtRisk.length;
  const tiles: TileData[] = [];
  if (attendance.dayOff)
    tiles.push({
      icon: "calendar",
      title: "Hoy no hay clases",
      value: attendance.dayOff.name,
      tone: "none",
      href: "/panel/calendario",
      action: "Ver el calendario",
    });
  else
    tiles.push({
      icon: "clipboard",
      title: "Asistencia de hoy",
      value: `${attendance.sectionsRecordedToday} de ${attendance.sections}`,
      progress: attendance.sections ? attendance.sectionsRecordedToday / attendance.sections : undefined,
      detail:
        missing > 0
          ? `${plural(missing, "sección", "secciones")} sin pasar asistencia`
          : "Todas las secciones al día",
      tone: missing > 0 ? "warn" : "ok",
      href: "/panel/seguimiento",
      action: missing > 0 ? "Ver cuáles faltan" : "Ver el seguimiento",
      chip: missing > 0 ? `${plural(missing, "sección", "secciones")} sin asistencia` : undefined,
      inPulse: true,
    });
  tiles.push({
    icon: "alert",
    title: "Alumnos en riesgo",
    value: String(atRisk),
    detail: atRisk ? "Por notas o por asistencia" : "Ninguno por ahora",
    tone: atRisk ? "bad" : "ok",
    href: "/panel/seguimiento",
    action: atRisk ? "Ver quiénes son" : "Ver el seguimiento",
    chip: atRisk ? plural(atRisk, "alumno en riesgo", "alumnos en riesgo") : undefined,
    inPulse: true,
  });
  const { overdue, overdueStudents, coverage } = pending;
  if (canPay && overdue !== null)
    tiles.push({
      icon: "wallet",
      title: "Cobros vencidos",
      value: formatLempiras(overdue),
      detail: overdueStudents
        ? `${plural(overdueStudents, "alumno", "alumnos")} con saldo vencido`
        : "Nadie con saldo vencido",
      tone: overdue > 0 ? "bad" : "ok",
      href: "/panel/pagos",
      action: overdue > 0 ? "Ver quiénes deben" : "Ver pagos",
      chip: overdueStudents ? `${plural(overdueStudents, "alumno", "alumnos")} con saldo vencido` : undefined,
    });
  // Las planificaciones como indicador: cuántas se entregaron y cuántas se atrasaron. Las que esperan
  // revisión salen en «Espera tu respuesta».
  if (board?.dayOff)
    tiles.push({
      icon: "planner",
      title: "Planificaciones de la semana",
      value: "Sin clases",
      detail: "Esta semana no se pide planificación",
      tone: "none",
      href: "/panel/planificacion",
      action: "Ver la planificación",
    });
  else if (plans.total)
    tiles.push({
      icon: "planner",
      title: "Planificaciones de la semana",
      value: `${plans.delivered} de ${plans.total}`,
      progress: plans.delivered / plans.total,
      detail: plans.overdue
        ? `${plural(plans.overdue, "atrasada", "atrasadas")}: se venció el plazo sin entregarla`
        : "Entregadas esta semana",
      tone: plans.overdue > 0 ? "warn" : "ok",
      href: "/panel/planificacion",
      action: "Ver la planificación",
      chip: plans.overdue
        ? plural(plans.overdue, "planificación atrasada", "planificaciones atrasadas")
        : undefined,
    });
  if (follow.period && follow.daysToClose !== null && follow.daysToClose >= 0) {
    const { complete, total } = follow.gradeProgress;
    const soon = follow.daysToClose <= 7 && complete < total;
    tiles.push({
      icon: "grades",
      title: `Cierre de notas · ${follow.period.name}`,
      value: follow.daysToClose === 0 ? "Hoy" : plural(follow.daysToClose, "día", "días"),
      progress: total ? complete / total : undefined,
      detail: `${complete} de ${total} clases con las notas completas`,
      tone: soon ? "warn" : "none",
      href: "/panel/seguimiento",
      action: "Ver el avance",
      chip: soon
        ? follow.daysToClose === 0
          ? "El cierre de notas es hoy"
          : `Cierre de notas en ${plural(follow.daysToClose, "día", "días")}`
        : undefined,
      inPulse: true,
    });
  }
  // Los maestros con licencia, solo los días que hay alguno.
  if (coverage && !coverage.dayOff && (coverage.teachersOnLeave > 0 || coverage.totals.sin_cubrir > 0)) {
    const uncovered = coverage.totals.sin_cubrir;
    tiles.push({
      icon: "staff",
      title: "Maestros con licencia hoy",
      value: String(coverage.teachersOnLeave),
      detail: uncovered
        ? `${plural(uncovered, "clase", "clases")} sin maestro`
        : "Todas sus clases tienen sustituto",
      tone: uncovered ? "bad" : "ok",
      href: "/panel/licencias",
      action: uncovered ? "Asignar sustituto" : "Ver licencias",
      chip: uncovered ? `${plural(uncovered, "clase", "clases")} sin maestro hoy` : undefined,
    });
  }
  return tiles.sort(byUrgency);
}

function OfficeToday({
  follow,
  tiles,
  waiting,
}: {
  follow: SchoolFollowUpDto;
  tiles: TileData[];
  waiting: TodoRow[];
}) {
  // Los primeros cinco en riesgo sin ninguna acción registrada (llamada, reunión…), para actuar ya.
  const attention = follow.studentsAtRisk.filter((s) => !s.lastFollowUp).slice(0, 5);
  return (
    <>
      {tiles.length > 0 && (
        <section className="space-y-3 pt-2">
          <SectionTitle>Hoy en el centro</SectionTitle>
          <TileGrid tiles={tiles} />
        </section>
      )}
      <section className="space-y-3 pt-2">
        <SectionTitle>Espera tu respuesta</SectionTitle>
        {waiting.length ? (
          <TodoList rows={waiting} />
        ) : (
          <p className="card flex items-center gap-3 p-4 text-sm text-slate-600">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700">
              <Icon name="check" className="size-4" />
            </span>
            Nada espera tu respuesta: planificaciones, consultas, justificaciones y solicitudes al día.
          </p>
        )}
      </section>
      {attention.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Necesitan atención y nadie los ha atendido
            </h3>
            <Link href="/panel/seguimiento" className="text-xs font-semibold text-brand-700 hover:underline">
              Ver todos
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {attention.map((s) => (
              <li
                key={s.studentId}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{s.name}</p>
                  <p className="text-xs text-slate-500">
                    {s.sectionLabel} · {riskReason(s)}
                  </p>
                </div>
                <FamilyActions studentId={s.studentId} name={s.name} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

// ───────────────────────────── Listas de pendientes ─────────────────────────────

/** Una fila de pendientes: cuántos hay, qué son y el botón que lleva a resolverlos. */
interface TodoRow {
  title: string;
  count: number;
  /** Lo que se lee debajo del título (con el número, o «al día»). */
  detail: string;
  href: Route;
  /** El botón («Revisar», «Responder»…). */
  action: string;
  /** Cómo se resume en el banner. */
  chip: string;
  /** Rojo si es urgente (clases sin maestro, cobros vencidos); si no, ámbar. */
  tone?: "warn" | "bad";
}

/**
 * Lo de la secretaría, siempre en el mismo orden (así sabe dónde buscar cada cosa). Lo que no tiene
 * pendientes queda en verde, «al día».
 */
function secretaryTodo(p: Pending, follow: SchoolFollowUpDto | null): TodoRow[] {
  const rows: TodoRow[] = [
    {
      title: "Admisiones",
      count: p.admissions,
      detail: p.admissions
        ? plural(p.admissions, "solicitud nueva sin abrir", "solicitudes nuevas sin abrir")
        : "Ninguna solicitud nueva",
      href: "/panel/admisiones",
      action: "Revisar",
      chip: plural(p.admissions, "admisión nueva", "admisiones nuevas"),
    },
    {
      title: "Justificaciones de faltas",
      count: p.excuses,
      detail: p.excuses
        ? plural(p.excuses, "justificación por revisar", "justificaciones por revisar")
        : "Ninguna por revisar",
      href: "/panel/justificaciones",
      action: "Revisar",
      chip: plural(p.excuses, "justificación", "justificaciones"),
    },
    {
      title: "Traslados",
      count: p.transfers,
      detail: p.transfers
        ? plural(p.transfers, "alumno trasladado por recibir", "alumnos trasladados por recibir")
        : "Ningún alumno por recibir",
      href: "/panel/traslados",
      action: "Recibir",
      chip: plural(p.transfers, "traslado por recibir", "traslados por recibir"),
    },
  ];
  const c = p.coverage;
  if (c) {
    const uncovered = c.dayOff ? 0 : c.totals.sin_cubrir;
    const away = c.teachersOnLeave;
    rows.push({
      title: "Maestros ausentes hoy",
      count: uncovered,
      detail: c.dayOff
        ? `Hoy no hay clases: ${c.dayOff.name}`
        : uncovered
          ? `${plural(uncovered, "clase", "clases")} sin maestro · ${plural(away, "maestro", "maestros")} con licencia`
          : away
            ? `${plural(away, "maestro", "maestros")} con licencia; todas sus clases tienen sustituto`
            : "Ningún maestro con licencia",
      href: "/panel/licencias",
      action: "Asignar sustituto",
      chip: `${plural(uncovered, "clase", "clases")} sin maestro`,
      tone: "bad",
    });
  }
  if (p.overdue !== null)
    rows.push({
      title: "Cobros vencidos",
      count: p.overdueStudents,
      detail: p.overdueStudents
        ? `${plural(p.overdueStudents, "alumno debe", "alumnos deben")} ${formatLempiras(p.overdue)} en total`
        : "Nadie con saldo vencido",
      href: "/panel/pagos",
      action: "Ver quiénes deben",
      chip: `${plural(p.overdueStudents, "alumno", "alumnos")} con saldo vencido`,
      tone: "bad",
    });
  if (follow && !follow.attendance.dayOff) {
    const { sections, sectionsRecordedToday } = follow.attendance;
    const missing = sections - sectionsRecordedToday;
    rows.push({
      title: "Asistencia de hoy",
      count: missing,
      detail: missing
        ? `${plural(missing, "sección", "secciones")} de ${sections} sin pasar asistencia`
        : "Todas las secciones pasaron asistencia",
      href: "/panel/seguimiento",
      action: "Ver cuáles",
      chip: `${plural(missing, "sección", "secciones")} sin asistencia`,
    });
  }
  return rows;
}

/** Lo que espera la respuesta de la dirección o la coordinación (solo se muestra lo que tiene algo). */
function answerTodo(p: Pending, director: boolean): TodoRow[] {
  const rows: TodoRow[] = [
    {
      title: "Planificaciones por revisar",
      count: p.toReview,
      detail: `${plural(p.toReview, "planificación enviada", "planificaciones enviadas")} por los maestros`,
      href: "/panel/planificacion",
      action: "Revisar",
      chip: "",
    },
    {
      title: "Consultas de familias",
      count: p.inquiries,
      detail: plural(p.inquiries, "consulta espera respuesta", "consultas esperan respuesta"),
      href: "/panel/consultas",
      action: "Responder",
      chip: "",
    },
    {
      title: "Justificaciones de faltas",
      count: p.excuses,
      detail: plural(p.excuses, "justificación por revisar", "justificaciones por revisar"),
      href: "/panel/justificaciones",
      action: "Revisar",
      chip: "",
    },
  ];
  if (director)
    rows.push(
      {
        title: "Admisiones",
        count: p.admissions,
        detail: plural(p.admissions, "solicitud nueva sin abrir", "solicitudes nuevas sin abrir"),
        href: "/panel/admisiones",
        action: "Revisar",
        chip: "",
      },
      {
        title: "Traslados",
        count: p.transfers,
        detail: plural(p.transfers, "alumno trasladado por recibir", "alumnos trasladados por recibir"),
        href: "/panel/traslados",
        action: "Recibir",
        chip: "",
      },
      {
        title: "Solicitudes de la secretaría",
        count: p.requests,
        detail: plural(p.requests, "solicitud por confirmar", "solicitudes por confirmar"),
        href: "/panel/solicitudes",
        action: "Confirmar",
        chip: "",
      },
    );
  return rows;
}

/** La lista de pendientes: el número a la izquierda, qué es, y el botón para resolverlo. */
function TodoList({ rows }: { rows: TodoRow[] }) {
  return (
    <ul className="card divide-y divide-slate-100 overflow-hidden">
      {rows.map((r) => {
        const done = r.count === 0;
        return (
          <li key={r.title}>
            <Link
              href={r.href}
              className="group flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50"
            >
              <span
                className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums ${
                  done
                    ? "bg-emerald-50 text-emerald-700"
                    : r.tone === "bad"
                      ? "bg-red-100 text-red-700"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {done ? <Icon name="check" className="size-5" /> : r.count > 99 ? "99+" : r.count}
                <span className="sr-only">{done ? "Al día" : "pendientes"}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${done ? "text-slate-600" : "text-slate-900"}`}>
                  {r.title}
                </span>
                <span className="block text-sm text-slate-500">{r.detail}</span>
                {!done && (
                  <span className="btn-primary mt-2 inline-flex px-3 py-1.5 text-xs sm:hidden">
                    {r.action} →
                  </span>
                )}
              </span>
              {done ? (
                <Icon name="chevron" className="size-4 shrink-0 text-slate-300" />
              ) : (
                <span className="btn-primary hidden shrink-0 px-3 py-1.5 text-xs sm:inline-flex">
                  {r.action} →
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Por qué un alumno está en riesgo, en pocas palabras. */
function riskReason(s: SchoolFollowUpDto["studentsAtRisk"][number]) {
  const parts: string[] = [];
  if (s.failing.length) {
    parts.push(
      s.failing.length === 1
        ? `va reprobando ${s.failing[0]?.subjectName}`
        : `va reprobando ${s.failing.length} materias`,
    );
  }
  if (s.absences > 0) parts.push(`${s.absences} ${s.absences === 1 ? "falta" : "faltas"}`);
  return parts.join(" · ") || "asistencia baja";
}

// ───────────────────────────── El maestro ─────────────────────────────

/** Un anillo de «Cómo vas»: el avance de algo del maestro, con lo que falta y a dónde ir. */
interface RingCard {
  title: string;
  /** Lo que va en el centro del anillo («2/3», «4»); con `icon`, el ícono en su lugar (✓, calendario). */
  center: string;
  icon?: IconName;
  value: number;
  tone: Tone;
  /** El nombre corto bajo el anillo y su detalle («Planificación» · «2 atrasadas»). */
  short: string;
  shortDetail: string;
  /** Como mosaico (en Aurora): el número grande, su ícono y el detalle. */
  tileValue: string;
  tileIcon: IconName;
  tileDetail: string;
  href: Route;
  /** Lo que lee un lector de pantalla. */
  label: string;
}

/** Los anillos del maestro: la asistencia de hoy, lo que espera nota, la planificación y el cierre. */
function teacherRings(today: TeacherTodayDto, plans: PlanBoardDto | null): RingCard[] {
  const rings: RingCard[] = [];
  // La asistencia se pasa por sección (no por clase): tres materias en el mismo grado son una sola lista.
  const sections = [...new Map(today.classes.map((c) => [c.sectionId, c])).values()];
  const missing = sections.filter((c) => !c.attendanceTaken);
  if (today.dayOff)
    rings.push({
      title: "Hoy no hay clases",
      center: "",
      icon: "calendar",
      value: 0,
      tone: "none",
      short: "Hoy",
      shortDetail: "Sin clases",
      tileValue: "—",
      tileIcon: "calendar",
      tileDetail: today.dayOff.name,
      href: "/panel/horario",
      label: `Hoy no hay clases: ${today.dayOff.name}`,
    });
  else if (sections.length) {
    const done = sections.length - missing.length;
    rings.push({
      title: "Asistencia de hoy",
      center: `${done}/${sections.length}`,
      icon: missing.length ? undefined : "check",
      value: done / sections.length,
      tone: missing.length ? "warn" : "ok",
      short: "Asistencia",
      shortDetail: missing.length ? `Falta${missing.length === 1 ? "" : "n"} ${missing.length}` : "Lista",
      tileValue: `${done}/${sections.length}`,
      tileIcon: "clipboard",
      tileDetail: !missing.length
        ? "Ya la pasaste en todas"
        : missing.length <= 2
          ? `Falta ${missing.map((c) => c.sectionLabel).join(" y ")}`
          : `${plural(missing.length, "sección", "secciones")} sin pasar`,
      href:
        missing.length === 1 && missing[0]
          ? (`/panel/cuaderno/asistencia/${missing[0].sectionId}` as Route)
          : ("/panel#clases-de-hoy" as Route),
      label: `Asistencia de hoy: ${done} de ${sections.length} secciones`,
    });
  }

  const total = today.toGradeTotal;
  const only = today.toGrade.length === 1 ? today.toGrade[0] : undefined;
  rings.push({
    title: "Por calificar",
    center: String(total),
    icon: total ? undefined : "check",
    value: 1,
    tone: total ? "warn" : "ok",
    short: "Por calificar",
    shortDetail: total ? (total === 1 ? "Una entrega" : `${total} entregas`) : "Nada pendiente",
    tileValue: String(total),
    tileIcon: "check",
    tileDetail: !total ? "Nada pendiente" : total === 1 ? "Una entrega espera" : "Entregas esperan",
    href: only ? toGradeHref(only) : total ? ("/panel#por-calificar" as Route) : "/panel/aula",
    label: `Por calificar: ${total}`,
  });

  if (plans?.rows.length) {
    const { totals } = plans;
    const toDo = totals.sin_iniciar + totals.borrador + totals.devuelta;
    const delivered = totals.enviada + totals.aprobada;
    rings.push(
      plans.dayOff
        ? {
            title: "Planificación",
            center: "",
            icon: "calendar",
            value: 0,
            tone: "none",
            short: "Planificación",
            shortDetail: "No se pide",
            tileValue: "—",
            tileIcon: "planner",
            tileDetail: "Esta semana no se pide",
            href: "/panel/planificacion",
            label: "Planificación: esta semana no se pide",
          }
        : {
            title: "Planificación de la semana",
            center: `${delivered}/${toDo + delivered}`,
            icon: toDo ? undefined : "check",
            value: toDo + delivered ? delivered / (toDo + delivered) : 1,
            tone: totals.atrasadas > 0 ? "bad" : toDo ? "warn" : "ok",
            short: "Planificación",
            shortDetail:
              totals.atrasadas > 0
                ? plural(totals.atrasadas, "atrasada", "atrasadas")
                : totals.devuelta > 0
                  ? plural(totals.devuelta, "devuelta", "devueltas")
                  : toDo
                    ? `${toDo} por hacer`
                    : "Entregada",
            tileValue: `${delivered}/${toDo + delivered}`,
            tileIcon: "planner",
            tileDetail:
              totals.atrasadas > 0
                ? plural(totals.atrasadas, "semana atrasada", "semanas atrasadas")
                : totals.devuelta > 0
                  ? `${plural(totals.devuelta, "devuelta", "devueltas")} con observaciones`
                  : toDo
                    ? `${toDo} por hacer · ${totals.enviada} en revisión`
                    : `Todo entregado · ${totals.enviada} en revisión`,
            href: "/panel/planificacion",
            label: `Planificación: ${delivered} de ${toDo + delivered} entregadas`,
          },
    );
  }

  const close = today.close;
  if (close) {
    const soon = close.daysToClose <= 7 && close.complete < close.total;
    const complete = close.total > 0 && close.complete === close.total;
    rings.push({
      title: `Cierre del ${close.period.name}`,
      center: `${close.complete}/${close.total}`,
      icon: complete ? "check" : undefined,
      // El anillo se va llenando con las clases que ya tienen sus notas completas.
      value: close.total ? close.complete / close.total : 0,
      tone: complete ? "ok" : soon ? "warn" : "none",
      short: "Cierre",
      shortDetail: close.daysToClose === 0 ? "Cierra hoy" : `En ${plural(close.daysToClose, "día", "días")}`,
      tileValue: `${close.complete}/${close.total}`,
      tileIcon: "target",
      tileDetail:
        close.daysToClose === 0 ? "Cierra hoy" : `Cierra en ${plural(close.daysToClose, "día", "días")}`,
      href: "/panel/cuaderno",
      label: `Cierre de notas: ${close.complete} de ${close.total} clases completas`,
    });
  }
  return rings.sort((a, b) => URGENCY[a.tone] - URGENCY[b.tone]);
}

const toGradeHref = (t: TeacherTodayDto["toGrade"][number]) =>
  `/panel/aula/${t.assignmentId}/${t.kind === "examen" ? "examenes" : "tareas"}/${t.id}` as Route;

function ToGrade({ today }: { today: TeacherTodayDto }) {
  return (
    <VivoCard id="por-calificar" className="scroll-mt-24" aria-labelledby="por-calificar-titulo">
      <CardHead id="por-calificar-titulo" title="Por calificar" href="/panel/aula" link="Ver el aula" />
      <ul className="mt-1 divide-y divide-slate-100 dark:divide-[#fff]/10">
        {today.toGrade.map((t) => (
          <li key={`${t.kind}-${t.id}`}>
            <VivoRow
              color={t.kind === "examen" ? "lav" : "cie"}
              icon={t.kind === "examen" ? "list" : "file"}
              title={t.title}
              detail={`${t.kind === "examen" ? "Examen" : "Tarea"} · ${t.label}`}
              href={toGradeHref(t)}
              end={<CountBadge>{t.pending}</CountBadge>}
            />
          </li>
        ))}
      </ul>
    </VivoCard>
  );
}

// ───────────────────────────── Accesos directos ─────────────────────────────

type QuickAction = BannerAction;

/** Los accesos directos de cada cargo (en el banner; el primero, resaltado). */
function quickActions(role: string): QuickAction[] {
  const actions: QuickAction[] = [];
  if (role === "superadmin") {
    actions.push({ href: "/panel/colegios", label: "Centros educativos", icon: "building" });
    actions.push({ href: "/panel/cobros", label: "Cobros a colegios", icon: "wallet" });
    actions.push({ href: "/panel/avisos-colegios" as Route, label: "Avisos a colegios", icon: "megaphone" });
    actions.push({
      href: "/panel/colegios#modo-soporte" as Route,
      label: "Entrar como soporte",
      icon: "tools",
    });
    return actions;
  }
  // La secretaría: lo que hace en la ventanilla. La dirección: lo que mira y comunica.
  if (role === "secretaria") {
    actions.push({ href: "/panel/alumnos/nuevo" as Route, label: "Nuevo alumno", icon: "users" });
    actions.push({ href: "/panel/pagos", label: "Registrar pago", icon: "wallet" });
    actions.push({ href: "/panel/avisos", label: "Publicar aviso", icon: "megaphone" });
    actions.push({ href: "/panel/mensajes", label: "Mensajes", icon: "message" });
    actions.push({ href: "/panel/documentos", label: "Documentos", icon: "file" });
  }
  if (role === "admin") {
    actions.push({ href: "/panel/seguimiento", label: "Seguimiento del centro", icon: "chart" });
    actions.push({ href: "/panel/avisos", label: "Publicar aviso", icon: "megaphone" });
    actions.push({ href: "/panel/mensajes", label: "Mensajes", icon: "message" });
    actions.push({ href: "/panel/alumnos/nuevo" as Route, label: "Nuevo alumno", icon: "users" });
    actions.push({ href: "/panel/pagos", label: "Registrar pago", icon: "wallet" });
  }
  if (role === "coordinador") {
    actions.push({ href: "/panel/planificacion", label: "Revisar planificaciones", icon: "planner" });
    actions.push({ href: "/panel/seguimiento", label: "Seguimiento del centro", icon: "chart" });
    actions.push({ href: "/panel/avisos", label: "Publicar aviso", icon: "megaphone" });
    actions.push({ href: "/panel/horario", label: "Horario", icon: "clock" });
  }
  if (role === "docente") {
    actions.push({ href: "/panel/cuaderno", label: "Asistencia y notas", icon: "clipboard" });
    actions.push({ href: "/panel/aula", label: "Aula virtual", icon: "book" });
    actions.push({ href: "/panel/mensajes", label: "Mensajes", icon: "message" });
    actions.push({ href: "/panel/avisos", label: "Publicar aviso", icon: "megaphone" });
    actions.push({ href: "/panel/horario", label: "Horario", icon: "clock" });
  }
  return actions;
}

// ───────────────────────────── Piezas ─────────────────────────────

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Lo urgente (rojo) primero, luego lo pendiente, lo informativo y al final lo que está al día.
const URGENCY: Record<Tone, number> = { bad: 0, warn: 1, none: 2, ok: 3 };
const byUrgency = (a: TileData, b: TileData) => URGENCY[a.tone] - URGENCY[b.tone];

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{children}</h2>;
}

interface TileData {
  icon: IconName;
  title: string;
  value: string;
  detail?: string;
  tone: Tone;
  href: Route;
  /** Qué se hace al tocarla («Ver quiénes deben →»). */
  action?: string;
  /** Avance de 0 a 1 (asistencia pasada, notas completas…). */
  progress?: number;
  /** Cómo se resume en el banner cuando pide atención. */
  chip?: string;
  /** Ya sale en los anillos del «Pulso del centro»: no se repite como tarjeta. */
  inPulse?: boolean;
}

// Sin huecos: en la computadora (12 columnas) 5 tarjetas quedan 2 anchas arriba y 3 abajo, y 4 en dos filas; en la
// tableta (2 columnas), si son impares, la primera (la más urgente) ocupa la fila entera.
const SPANS: Record<number, string[]> = {
  1: ["lg:col-span-12"],
  2: ["lg:col-span-6", "lg:col-span-6"],
  3: ["lg:col-span-4", "lg:col-span-4", "lg:col-span-4"],
  // Cuatro en una fila quedan angostas y los títulos se parten: mejor dos y dos.
  4: ["lg:col-span-6", "lg:col-span-6", "lg:col-span-6", "lg:col-span-6"],
  5: ["lg:col-span-6", "lg:col-span-6", "lg:col-span-4", "lg:col-span-4", "lg:col-span-4"],
};

function TileGrid({ tiles }: { tiles: TileData[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
      {tiles.map((tile, i) => (
        <Tile
          key={tile.title}
          tile={tile}
          span={`${SPANS[tiles.length]?.[i] ?? "lg:col-span-4"} ${
            tiles.length % 2 === 1 && i === 0 ? "sm:col-span-2" : ""
          }`}
        />
      ))}
    </div>
  );
}

function Tile({ tile, span }: { tile: TileData; span: string }) {
  const { icon, title, value, detail, tone, href, action, progress } = tile;
  // Un mosaico de color, como los del «Pulso del centro»: el color dice cómo va (rojo, naranja, verde, azul).
  return (
    <Link
      href={href}
      style={colorVars(mosaicOf(tone))}
      className={`mosaico group flex flex-col p-4 pb-4.5 transition hover:-translate-y-0.5 ${span}`}
    >
      <span className="relative z-[1] flex items-start justify-between gap-3">
        <span className="text-[13.5px] font-bold">{title}</span>
        <span aria-hidden="true" className="mosaico-icono grid size-9 shrink-0 place-items-center rounded-xl">
          <Icon name={icon} className="size-5 text-[#fff]" />
        </span>
      </span>
      <span className="relative z-[1] mt-1 block truncate text-[30px] font-extrabold leading-tight tracking-[-0.03em] tabular-nums dark:text-[#fff]">
        {value}
      </span>
      {progress !== undefined && (
        <span
          aria-hidden="true"
          className="relative z-[1] mt-2 block h-2 overflow-hidden rounded-full bg-[#fff]/25"
        >
          <span
            className="block h-full rounded-full bg-[#fff] dark:bg-[var(--c)]"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }}
          />
        </span>
      )}
      {detail && (
        <span className="relative z-[1] mt-2 block text-[13px] opacity-90 dark:text-[#e6ebf2]/70 dark:opacity-100">
          {detail}
        </span>
      )}
      {action && (
        <span className="relative z-[1] mt-auto pt-3 text-[13px] font-bold underline-offset-2 group-hover:underline">
          {action} →
        </span>
      )}
    </Link>
  );
}
