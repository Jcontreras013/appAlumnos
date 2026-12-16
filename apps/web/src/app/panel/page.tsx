import {
  type CoverageDto,
  formatLempiras,
  isRegionalRole,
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
import { Icon, type IconName } from "@/components/icons";
import { SchoolLogo } from "@/components/school-logo";
import { SetupChecklist, setupSteps } from "@/components/setup-checklist";
import { SubjectIcon } from "@/components/subject-icon";
import { academic } from "@/lib/academic";
import { getSession } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { SETUP_COOKIE } from "@/lib/session-cookies";

export const metadata: Metadata = { title: "Inicio" };

/** «jueves 27 de noviembre», en hora de Honduras. */
const todayLabel = () => {
  const text = new Intl.DateTimeFormat("es-HN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Tegucigalpa",
  }).format(new Date());
  return text.charAt(0).toUpperCase() + text.slice(1);
};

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
  const banner = (summary: SummaryChip[]) => (
    <Banner
      firstName={user.name.split(" ")[0] ?? ""}
      role={ROLE_LABELS[user.role]}
      place={school?.name ?? current.scopeName}
      school={school}
      summary={summary}
      actions={quickActions(user.role)}
    />
  );

  if (user.role === "superadmin") {
    const schools = await identity.listSchools(accessToken);
    const active = schools.filter((s) => s.active).length;
    return (
      <div className="space-y-8">
        {banner([{ text: `${active} ${active === 1 ? "centro activo" : "centros activos"}`, tone: "ok" }])}
        <TileGrid
          tiles={[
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
      <div className="space-y-8">
        {banner(summary.slice(0, 4))}
        <section className="space-y-3">
          <SectionTitle>Para resolver hoy</SectionTitle>
          <TodoList rows={todo} />
        </section>
      </div>
    );
  }

  const tiles =
    office && follow
      ? officeTiles({ follow, board, pending, canPay: role === "admin" })
      : role === "docente" && today
        ? teacherTiles(today, myPlans)
        : [];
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
    <div className="space-y-8">
      {banner(summary.slice(0, 4))}
      {setup && setupPending && <SetupChecklist steps={setup} />}
      {office && follow && <OfficeToday follow={follow} tiles={tiles} waiting={waiting} />}
      {!office && tiles.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>Tu día</SectionTitle>
          <TileGrid tiles={tiles} />
        </section>
      )}
      {today && (today.classes.length > 0 || role === "docente") && <TeacherToday today={today} />}
      {today && today.toGrade.length > 0 && <ToGrade today={today} />}
    </div>
  );
}

// ───────────────────────────── Banner del centro ─────────────────────────────

type Tone = "ok" | "warn" | "bad" | "none";
interface SummaryChip {
  text: string;
  tone: Tone;
}

/** «Buenos días», «Buenas tardes» o «Buenas noches», según la hora en Honduras. */
function greetingNow() {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "America/Tegucigalpa",
    }).format(new Date()),
  );
  if (hour < 12) return "Buenos días";
  if (hour < 18) return "Buenas tardes";
  return "Buenas noches";
}

// En el banner el blanco es fijo (#fff): en modo oscuro «white» pasa a ser la superficie oscura.
// Solo las alertas llevan color; lo demás va en blanco, que se ve sobre cualquier color del centro.
const DOTS: Record<Tone, string> = {
  ok: "bg-[#fff]",
  warn: "bg-amber-400",
  bad: "bg-red-400",
  none: "bg-[#fff]",
};

/**
 * Arriba de Inicio: el color y el logo del centro, el saludo según la hora, lo que pide atención hoy
 * en una línea y los accesos directos de cada cargo.
 */
