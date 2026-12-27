import {
  formatDate,
  formatDay,
  formatLempiras,
  monthLabel,
  monthPeriodSchema,
  type PlatformBillingSchoolDto,
  shiftMonth,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Kpi } from "@/components/kpi";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { markPendingAction } from "./actions";
import { PaidEditor, PriceEditor, RegisterCharges } from "./editors";

export const metadata: Metadata = { title: "Cobros a colegios" };

const monthHref = (period: string) => `/panel/cobros?mes=${period}` as Route;
const students = (n: number) => `${n.toLocaleString("es-HN")} ${n === 1 ? "alumno" : "alumnos"}`;

export default async function PlatformBillingPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const [session, { mes }] = await Promise.all([requireRole("superadmin"), searchParams]);
  const wanted = monthPeriodSchema.safeParse(mes);
  const dto = await academic.platformBilling(session.accessToken, wanted.success ? wanted.data : undefined);
  const { period, currentPeriod, totals } = dto;
  const today = todayInHonduras();
  const month = monthLabel(period);
  const isFuture = period > currentPeriod;
  // Colegios activos con precio a los que todavía no se les registra el mes.
  const toCharge = dto.schools.filter((s) => s.active && s.priceCents !== null && !s.charge);
  const toChargeCents = toCharge.reduce((acc, s) => acc + (s.estimatedCents ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo-pagina">Cobros a colegios</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            La matrícula activa de cada colegio por su precio por alumno. Cada mes se registra el cobro con
            los alumnos y el precio de ese día. Solo lo ve el equipo de Jc-System: los colegios no ven nada de
            esto.
          </p>
        </div>
        <nav aria-label="Mes" className="flex items-center gap-1 text-sm">
          <Link
            href={monthHref(shiftMonth(period, -1))}
            className="btn-secondary px-3"
            aria-label={`Mes anterior: ${monthLabel(shiftMonth(period, -1))}`}
          >
            ←
          </Link>
          <span className="min-w-[9.5rem] text-center font-bold capitalize text-slate-900">{month}</span>
          {period < currentPeriod ? (
            <Link
              href={monthHref(shiftMonth(period, 1))}
              className="btn-secondary px-3"
              aria-label={`Mes siguiente: ${monthLabel(shiftMonth(period, 1))}`}
            >
              →
            </Link>
          ) : (
            <span className="btn-secondary pointer-events-none px-3 opacity-40" aria-hidden="true">
              →
            </span>
          )}
        </nav>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Matrícula activa hoy"
          value={totals.activeStudents.toLocaleString("es-HN")}
          hint={`En ${totals.schools} ${totals.schools === 1 ? "colegio activo" : "colegios activos"}`}
          color="cie"
        />
        <Kpi
          label="Cobro estimado"
          value={formatLempiras(totals.estimatedCents)}
          hint={
            totals.withoutPrice > 0
              ? `${totals.withoutPrice} ${totals.withoutPrice === 1 ? "colegio" : "colegios"} sin precio`
              : "Matrícula de hoy por su precio"
          }
          color="lav"
        />
        <Kpi
          label={`Pagado · ${month}`}
          value={formatLempiras(totals.paidCents)}
          hint={`De ${formatLempiras(totals.chargedCents)} registrados (${totals.charges} ${
            totals.charges === 1 ? "cobro" : "cobros"
          })`}
          tone="ok"
        />
        <Kpi
          label={`Pendiente · ${month}`}
          value={formatLempiras(totals.pendingCents)}
          hint={
            totals.owedCents > 0
              ? `Y ${formatLempiras(totals.owedCents)} de meses anteriores`
              : "Nada atrasado de meses anteriores"
          }
          color={totals.pendingCents + totals.owedCents > 0 ? "amb" : "men"}
        />
      </div>

      {!isFuture && (
        <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
              Registrar el cobro de {month}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {toCharge.length > 0
                ? `${toCharge.length} ${toCharge.length === 1 ? "colegio con precio todavía no tiene" : "colegios con precio todavía no tienen"} el cobro de este mes: ${formatLempiras(toChargeCents)} con la matrícula de hoy.`
                : totals.charges > 0
                  ? "Todos los colegios con precio ya tienen el cobro de este mes."
                  : "Pon el precio por alumno de cada colegio para poder registrar el cobro."}
            </p>
          </div>
          {toCharge.length > 0 && (
            <RegisterCharges
              period={period}
              label={`Registrar ${toCharge.length === 1 ? "1 cobro" : `${toCharge.length} cobros`}`}
            />
          )}
        </section>
      )}

      <section className="card overflow-hidden">
        {dto.schools.length === 0 ? (
          <EmptyState kind="general" title="Todavía no hay colegios" framed={false}>
            Crea el primero en «Centros educativos».
          </EmptyState>
        ) : (
          <>
            {/* En el celular, cada colegio es una tarjeta; desde tableta, la tabla completa. */}
            <ul className="divide-y divide-slate-100 sm:hidden">
              {dto.schools.map((s) => (
                <SchoolCard key={s.schoolId} school={s} period={period} today={today} isFuture={isFuture} />
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Colegio</th>
                    <th className="px-4 py-3 text-right font-semibold">Matrícula activa</th>
                    <th className="px-4 py-3 text-right font-semibold">Precio por alumno</th>
                    <th className="px-4 py-3 text-right font-semibold">Cobro de {month}</th>
                    <th className="px-4 py-3 font-semibold">Estado</th>
                    <th className="px-4 py-3 text-right font-semibold">Debe de antes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dto.schools.map((s) => (
                    <SchoolRow
                      key={s.schoolId}
                      school={s}
                      period={period}
                      today={today}
                      isFuture={isFuture}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {dto.months.length > 0 && (
        <section className="card overflow-hidden">
          <div className="px-5 pb-2 pt-5">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Historial por mes</h2>
            <p className="mt-1 text-sm text-slate-500">
              Lo registrado y lo pagado de cada mes. Toca un mes para verlo.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-y border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-3 sm:px-4 font-semibold">Mes</th>
                  <th className="hidden px-3 py-3 sm:px-4 text-right font-semibold sm:table-cell">
                    Colegios
                  </th>
                  <th className="hidden px-3 py-3 sm:px-4 text-right font-semibold sm:table-cell">Alumnos</th>
                  <th className="px-3 py-3 sm:px-4 text-right font-semibold">Registrado</th>
                  <th className="px-3 py-3 sm:px-4 text-right font-semibold">Pagado</th>
                  <th className="px-3 py-3 sm:px-4 text-right font-semibold">Pendiente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dto.months.map((m) => {
                  const pending = m.totalCents - m.paidCents;
                  return (
                    <tr key={m.period} className={m.period === period ? "bg-brand-50/60" : ""}>
                      <td className="px-3 py-3 sm:px-4">
                        <Link
                          href={monthHref(m.period)}
                          className="font-semibold capitalize text-brand-700 hover:underline"
                          aria-current={m.period === period ? "page" : undefined}
                        >
                          {monthLabel(m.period)}
                        </Link>
                      </td>
                      <td className="hidden px-3 py-3 sm:px-4 text-right tabular-nums sm:table-cell">
                        {m.schools}
                      </td>
                      <td className="hidden px-3 py-3 sm:px-4 text-right tabular-nums sm:table-cell">
                        {m.students.toLocaleString("es-HN")}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 sm:px-4 text-right tabular-nums">
                        {formatLempiras(m.totalCents)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 sm:px-4 text-right tabular-nums text-emerald-700">
                        {formatLempiras(m.paidCents)}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-3 sm:px-4 text-right tabular-nums ${
                          pending > 0 ? "font-semibold text-amber-700" : "text-slate-400"
                        }`}
                      >
                        {formatLempiras(pending)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

type RowProps = { school: PlatformBillingSchoolDto; period: string; today: string; isFuture: boolean };

function SchoolName({ school: s }: { school: PlatformBillingSchoolDto }) {
  return (
    <>
      <p className="font-medium text-slate-900">{s.schoolName}</p>
      <p className="text-xs text-slate-500">
        {[s.districtName, s.schoolYear ? `Año ${s.schoolYear}` : "Sin año lectivo vigente"]
          .filter(Boolean)
          .join(" · ")}
        {!s.active && (
          <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            Desactivado
          </span>
        )}
      </p>
    </>
  );
}

function PriceCell({ school: s }: { school: PlatformBillingSchoolDto }) {
  return (
    <>
      <p
        className={`tabular-nums ${s.priceCents === null ? "text-slate-400" : "font-semibold text-slate-900"}`}
      >
        {s.priceCents === null ? "Sin precio" : formatLempiras(s.priceCents)}
      </p>
      <div className="mt-0.5">
        <PriceEditor schoolId={s.schoolId} schoolName={s.schoolName} priceCents={s.priceCents} />
      </div>
    </>
  );
}

function ChargeCell({ school: s }: { school: PlatformBillingSchoolDto }) {
  const charge = s.charge;
  if (charge) {
    return (
      <>
        <p className="font-bold tabular-nums text-slate-900">{formatLempiras(charge.totalCents)}</p>
        <p className="text-xs tabular-nums text-slate-500">
          {students(charge.students)} × {formatLempiras(charge.priceCents)}
        </p>
      </>
    );
  }
  if (s.estimatedCents !== null) {
    return (
      <>
        <p className="tabular-nums text-slate-600">{formatLempiras(s.estimatedCents)}</p>
        <p className="text-xs text-slate-500">Estimado con la matrícula de hoy</p>
      </>
    );
  }
  return <span className="text-slate-400">—</span>;
}

function StatusCell({ school: s, period, today, isFuture }: RowProps) {
  const charge = s.charge;
  if (charge?.status === "pagado") {
    return (
      <div className="space-y-1">
        <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
          Pagado el {formatDay(charge.paidOn)}
        </span>
        {charge.note && <p className="max-w-[14rem] truncate text-xs text-slate-500">{charge.note}</p>}
        <form action={markPendingAction}>
          <input type="hidden" name="id" value={charge.id} />
          <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-slate-800">
            Devolver a pendiente
          </button>
        </form>
      </div>
    );
  }
  if (charge) {
    return (
      <div className="space-y-1">
        <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
          Pendiente
        </span>
        <p className="text-xs text-slate-500">Registrado el {formatDate(charge.createdAt)}</p>
        <PaidEditor
          chargeId={charge.id}
          schoolName={s.schoolName}
          period={period}
          totalCents={charge.totalCents}
          today={today}
        />
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
        Sin registrar
      </span>
      {s.active && s.priceCents !== null && !isFuture && (
        <div>
          <RegisterCharges period={period} schoolId={s.schoolId} label="Registrar este cobro" />
        </div>
      )}
    </div>
  );
}

function OwedCell({ school: s }: { school: PlatformBillingSchoolDto }) {
  if (s.owedCents === 0) return <span className="text-slate-400">—</span>;
  return (
    <>
      <p className="font-semibold tabular-nums text-red-700">{formatLempiras(s.owedCents)}</p>
      <p className="text-xs text-slate-500">
        {s.owedMonths === 1 ? "1 mes pendiente" : `${s.owedMonths} meses pendientes`}
      </p>
    </>
  );
}

function SchoolRow(props: RowProps) {
  const s = props.school;
  return (
    <tr className={s.active ? "" : "bg-slate-50 text-slate-400"}>
      <td className="min-w-[13rem] px-4 py-3">
        <SchoolName school={s} />
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
        {s.activeStudents.toLocaleString("es-HN")}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <PriceCell school={s} />
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <ChargeCell school={s} />
      </td>
      <td className="px-4 py-3">
        <StatusCell {...props} />
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <OwedCell school={s} />
      </td>
    </tr>
  );
}

/** La misma fila como tarjeta, para el celular. */
function SchoolCard(props: RowProps) {
  const s = props.school;
  const label = "text-[11px] font-semibold uppercase tracking-wide text-slate-500";
  return (
    <li className={`space-y-3 p-4 text-sm ${s.active ? "" : "bg-slate-50"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <SchoolName school={s} />
        </div>
        <div className="shrink-0 text-right">
          <p className={label}>Matrícula</p>
          <p className="text-lg font-bold tabular-nums text-slate-900">
            {s.activeStudents.toLocaleString("es-HN")}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className={label}>Precio por alumno</p>
          <PriceCell school={s} />
        </div>
        <div>
          <p className={label}>Cobro del mes</p>
          <ChargeCell school={s} />
        </div>
      </div>
      <div className="flex items-start justify-between gap-3">
        <StatusCell {...props} />
        {s.owedCents > 0 && (
          <div className="text-right">
            <p className={label}>Debe de antes</p>
            <OwedCell school={s} />
          </div>
        )}
      </div>
    </li>
  );
}
