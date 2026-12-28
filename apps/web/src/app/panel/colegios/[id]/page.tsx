import {
  formatDate,
  formatDay,
  formatLempiras,
  monthLabel,
  monthOf,
  type PlatformSchoolDetailDto,
  type PlatformSchoolUsageDto,
  ROLE_LABELS,
  type Role,
  SCHOOL_HEALTH_LABELS,
  schoolHealth,
  todayInHonduras,
  whatsappLink,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Kpi } from "@/components/kpi";
import { SchoolLogo } from "@/components/school-logo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { markPendingAction } from "../../cobros/actions";
import { PaidEditor, PriceEditor, RegisterCharges } from "../../cobros/editors";
import { HEALTH_PILL, plural, sinceLabel, statementMessage } from "../platform";
import { deleteNoteAction } from "./actions";
import { ContactEditor, NoteForm } from "./editors";

export const metadata: Metadata = { title: "Ficha del colegio" };

/** Orden de los cargos en la tabla de uso: primero quien dirige, al final familias y alumnos. */
const ROLE_ORDER: Role[] = [
  "admin",
  "coordinador",
  "secretaria",
  "finanzas",
  "docente",
  "enfermeria",
  "psicologia",
  "padre",
  "estudiante",
];

export default async function SchoolFilePage({ params }: PageProps<"/panel/colegios/[id]">) {
  const session = await requireRole("superadmin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const missing = (err: unknown) => {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  };
  const [detail, usage] = await Promise.all([
    academic.platformSchool(session.accessToken, id).catch(missing),
    identity.platformSchoolUsage(session.accessToken, id).catch(missing),
  ]);
  const { school, signals, contact, notes, billing } = detail;
  const today = todayInHonduras();
  const teachers = usage.roles.find((r) => r.role === "docente");
  const health = schoolHealth({
    now: new Date(),
    active: school.active,
    lastActiveAt: usage.lastActiveAt,
    inClassPeriod: signals.inClassPeriod,
    sections: signals.sections,
    sectionsWithAttendance7d: signals.sectionsWithAttendance7d,
    teachers: teachers?.accounts ?? 0,
    teachersActive7d: teachers?.active7d ?? 0,
    owedMonths: billing.overdueMonths,
  });
  const currentPeriod = monthOf(today);
  const hasCurrent = billing.charges.some((c) => c.period === currentPeriod);
  const message = statementMessage(detail);
  const statement = `/panel/colegios/${id}/estado-de-cuenta` as Route;

  return (
    <div className="space-y-6">
      <Link href="/panel/colegios" className="text-sm text-slate-500 hover:text-slate-900">
        ← Centros educativos
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <SchoolLogo school={school} scoped className="size-14" />
          <div className="min-w-0">
            <h1 className="titulo-pagina break-words">{school.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${HEALTH_PILL[health.level]}`}
              >
                {SCHOOL_HEALTH_LABELS[health.level]}
              </span>
              {school.districtName && <span>{school.districtName}</span>}
              <span aria-hidden>·</span>
              <span>Alta: {formatDate(school.createdAt)}</span>
              {!school.active && <span className="font-semibold text-slate-700">· Desactivado</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={statement} className="btn-primary">
            Estado de cuenta
          </Link>
          {school.active && (
            <Link href={`/panel/colegios?soporte=${id}#modo-soporte`} className="btn-secondary">
              Entrar como soporte
            </Link>
          )}
        </div>
      </header>

      {health.reasons.length > 0 && (
        <section
          aria-label="Por qué revisar este colegio"
          className={`rounded-2xl px-4 py-3 text-sm ring-1 ring-inset ${HEALTH_PILL[health.level]}`}
        >
          <p className="font-bold">
            {health.level === "riesgo" ? "Este colegio está en riesgo" : "Para revisar"}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {health.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Matrícula activa"
          value={signals.activeStudents.toLocaleString("es-HN")}
          hint={signals.schoolYear ? `Año ${signals.schoolYear.name}` : "Sin año lectivo vigente"}
        />
        <Kpi
          label="Entraron esta semana"
          value={usage.active7d.toLocaleString("es-HN")}
          hint={`Último uso: ${sinceLabel(usage.lastActiveAt).toLowerCase()}`}
          color="lav"
        />
        <Kpi
          label="Asistencia esta semana"
          value={signals.sections ? `${signals.sectionsWithAttendance7d} de ${signals.sections}` : "—"}
          hint={signals.inClassPeriod ? "secciones que la tomaron" : "Hoy no hay clases"}
          tone={signals.inClassPeriod && signals.sectionsWithAttendance7d === 0 ? "alert" : "ok"}
        />
        <Kpi
          label="Pendiente de pago"
          value={formatLempiras(billing.pendingCents).replace(" ", "\u00a0")}
          hint={billing.pendingMonths ? plural(billing.pendingMonths, "mes", "meses") : "Al día"}
          tone={billing.overdueMonths > 0 ? "alert" : "neutral"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <UsageCard usage={usage} detail={detail} />

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
              <div>
                <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Cobros</h2>
                <p className="text-sm text-slate-500">
                  {billing.priceCents === null
                    ? "Sin precio: no se le cobra."
                    : `${formatLempiras(billing.priceCents)} por alumno al mes · pagado en total ${formatLempiras(billing.paidCents)}`}{" "}
                  <PriceEditor schoolId={id} schoolName={school.name} priceCents={billing.priceCents} />
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                {billing.priceCents !== null && !hasCurrent && school.active && (
                  <RegisterCharges
                    period={currentPeriod}
                    schoolId={id}
                    label={`Registrar ${monthLabel(currentPeriod)}`}
                  />
                )}
                {billing.pendingMonths > 0 && (
                  <Link
                    href={`/panel/avisos-colegios?colegio=${id}&cobro=1` as Route}
                    className="text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Recordar el pago en CONECTA
                  </Link>
                )}
              </div>
            </div>
            {billing.charges.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">Todavía no tiene cobros registrados.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {billing.charges.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold capitalize text-slate-900">{monthLabel(c.period)}</p>
                      <p className="text-xs text-slate-500">
                        {plural(c.students, "alumno", "alumnos")} × {formatLempiras(c.priceCents)}
                        {c.note && ` · ${c.note}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="font-bold tabular-nums text-slate-900">
                        {formatLempiras(c.totalCents)}
                      </span>
                      {c.status === "pagado" ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          Pagado {c.paidOn && formatDay(c.paidOn)}
                        </span>
                      ) : (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            c.period < currentPeriod ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {c.period < currentPeriod ? "Atrasado" : "Pendiente"}
                        </span>
                      )}
                      <Link
                        href={`/panel/colegios/${id}/recibo/${c.id}` as Route}
                        className="text-xs font-semibold text-brand-700 hover:underline"
                      >
                        {c.status === "pagado" ? "Recibo" : "Aviso de cobro"}
                      </Link>
                      {c.status === "pendiente" ? (
                        <PaidEditor
                          chargeId={c.id}
                          schoolName={school.name}
                          period={c.period}
                          totalCents={c.totalCents}
                          today={today}
                        />
                      ) : (
                        <form action={markPendingAction}>
                          <input type="hidden" name="id" value={c.id} />
                          <button
                            type="submit"
                            className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                          >
                            Volver a pendiente
                          </button>
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Contacto para cobros</h2>
              <ContactEditor schoolId={id} schoolName={school.name} contact={contact} />
            </div>
            {contact &&
            (contact.contactName || contact.contactPhone || contact.contactEmail || contact.city) ? (
              <dl className="mt-3 space-y-1.5 text-sm">
                {contact.contactName && (
                  <dd className="font-semibold text-slate-900">{contact.contactName}</dd>
                )}
                {contact.contactPhone && (
                  <dd className="tabular-nums text-slate-700">
                    {contact.contactPhone.replace(/^(\d{4})(\d{4})$/, "$1-$2")}
                  </dd>
                )}
                {contact.contactEmail && <dd className="break-all text-slate-700">{contact.contactEmail}</dd>}
                {contact.city && <dd className="text-slate-500">{contact.city}</dd>}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Sin contacto todavía. Agrégalo para mandar el estado de cuenta por WhatsApp o correo.
              </p>
            )}
            {(contact?.contactPhone || contact?.contactEmail) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {contact.contactPhone && (
                  <a
                    href={whatsappLink(contact.contactPhone, message)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary text-xs"
                  >
                    WhatsApp
                  </a>
                )}
                {contact.contactEmail && (
                  <a
                    href={`mailto:${contact.contactEmail}?subject=${encodeURIComponent(`Estado de cuenta de ${school.name} · CONECTA`)}&body=${encodeURIComponent(message)}`}
                    className="btn-secondary text-xs"
                  >
                    Correo
                  </a>
                )}
              </div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Dirección en CONECTA</h2>
            {usage.directors.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">El colegio no tiene dirección con acceso.</p>
            ) : (
              <ul className="mt-3 space-y-3 text-sm">
                {usage.directors.map((d) => (
                  <li key={`${d.name}-${d.login}`}>
                    <p className="font-semibold text-slate-900">{d.name}</p>
                    <p className="break-all text-xs text-slate-500">
                      {d.login ?? "—"} · último uso: {sinceLabel(d.lastActiveAt).toLowerCase()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Notas del equipo</h2>
            <p className="mb-3 mt-1 text-sm text-slate-500">
              Llamadas, acuerdos y pendientes. El colegio no las ve.
            </p>
            <NoteForm schoolId={id} />
            {notes.length > 0 && (
              <ul className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                {notes.map((n) => (
                  <li key={n.id} className="text-sm">
                    <p className="whitespace-pre-line text-slate-800">{n.body}</p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {n.authorName} · {formatDate(n.createdAt)}
                      </span>
                      <form action={deleteNoteAction}>
                        <input type="hidden" name="id" value={id} />
                        <input type="hidden" name="noteId" value={n.id} />
                        <button type="submit" className="font-semibold hover:text-red-700">
                          Borrar
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function UsageCard({ usage, detail }: { usage: PlatformSchoolUsageDto; detail: PlatformSchoolDetailDto }) {
  const { signals } = detail;
  const roles = [...usage.roles].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const facts: Array<[string, string]> = [
    ["Última asistencia", signals.lastAttendanceOn ? formatDay(signals.lastAttendanceOn) : "Nunca"],
    ["Días con asistencia (14 días)", String(signals.attendanceDays14d)],
    ["Actividades para notas (30 días)", String(signals.activities30d)],
    ["Tareas del aula virtual (30 días)", String(signals.tasks30d)],
    ["Secciones del año", String(signals.sections)],
    ["Maestros con clases", String(signals.teachers)],
  ];
  return (
    <section className="card overflow-hidden">
      <div className="border-b border-slate-200 px-4 py-3 sm:px-5">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Uso de CONECTA</h2>
        <p className="text-sm text-slate-500">
          Cuentas por cargo, quién ya entró y quién lo usó esta semana.
        </p>
      </div>
      {roles.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">El colegio todavía no tiene cuentas.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2.5 font-semibold sm:px-5">Cargo</th>
              <th className="px-3 py-2.5 text-right font-semibold">Cuentas</th>
              <th className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">Ya entraron</th>
              <th className="px-3 py-2.5 text-right font-semibold sm:pr-5">Esta semana</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {roles.map((r) => (
              <tr key={r.role}>
                <td className="px-3 py-2.5 font-medium text-slate-900 sm:px-5">{ROLE_LABELS[r.role]}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.accounts}</td>
                <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{r.inUse}</td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 sm:pr-5">
                  {r.active7d}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200 px-4 py-4 text-sm sm:grid-cols-3 sm:px-5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
