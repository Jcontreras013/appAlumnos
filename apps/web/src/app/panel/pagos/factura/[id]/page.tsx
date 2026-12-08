import {
  formatDate,
  formatDay,
  formatLempiras,
  formatRtn,
  type InvoiceDto,
  TAX_KIND_SHORT,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { VoidInvoiceForm } from "../../invoice-forms";

export const metadata: Metadata = { title: "Factura" };

function Amount({ label, cents, strong = false }: { label: string; cents: number; strong?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-4 py-0.5 ${strong ? "border-t border-slate-300 pt-1.5 text-base font-bold" : ""}`}
    >
      <dt className={strong ? "text-slate-900" : "text-slate-600"}>{label}</dt>
      <dd className="tabular-nums text-slate-900">{formatLempiras(cents)}</dd>
    </div>
  );
}

/** La factura tal como se imprime: con todo lo que pide el Régimen de Facturación. */
function InvoiceSheet({ inv, copy }: { inv: InvoiceDto; copy: "original" | "copia" }) {
  const issuer = inv.issuer;
  return (
    <article
      className={`card relative space-y-4 p-6 text-sm print:border-0 print:p-0 print:shadow-none ${copy === "original" ? "print:break-after-page" : ""}`}
    >
      {inv.status === "anulada" && (
        <p
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/3 -rotate-12 text-center text-6xl font-black tracking-widest text-red-600/20"
        >
          ANULADA
        </p>
      )}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-0.5">
          <p className="text-lg font-semibold text-slate-900">{issuer.legalName}</p>
          {issuer.tradeName && <p className="text-slate-700">{issuer.tradeName}</p>}
          <p className="text-slate-600">RTN: {formatRtn(issuer.rtn)}</p>
          <p className="text-slate-600">{issuer.address}</p>
          <p className="text-slate-600">
            Tel. {issuer.phone}
            {issuer.email && ` · ${issuer.email}`}
          </p>
        </div>
        <div className="space-y-0.5 text-right">
          <p className="text-xl font-bold tracking-wide text-slate-900">FACTURA</p>
          <p className="font-mono text-base font-semibold text-slate-900">N.º {inv.number}</p>
          <p className="text-slate-600">Fecha de emisión: {formatDate(inv.issuedAt)}</p>
        </div>
      </header>
      <p className="font-mono text-xs text-slate-700">CAI: {inv.cai}</p>

      <dl className="grid gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-slate-500">Cliente</dt>
          <dd className="font-medium text-slate-900">{inv.buyerName}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">RTN del cliente</dt>
          <dd className="font-medium text-slate-900">{inv.buyerRtn ? formatRtn(inv.buyerRtn) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Alumno</dt>
          <dd className="font-medium text-slate-900">{inv.studentName}</dd>
        </div>
        {inv.receiptNumber !== null && (
          <div>
            <dt className="text-xs text-slate-500">Recibo</dt>
            <dd className="font-medium text-slate-900">N.º {inv.receiptNumber}</dd>
          </div>
        )}
      </dl>
      <dl className="grid gap-1 text-xs text-slate-600 sm:grid-cols-3">
        <div>
          <dt>N.º correlativo de orden de compra exenta</dt>
          <dd className="font-medium text-slate-900">{inv.exemptOrder ?? "—"}</dd>
        </div>
        <div>
          <dt>N.º correlativo de constancia de registro de exonerado</dt>
          <dd className="font-medium text-slate-900">{inv.exoneratedRecord ?? "—"}</dd>
        </div>
        <div>
          <dt>N.º identificativo del registro de la SAG</dt>
          <dd className="font-medium text-slate-900">{inv.sagRecord ?? "—"}</dd>
        </div>
      </dl>

      <table className="w-full">
        <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-2 font-semibold">Cant.</th>
            <th className="py-2 font-semibold">Descripción</th>
            <th className="py-2 text-right font-semibold">Precio</th>
            <th className="py-2 text-right font-semibold">Desc.</th>
            <th className="py-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {inv.lines.map((l) => (
            <tr key={`${l.description}-${l.totalCents}`}>
              <td className="py-2 tabular-nums">{l.quantity}</td>
              <td className="py-2">
                {l.description}{" "}
                <span
                  className="text-xs text-slate-500"
                  title={l.taxKind === "exento" ? "Exento" : "Gravado"}
                >
                  ({TAX_KIND_SHORT[l.taxKind]})
                </span>
              </td>
              <td className="py-2 text-right tabular-nums">{formatLempiras(l.unitCents)}</td>
              <td className="py-2 text-right tabular-nums">{formatLempiras(l.discountCents)}</td>
              <td className="py-2 text-right tabular-nums">{formatLempiras(l.totalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap items-start justify-between gap-6">
        <p className="max-w-xs text-xs text-slate-500">
          E: exento · G15: gravado 15 % · G18: gravado 18 % (los montos gravados incluyen el ISV).
        </p>
        <dl className="w-full max-w-xs">
          <Amount label="Descuentos y rebajas" cents={inv.discountCents} />
          <Amount label="Importe exonerado" cents={inv.exoneratedCents} />
          <Amount label="Importe exento" cents={inv.exemptCents} />
          <Amount label="Importe gravado 15 %" cents={inv.taxed15Cents} />
          <Amount label="Importe gravado 18 %" cents={inv.taxed18Cents} />
          <Amount label="ISV 15 %" cents={inv.isv15Cents} />
          <Amount label="ISV 18 %" cents={inv.isv18Cents} />
          <Amount label="Total a pagar" cents={inv.totalCents} strong />
        </dl>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-800">Son: {inv.amountInWords}</p>

      {inv.status === "anulada" && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-800">
          FACTURA ANULADA{inv.voidReason ? `: ${inv.voidReason}` : ""}
          {inv.voidedByName && <span className="font-normal"> · {inv.voidedByName}</span>}
        </p>
      )}

      <footer className="space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-600">
        <p>
          Rango autorizado: del {inv.rangeFrom} al {inv.rangeTo}
        </p>
        <p>Fecha límite de emisión: {formatDay(inv.deadline)}</p>
        <p className="font-semibold text-slate-800">
          {copy === "original" ? "Original: Cliente" : "Copia: Obligado tributario emisor"}
        </p>
        <p className="text-center font-semibold text-slate-700">
          La factura es beneficio de todos, «exíjala».
        </p>
      </footer>
    </article>
  );
}

/** Una factura con CAI, lista para imprimir (original y copia). La oficina, o la familia si es suya. */
export default async function InvoicePage({ params }: PageProps<"/panel/pagos/factura/[id]">) {
  const session = await requireRole("admin", "secretaria", "padre", "estudiante");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const inv = await academic.invoice(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  });
  const director = session.user.role === "admin";

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {inv.paymentId ? (
          <Link
            href={`/panel/pagos/recibo/${inv.paymentId}` as Route}
            className="text-sm text-slate-500 hover:text-slate-900"
          >
            ← Recibo
          </Link>
        ) : (
          <span />
        )}
        <PrintButton />
      </div>
      <InvoiceSheet inv={inv} copy="original" />
      {/* Al imprimir sale también la copia para el archivo del centro. */}
      <div className="hidden print:block">
        <InvoiceSheet inv={inv} copy="copia" />
      </div>
      {director && inv.status === "emitida" && (
        <div className="card p-4 print:hidden">
          <VoidInvoiceForm id={inv.id} />
        </div>
      )}
    </div>
  );
}
