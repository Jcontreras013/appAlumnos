import { formatDay, formatLempiras, todayInHonduras } from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { invoiceMonth, monthLabel } from "./month";

export const metadata: Metadata = { title: "Facturas del mes" };

/** Libro de ventas: las facturas emitidas y anuladas del mes, con los importes para el contador. */
export default async function InvoiceBookPage({ searchParams }: PageProps<"/panel/pagos/facturas">) {
  const session = await requireRole("admin", "secretaria");
  const month = invoiceMonth((await searchParams).mes);
  const book = await academic.invoiceBook(session.accessToken, month);
  const t = book.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/panel/pagos" className="text-sm text-slate-500 hover:text-slate-900">
            ← Pagos
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Facturas de {monthLabel(month)}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {book.issued} {book.issued === 1 ? "emitida" : "emitidas"}
            {book.voided > 0 && ` · ${book.voided} ${book.voided === 1 ? "anulada" : "anuladas"}`}. Los
            totales no cuentan las anuladas.
          </p>
        </div>
        <form className="flex flex-wrap items-end gap-2" action="/panel/pagos/facturas">
          <div>
            <label htmlFor="mes" className="label">
              Mes
            </label>
            <input id="mes" name="mes" type="month" defaultValue={month} className="input" />
          </div>
          <button type="submit" className="btn-secondary">
            Ver
          </button>
          <a href={`/panel/pagos/facturas/csv?mes=${month}`} className="btn-secondary">
            Descargar para Excel
          </a>
        </form>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Exento", t.exemptCents],
          ["Gravado (15 % y 18 %)", t.taxed15Cents + t.taxed18Cents],
          ["ISV cobrado", t.isv15Cents + t.isv18Cents],
          ["Total facturado", t.totalCents],
        ].map(([label, cents]) => (
          <div key={label as string} className="card p-4">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {formatLempiras(cents as number)}
            </p>
          </div>
        ))}
      </section>

      {book.invoices.length === 0 ? (
        <EmptyState kind="general" title="No hay facturas en este mes" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Fecha</th>
                <th className="px-3 py-2 font-semibold">Factura</th>
                <th className="px-3 py-2 font-semibold">Cliente</th>
                <th className="px-3 py-2 text-right font-semibold">Exento</th>
                <th className="px-3 py-2 text-right font-semibold">Gravado</th>
                <th className="px-3 py-2 text-right font-semibold">ISV</th>
                <th className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {book.invoices.map((i) => {
                const voided = i.status === "anulada";
                return (
                  <tr key={i.id} className={voided ? "text-slate-400" : ""}>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {formatDay(todayInHonduras(new Date(i.issuedAt)))}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/panel/pagos/factura/${i.id}` as Route}
                        className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                      >
                        {i.number}
                      </Link>
                      {voided && <span className="ml-2 text-xs font-semibold text-red-700">ANULADA</span>}
                    </td>
                    <td className="px-3 py-2">
                      {i.buyerName}
                      <span className="block text-xs text-slate-500">{i.studentName}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatLempiras(voided ? 0 : i.exemptCents)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatLempiras(voided ? 0 : i.taxed15Cents + i.taxed18Cents)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatLempiras(voided ? 0 : i.isv15Cents + i.isv18Cents)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {formatLempiras(voided ? 0 : i.totalCents)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
