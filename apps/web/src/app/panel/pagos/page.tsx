import {
  formatDate,
  formatDay,
  formatLempiras,
  PAYMENT_METHOD_LABELS,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { Kpi } from "@/components/kpi";
import { FilterBar, FilterEmpty, FilterFold, FilterRow, FilterScope } from "@/components/quick-filter";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { cancelFeeAction } from "./actions";
import { FeeForm, RemindAllButton, RemindButton, ReviewReportForms } from "./forms";

export const metadata: Metadata = { title: "Pagos" };

/** Cobros del centro, quién debe (por sección) y los últimos pagos. Secretaría y dirección. */
export default async function PaymentsPage() {
  const session = await requireRole("admin", "secretaria");
  const token = session.accessToken;
  const director = session.user.role === "admin";
  const [balances, fees, recent, grades, sections, reported, fiscal] = await Promise.all([
    academic.balances(token),
    academic.fees(token),
    academic.recentPayments(token),
    academic.listGrades(token),
    academic.listSections(token),
    academic.reportedPayments(token),
    academic.fiscalSettings(token),
  ]);
  const pending = balances.reduce((sum, b) => sum + b.pendingCents, 0);
  const overdue = balances.reduce((sum, b) => sum + b.overdueCents, 0);
  // Lo recibido este mes (hora de Honduras).
  const month = todayInHonduras().slice(0, 7);
  const collected = recent
    .filter(
      (p) =>
        p.status === "confirmado" &&
        todayInHonduras(new Date(p.confirmedAt ?? p.createdAt)).startsWith(month),
    )
    .reduce((sum, p) => sum + p.amountCents, 0);
  // Quién debe, una sección por desplegable (en el orden del centro).
  const bySection = new Map<string, typeof balances>(sections.map((s) => [s.label, []]));
  for (const b of balances) {
    const key = b.sectionLabel ?? "Sin matrícula este año";
    bySection.set(key, [...(bySection.get(key) ?? []), b]);
  }
  const groups = [...bySection.entries()].filter(([, list]) => list.length > 0);
  // Familias con saldo vencido a las que les puede llegar el recordatorio.
  const remindable = balances.filter((b) => b.overdueCents > 0 && b.reachable).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="titulo-pagina">Pagos</h1>
          <p className="mt-1 text-sm text-slate-500">
            Cobros a las familias, quién debe y los pagos recibidos (en la oficina o con tarjeta).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/panel/pagos/recibidos" className="btn-secondary">
            Reporte de lo recibido
          </Link>
          {fiscal.enabled && (
            <Link href="/panel/pagos/facturas" className="btn-secondary">
              Facturas del mes
            </Link>
          )}
          {director && (
            <>
              <Link href="/panel/pagos/facturacion" className="btn-secondary">
                Facturación (CAI)
              </Link>
              <Link href="/panel/pagos/configuracion" className="btn-secondary">
                Configurar pagos
              </Link>
            </>
          )}
        </div>
      </div>

      {fiscal.enabled && fiscal.warnings.length > 0 && (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          role="status"
        >
          <p className="font-semibold">Facturación</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {fiscal.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          {director ? (
            <Link href="/panel/pagos/facturacion" className="mt-2 inline-block font-semibold underline">
              Ir a facturación
            </Link>
          ) : (
            <p className="mt-1 text-xs">Avísale a la dirección.</p>
          )}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          color="amb"
          label="Por cobrar"
          value={formatLempiras(pending)}
          hint={`${balances.length} alumnos con saldo`}
        />
        <Kpi
          label="Vencido"
          value={formatLempiras(overdue)}
          tone={overdue > 0 ? "alert" : "ok"}
          hint="ya pasó la fecha"
        />
        <Kpi
          color="lav"
          label="Recibido este mes"
          value={formatLempiras(collected)}
          hint="pagos confirmados"
        />
        <Kpi
          label="Por confirmar"
          value={String(reported.length)}
          tone={reported.length > 0 ? "alert" : "ok"}
          hint="avisos de depósito o transferencia"
        />
      </section>

      {reported.length > 0 && (
        <section className="space-y-3" id="por-confirmar">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Pagos por confirmar</h2>
            <p className="text-sm text-slate-500">
              Familias que avisaron que depositaron o transfirieron. Búscalo en el estado de cuenta del banco
              (banco, fecha, referencia y monto) y confírmalo: se numera el recibo y el cobro queda pagado.
            </p>
          </div>
          <ul className="grid gap-3 lg:grid-cols-2">
            {reported.map((r) => (
              <li key={r.id} className="card space-y-2 p-4 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link
                    href={`/panel/pagos/alumno/${r.studentId}`}
                    className="font-semibold text-slate-900 hover:underline"
                  >
                    {r.studentName}
                  </Link>
                  <span className="text-base font-semibold tabular-nums">
                    {formatLempiras(r.amountCents)}
                  </span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                  <dt className="text-slate-500">Cómo</dt>
                  <dd>
                    {PAYMENT_METHOD_LABELS[r.method]} · {r.bank}
                  </dd>
                  <dt className="text-slate-500">Referencia</dt>
                  <dd className="font-mono">{r.reference}</dd>
                  <dt className="text-slate-500">Fecha</dt>
                  <dd>{r.paidOn ? formatDay(r.paidOn) : "—"}</dd>
                  <dt className="text-slate-500">Cubre</dt>
                  <dd>{r.items.map((i) => i.name).join(", ")}</dd>
                  <dt className="text-slate-500">Avisó</dt>
                  <dd>
                    {r.byName}
                    {r.sectionLabel && ` · ${r.sectionLabel}`}
                  </dd>
                </dl>
                {r.hasProof ? (
                  <a
                    href={`/panel/pagos/comprobante/${r.id}`}
                    target="_blank"
                    rel="noopener"
                    className="inline-block text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Ver comprobante ↗
                  </a>
                ) : (
                  <p className="text-xs text-amber-700">No subió comprobante.</p>
                )}
                <ReviewReportForms id={r.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Quién debe</h2>
            {remindable > 0 && <RemindAllButton families={remindable} />}
          </div>
          {groups.length === 0 ? (
            <p className="card p-6 text-center text-sm text-slate-500">Nadie tiene cobros pendientes.</p>
          ) : (
            <FilterScope items={balances.map((b) => ({ text: b.studentName }))}>
              <div className="card overflow-hidden">
                <div className="p-3">
                  <FilterBar placeholder="Buscar alumno para registrar su pago" />
                </div>
                {groups.map(([label, list]) => {
                  const late = list.filter((b) => b.overdueCents > 0).length;
                  return (
                    <FilterFold
                      key={label}
                      title={
                        <span>
                          {label}{" "}
                          <span className="font-normal text-slate-500">
                            · {formatLempiras(list.reduce((s, b) => s + b.pendingCents, 0))}
                            {late > 0 && ` · ${late} con saldo vencido`}
                          </span>
                        </span>
                      }
                      items={list.map((b) => ({ text: b.studentName }))}
                    >
                      <ul className="divide-y divide-slate-100">
                        {list.map((b) => (
                          <FilterRow
                            key={b.studentId}
                            as="li"
                            text={b.studentName}
                            className="flex items-center gap-1 pr-2 hover:bg-slate-50"
                          >
                            <Link
                              href={`/panel/pagos/alumno/${b.studentId}`}
                              className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2.5 pl-4 text-sm"
                            >
                              <span className="min-w-0">
                                <span className="block font-medium text-slate-900">{b.studentName}</span>
                                {b.lastReminderAt && (
                                  <span className="block text-xs text-slate-500">
                                    Recordado el {formatDate(b.lastReminderAt)}
                                  </span>
                                )}
                              </span>
                              <span className="text-right tabular-nums">
                                {formatLempiras(b.pendingCents)}
                                {b.overdueCents > 0 && (
                                  <span className="block text-xs text-amber-700">
                                    vencido {formatLempiras(b.overdueCents)}
                                  </span>
                                )}
                              </span>
                            </Link>
                            <RemindButton studentId={b.studentId} reachable={b.reachable} />
                          </FilterRow>
                        ))}
                      </ul>
                    </FilterFold>
                  );
                })}
                <FilterEmpty message="Ningún alumno con saldo coincide." />
              </div>
            </FilterScope>
          )}

          <h2 className="pt-4 font-semibold text-slate-900">Cobros</h2>
          <Fold title="Cobros creados" summary={<FoldTag>{fees.length}</FoldTag>}>
            {fees.length === 0 ? (
              <EmptyState kind="pagos" title="Todavía no hay cobros" framed={false} compact>
                Crea la matrícula o las mensualidades con el formulario «Nuevo cobro».
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100">
                {fees.map((f) => (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                  >
                    <span className="min-w-0">
                      <span
                        className={`block font-medium ${f.cancelled ? "text-slate-400 line-through" : "text-slate-900"}`}
                      >
                        {f.name} · {formatLempiras(f.amountCents)}
                      </span>
                      <span className="text-xs text-slate-500">
                        {f.scopeLabel} · vence {formatDay(f.dueOn)} · {f.paid} de {f.charges} pagados
                      </span>
                    </span>
                    {director && !f.cancelled && f.pendingCents > 0 && (
                      <form action={cancelFeeAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <button
                          type="submit"
                          className="text-xs font-semibold text-slate-500 hover:text-red-700"
                        >
                          Anular lo pendiente
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Fold>

          <Fold title="Últimos pagos" summary={<FoldTag>{recent.length}</FoldTag>}>
            {recent.length === 0 ? (
              <EmptyState kind="pagos" title="Todavía no hay pagos" framed={false} compact>
                Los pagos en la oficina y con tarjeta aparecerán aquí con su recibo.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recent.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/panel/pagos/recibo/${p.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-900">
                          Recibo {p.receiptNumber} · {p.studentName}
                        </span>
                        <span className="text-xs text-slate-500">
                          {PAYMENT_METHOD_LABELS[p.method]}
                          {p.bank && ` · ${p.bank}`}
                          {p.reference && !p.reference.startsWith("PAGO") && ` · Ref. ${p.reference}`} ·{" "}
                          {p.reviewedByName ? `avisó ${p.byName}, confirmó ${p.reviewedByName}` : p.byName}
                          {p.status === "anulado" && " · ANULADO"}
                        </span>
                        {p.reference?.startsWith("PAGO DOBLE") && p.status !== "anulado" && (
                          <span className="mt-0.5 block text-xs font-semibold text-amber-700">
                            Pago doble: revisar la devolución
                          </span>
                        )}
                      </span>
                      <span
                        className={`tabular-nums ${p.status === "anulado" ? "text-slate-400 line-through" : ""}`}
                      >
                        {formatLempiras(p.amountCents)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Fold>
        </div>

        <aside className="card h-fit p-5">
          <h2 className="mb-4 text-[17px] font-bold tracking-tight text-slate-900">Nuevo cobro</h2>
          <FeeForm
            grades={grades.map((g) => ({ value: g.id, label: g.name }))}
            sections={sections.map((s) => ({ value: s.id, label: s.label }))}
            invoicing={fiscal.enabled}
          />
        </aside>
      </div>
    </div>
  );
}
