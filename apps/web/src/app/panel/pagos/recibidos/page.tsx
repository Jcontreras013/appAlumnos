import {
  formatDay,
  formatLempiras,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Kpi } from "@/components/kpi";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { receivedRange } from "./range";

export const metadata: Metadata = { title: "Pagos recibidos" };

/**
 * Lo recibido entre dos fechas (efectivo, depósitos, transferencias y tarjeta), con totales por forma
 * de pago y por banco, para cuadrar con la caja y con el estado de cuenta del banco. Se descarga en
 * Excel (CSV).
 */
export default async function ReceivedPage({ searchParams }: PageProps<"/panel/pagos/recibidos">) {
  const session = await requireRole("admin", "secretaria");
  const query = receivedRange(await searchParams);
  const report = await academic.receivedPayments(session.accessToken, query);
  const csvQuery = new URLSearchParams({
    desde: report.from,
    hasta: report.to,
    ...(query.method ? { forma: query.method } : {}),
  });

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/pagos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Pagos
        </Link>
        <h1 className="titulo-pagina mt-2">Pagos recibidos</h1>
        <p className="mt-1 text-sm text-slate-500">
          Lo que entró entre dos fechas, para cuadrar con la caja y con el estado de cuenta del banco.
        </p>
      </div>

      <form className="card flex flex-wrap items-end gap-3 p-4" method="get">
        <div>
          <label htmlFor="desde" className="label">
            Desde
          </label>
          <input id="desde" name="desde" type="date" defaultValue={report.from} className="input" />
        </div>
        <div>
          <label htmlFor="hasta" className="label">
            Hasta
          </label>
          <input
            id="hasta"
            name="hasta"
            type="date"
            defaultValue={report.to}
            max={todayInHonduras()}
            className="input"
          />
        </div>
        <div>
          <label htmlFor="forma" className="label">
            Forma de pago
          </label>
          <select id="forma" name="forma" defaultValue={query.method ?? ""} className="input">
            <option value="">Todas</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-primary">
          Ver
        </button>
        <a href={`/panel/pagos/recibidos/csv?${csvQuery}`} className="btn-secondary" download>
          Descargar para Excel
        </a>
      </form>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          color="men"
          label="Total recibido"
          value={formatLempiras(report.totalCents)}
          hint={`${report.count} pagos`}
        />
        {report.byMethod.slice(0, 2).map((m) => (
          <Kpi
            key={m.method}
            label={PAYMENT_METHOD_LABELS[m.method]}
            value={formatLempiras(m.totalCents)}
            hint={`${m.count} ${m.count === 1 ? "pago" : "pagos"}`}
          />
        ))}
        {report.voidedCents > 0 && (
          <Kpi
            label="Anulado"
            value={formatLempiras(report.voidedCents)}
            tone="alert"
            hint="no cuenta en el total"
          />
        )}
      </section>

      {report.truncated && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Hay demasiados pagos en este rango: se muestran los primeros. Elige un rango más corto.
        </p>
      )}

      {report.count > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Por forma de pago
            </h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {report.byMethod.map((m) => (
                <li key={m.method} className="flex justify-between gap-3 px-4 py-2">
                  <span>
                    {PAYMENT_METHOD_LABELS[m.method]}{" "}
                    <span className="text-xs text-slate-500">· {m.count}</span>
                  </span>
                  <span className="tabular-nums">{formatLempiras(m.totalCents)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Por banco (o caja)
            </h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {report.byBank.map((b) => (
                <li key={b.bank} className="flex justify-between gap-3 px-4 py-2">
                  <span>
                    {b.bank} <span className="text-xs text-slate-500">· {b.count}</span>
                  </span>
                  <span className="tabular-nums">{formatLempiras(b.totalCents)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <section className="card overflow-hidden">
        {report.payments.length === 0 ? (
          <EmptyState kind="pagos" title="No hay pagos en estas fechas" framed={false} compact>
            Cambia el rango o la forma de pago.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Recibo</th>
                  <th className="px-3 py-2.5 font-semibold">Alumno</th>
                  <th className="px-3 py-2.5 font-semibold">Forma</th>
                  <th className="px-3 py-2.5 font-semibold">Banco · referencia</th>
                  <th className="px-3 py-2.5 font-semibold">Fecha</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.payments.map((p) => {
                  const voided = p.status === "anulado";
                  return (
                    <tr key={p.id} className={voided ? "text-slate-400" : ""}>
                      <td className="px-3 py-2">
                        <Link
                          href={`/panel/pagos/recibo/${p.id}`}
                          className="font-medium text-brand-700 hover:underline"
                        >
                          {p.receiptNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-2">
                        {p.studentName}
                        <span className="block text-xs text-slate-500">
                          {p.items.map((i) => i.name).join(", ")}
                        </span>
                      </td>
                      <td className="px-3 py-2">{PAYMENT_METHOD_LABELS[p.method]}</td>
                      <td className="px-3 py-2">
                        {p.bank ?? "—"}
                        {p.reference && !p.reference.startsWith("PAGO") && (
                          <span className="block font-mono text-xs text-slate-500">{p.reference}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {p.confirmedAt ? formatDay(todayInHonduras(new Date(p.confirmedAt))) : "—"}
                        {p.paidOn && (
                          <span className="block text-xs text-slate-500">depósito {formatDay(p.paidOn)}</span>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${voided ? "line-through" : ""}`}
                      >
                        {formatLempiras(p.amountCents)}
                        {voided && <span className="block text-xs no-underline">anulado</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