function Banner({
  firstName,
  role,
  place,
  school,
  summary,
  actions,
}: {
  firstName: string;
  role: string;
  place: string;
  school: Parameters<typeof SchoolLogo>[0]["school"] | null;
  summary: SummaryChip[];
  actions: QuickAction[];
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-500 to-brand-600 p-5 text-[#fff] shadow-sm sm:p-7 print:hidden">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-[#fff]/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-32 size-56 rounded-full bg-[#fff]/[0.07]"
      />
      <div className="relative flex items-center gap-4">
        {school && (
          <span className="shrink-0 rounded-2xl bg-[#fff] p-1.5 shadow-sm">
            <SchoolLogo school={school} className="size-12 sm:size-14" />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#fff]/80">{todayLabel()}</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {greetingNow()}, {firstName}
          </h1>
          <p className="truncate text-sm text-[#fff]/85">
            {role} · {place}
          </p>
        </div>
      </div>
      {summary.length > 0 && (
        <ul className="relative mt-5 flex flex-wrap gap-2" aria-label="Hoy">
          {summary.map((chip) => (
            <li
              key={chip.text}
              className="inline-flex items-center gap-2 rounded-full bg-[#fff]/15 px-3 py-1 text-xs font-medium ring-1 ring-[#fff]/20 sm:text-sm"
            >
              <span aria-hidden="true" className={`size-2 rounded-full ${DOTS[chip.tone]}`} />
              {chip.text}
            </li>
          ))}
        </ul>
      )}
      {actions.length > 0 && (
        // En el celular los botones van en una sola fila que se desliza de lado, para que el saludo no ocupe toda la pantalla.
        <div className="relative -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {actions.map((a, i) => (
            <Link
              key={a.href}
              href={a.href}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                i === 0
                  ? "bg-[#fff] text-brand-600 shadow-sm hover:bg-[#fff]/90"
                  : "bg-[#fff]/15 text-[#fff] ring-1 ring-[#fff]/25 hover:bg-[#fff]/25"
              }`}
            >
              <Icon name={a.icon} className="size-4" />
              {a.label}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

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
      <section className="space-y-3">
        <SectionTitle>Hoy en el centro</SectionTitle>
        <TileGrid tiles={tiles} />
      </section>
      <section className="space-y-3">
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

function TeacherToday({ today }: { today: TeacherTodayDto }) {
  return (
    <section id="clases-de-hoy" className="scroll-mt-24 space-y-3">
      <SectionTitle>Tus clases de hoy</SectionTitle>
      {today.dayOff ? (
        <p className="card flex items-center gap-3 p-4 text-sm text-slate-600">
          <Icon name="calendar" className="size-5 text-brand-600" />
          Hoy no hay clases: {today.dayOff.name}.
        </p>
      ) : today.classes.length === 0 ? (
        <p className="card p-4 text-sm text-slate-500">Hoy no tienes clases en tu horario.</p>
      ) : (
        <ul className="card divide-y divide-slate-100">
          {today.classes.map((c) => (
            <li key={`${c.assignmentId}-${c.startsAt}`} className="flex flex-wrap items-center gap-3 p-4">
              {c.startsAt && (
                <div className="w-14 shrink-0 text-sm tabular-nums text-slate-500">
                  <span className="block font-semibold text-slate-900">{c.startsAt}</span>
                  {c.endsAt}
                </div>
              )}
              <SubjectIcon name={c.subjectName} />
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate font-medium text-slate-900">{c.subjectName}</p>
                <p className="truncate text-sm text-slate-500">
                  {c.sectionLabel}
                  {c.substituting && " · cubres como sustituto"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {c.attendanceTaken ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                    <Icon name="check" className="size-3.5" /> Asistencia
                  </span>
                ) : (
                  <Link
                    href={`/panel/cuaderno/asistencia/${c.sectionId}` as Route}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    Pasar asistencia
                  </Link>
                )}
                <Link
                  href={`/panel/cuaderno/notas/${c.assignmentId}` as Route}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Notas
                </Link>
                <Link
                  href={`/panel/aula/${c.assignmentId}` as Route}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Aula
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Las tarjetas del maestro: su asistencia de hoy, lo que espera nota, su planificación y el cierre. */
function teacherTiles(today: TeacherTodayDto, plans: PlanBoardDto | null): TileData[] {
  const tiles: TileData[] = [];
  // La asistencia se pasa por sección (no por clase): tres materias en el mismo grado son una sola lista.
  const sections = [...new Map(today.classes.map((c) => [c.sectionId, c])).values()];
  const missing = sections.filter((c) => !c.attendanceTaken);
  if (today.dayOff)
    tiles.push({
      icon: "calendar",
      title: "Hoy no hay clases",
      value: today.dayOff.name,
      tone: "none",
      href: "/panel/horario",
      action: "Ver tu horario",
    });
  else if (sections.length)
    tiles.push({
      icon: "clipboard",
      title: "Asistencia de hoy",
      value: `${sections.length - missing.length} de ${sections.length}`,
      progress: (sections.length - missing.length) / sections.length,
      detail: !missing.length
        ? "Ya pasaste la asistencia de todas tus secciones"
        : missing.length <= 2
          ? `Falta ${missing.map((c) => c.sectionLabel).join(" y ")}`
          : `${plural(missing.length, "sección", "secciones")} sin pasar asistencia`,
      tone: missing.length ? "warn" : "ok",
      href:
        missing.length === 1 && missing[0]
          ? (`/panel/cuaderno/asistencia/${missing[0].sectionId}` as Route)
          : ("/panel#clases-de-hoy" as Route),
      action: missing.length === 1 ? "Pasarla ahora" : "Ver tus clases",
      chip: missing.length ? `${plural(missing.length, "sección", "secciones")} sin asistencia` : undefined,
    });

  const total = today.toGradeTotal;
  const only = today.toGrade.length === 1 ? today.toGrade[0] : undefined;
  const tasks = today.toGrade.filter((t) => t.kind === "tarea").length;
  const exams = today.toGrade.length - tasks;
  const listed = today.toGrade.reduce((sum, t) => sum + t.pending, 0);
  tiles.push({
    icon: "check",
    title: "Por calificar",
    value: String(total),
    detail: !total
      ? "No tienes entregas pendientes"
      : only
        ? `${only.title} · ${only.label}`
        : listed < total
          ? "Entregas de varias tareas y exámenes"
          : `Entregas en ${[
              tasks && plural(tasks, "tarea", "tareas"),
              exams && plural(exams, "examen", "exámenes"),
            ]
              .filter(Boolean)
              .join(" y ")}`,
    tone: total ? "warn" : "ok",
    href: only ? toGradeHref(only) : total ? ("/panel#por-calificar" as Route) : "/panel/aula",
    action: !total ? "Ir al aula virtual" : only ? "Calificar" : "Ver la lista",
    chip: total ? `${total} por calificar` : undefined,
  });

  if (plans?.rows.length) {
    const { totals } = plans;
    const toDo = totals.sin_iniciar + totals.borrador + totals.devuelta;
    const delivered = totals.enviada + totals.aprobada;
    const notes = [
      totals.devuelta > 0 && `${plural(totals.devuelta, "devuelta", "devueltas")} con observaciones`,
      totals.atrasadas > 0 && `${plural(totals.atrasadas, "atrasada", "atrasadas")}`,
    ].filter(Boolean);
    tiles.push(
      plans.dayOff
        ? {
            icon: "planner",
            title: "Planificación de la semana",
            value: "Sin clases",
            detail: "Esta semana no se pide planificación",
            tone: "none",
            href: "/panel/planificacion",
            action: "Ver la planificación",
          }
        : {
            icon: "planner",
            title: toDo ? "Planificaciones por hacer" : "Planificación de la semana",
            value: toDo ? String(toDo) : "Al día",
            progress: toDo + delivered ? delivered / (toDo + delivered) : undefined,
            detail: notes.length
              ? notes.join(" · ")
              : `${delivered} de ${toDo + delivered} entregadas · ${totals.enviada} en revisión`,
            tone: totals.atrasadas > 0 ? "bad" : toDo ? "warn" : "ok",
            href: "/panel/planificacion",
            action: toDo ? "Planificar" : "Ver la planificación",
            chip:
              totals.atrasadas > 0
                ? plural(totals.atrasadas, "planificación atrasada", "planificaciones atrasadas")
                : toDo
                  ? plural(toDo, "planificación por hacer", "planificaciones por hacer")
                  : undefined,
          },
    );
  }

  const close = today.close;
  if (close) {
    const soon = close.daysToClose <= 7 && close.complete < close.total;
    tiles.push({
      icon: "grades",
      title: `Cierre de notas · ${close.period.name}`,
      value: close.daysToClose === 0 ? "Hoy" : plural(close.daysToClose, "día", "días"),
      progress: close.total ? close.complete / close.total : undefined,
      detail: `${close.complete} de ${plural(close.total, "clase", "clases")} con las notas completas`,
      tone: close.total && close.complete === close.total ? "ok" : soon ? "warn" : "none",
      href: "/panel/cuaderno",
      action: "Ir a tus notas",
      chip: soon
        ? close.daysToClose === 0
          ? "El cierre de notas es hoy"
          : `Cierre de notas en ${plural(close.daysToClose, "día", "días")}`
        : undefined,
    });
  }
  return tiles.sort(byUrgency);
}

const toGradeHref = (t: TeacherTodayDto["toGrade"][number]) =>
  `/panel/aula/${t.assignmentId}/${t.kind === "examen" ? "examenes" : "tareas"}/${t.id}` as Route;

function ToGrade({ today }: { today: TeacherTodayDto }) {
  return (
    <section id="por-calificar" className="scroll-mt-24 space-y-3">
      <SectionTitle>Por calificar</SectionTitle>
      <ul className="card divide-y divide-slate-100">
        {today.toGrade.map((t) => (
          <li key={`${t.kind}-${t.id}`}>
            <Link href={toGradeHref(t)} className="flex items-center gap-3 p-4 hover:bg-slate-50">
              <span className="grid h-7 min-w-7 place-items-center rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-800">
                {t.pending}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{t.title}</span>
                <span className="block truncate text-sm text-slate-500">
                  {t.kind === "examen" ? "Examen" : "Tarea"} · {t.label}
                </span>
              </span>
              <Icon name="arrow" className="size-5 text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ───────────────────────────── Accesos directos ─────────────────────────────

interface QuickAction {
  href: Route;
  label: string;
  icon: IconName;
}

/** Los accesos directos de cada cargo (en el banner; el primero, resaltado). */
function quickActions(role: string): QuickAction[] {
  const actions: QuickAction[] = [];
  if (role === "superadmin") {
    actions.push({ href: "/panel/colegios", label: "Centros educativos", icon: "building" });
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
}

// Rojo urgente, ámbar pendiente, verde al día; sin estado, el color del colegio.
const TONES: Record<Tone, string> = {
  ok: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
  none: "bg-brand-50 text-brand-700",
};
const STRIPES: Record<Tone, string> = {
  ok: "bg-emerald-500",
  warn: "bg-amber-500",
  bad: "bg-red-500",
  none: "bg-brand-500",
};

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
  return (
    <Link
      href={href}
      className={`card group relative flex flex-col overflow-hidden p-5 pl-6 transition hover:-translate-y-0.5 hover:shadow-md ${span}`}
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${STRIPES[tone]}`} />
      <span className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium text-slate-600">{title}</span>
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
          <Icon name={icon} className="size-5" />
        </span>
      </span>
      <span className="mt-1 block truncate text-3xl font-bold tracking-tight tabular-nums text-slate-900">
        {value}
      </span>
      {progress !== undefined && (
        <span aria-hidden="true" className="mt-3 block h-2 overflow-hidden rounded-full bg-slate-100">
          <span
            className={`block h-full rounded-full ${STRIPES[tone]}`}
            style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }}
          />
        </span>
      )}
      {detail && <span className="mt-2 block text-sm text-slate-500">{detail}</span>}
      {action && (
        <span className="mt-auto pt-3 text-sm font-semibold text-brand-700 group-hover:underline">
          {action} →
        </span>
      )}
    </Link>
  );
}
