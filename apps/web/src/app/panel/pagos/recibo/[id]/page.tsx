import { formatLempiras, isBankMethod } from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { formatDateIn, formatDayIn } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";
import { ProofUpload } from "../../forms";
import { IssueInvoiceForm } from "../../invoice-forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).pay.receiptPage.title };
}

/** Recibo de pago, listo para imprimir. La oficina, la familia del alumno o el alumno que paga lo suyo. */
export default async function ReceiptPage({ params, searchParams }: PageProps<"/panel/pagos/recibo/[id]">) {
  const session = await requireRole("admin", "secretaria", "padre", "estudiante");
  const { id } = await params;
  const { nuevo, sinfoto } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const p = await academic.payment(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  });
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.pay.receiptPage;
  const family = session.user.role === "padre";
  const office = session.user.role === "admin" || session.user.role === "secretaria";
  const when = p.confirmedAt ?? p.createdAt;
  // Sin factura vigente: la oficina la puede emitir (si el centro factura con CAI).
  const needsInvoice =
    office &&
    p.status === "confirmado" &&
    (!p.invoice || p.invoice.status === "anulada") &&
    !p.reference?.includes("PAGO DE PRUEBA");
  const [fiscal, account] = needsInvoice
    ? await Promise.all([
        academic.fiscalSettings(session.accessToken),
        academic.studentAccount(session.accessToken, p.studentId),
      ])
    : [null, null];
  const billingLabel = account?.billing.name
    ? `${account.billing.name}${account.billing.rtn ? ` (RTN ${account.billing.rtn})` : ""}`
    : "Consumidor final";

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link
          href={
            session.user.role === "estudiante"
              ? "/panel/pagos/mis-pagos"
              : family
                ? "/panel/pagos/familia"
                : `/panel/pagos/alumno/${p.studentId}`
          }
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← {family ? t.backFamily : session.user.role === "estudiante" ? t.backStudent : "Estado de cuenta"}
        </Link>
        <PrintButton />
      </div>
      {nuevo && (
        <p
          role="status"
          className="rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900 print:hidden"
        >
          Pago registrado.
          {sinfoto && " La foto del comprobante no subió: puedes subirla otra vez aquí abajo."}
        </p>
      )}
      <article className="card space-y-5 p-6 print:border-0 print:shadow-none">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-lg font-semibold text-slate-900">{session.school?.name}</p>
            <p className="text-sm text-slate-500">{t.heading}</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-slate-500">{t.number}</p>
            <p className="text-2xl font-bold tabular-nums text-slate-900">{p.receiptNumber}</p>
          </div>
        </header>
        {p.status === "anulado" && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
            {t.voided(p.voidReason ?? "")}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-slate-500">{t.student}</dt>
            <dd className="font-medium text-slate-900">{p.studentName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{t.section}</dt>
            <dd className="font-medium text-slate-900">{p.sectionLabel ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{t.date}</dt>
            <dd className="font-medium text-slate-900">{formatDateIn(locale, when)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">{t.method}</dt>
            <dd className="font-medium text-slate-900">
              {all.pay.methods[p.method]}
              {p.bank && ` · ${p.bank}`}
            </dd>
          </div>
          {p.reference && (
            <div>
              <dt className="text-slate-500">{t.reference}</dt>
              <dd className="font-medium text-slate-900">{p.reference}</dd>
            </div>
          )}
          {p.paidOn && (
            <div>
              <dt className="text-slate-500">
                {p.method === "transferencia" ? t.transferredOn : t.depositedOn}
              </dt>
              <dd className="font-medium text-slate-900">{formatDayIn(locale, p.paidOn)}</dd>
            </div>
          )}
        </dl>
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2 font-semibold">{t.item}</th>
              <th className="py-2 text-right font-semibold">{t.amount}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {p.items.map((i) => (
              <tr key={i.name}>
                <td className="py-2">{i.name}</td>
                <td className="py-2 text-right tabular-nums">{formatLempiras(i.amountCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-300">
              <td className="py-2 font-semibold">{t.total}</td>
              <td className="py-2 text-right text-base font-bold tabular-nums">
                {formatLempiras(p.amountCents)}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="text-xs text-slate-500">
          {p.method === "tarjeta"
            ? t.paidOnline(p.byName)
            : p.reviewedByName
              ? t.reportedBy(p.byName, p.reviewedByName)
              : t.receivedBy(p.byName)}
        </p>
      </article>
      {p.invoice && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm print:hidden">
          <p className="text-slate-700">
            {p.invoice.status === "emitida" ? t.invoice : t.invoiceVoided}{" "}
            <span className="font-mono font-semibold text-slate-900">{p.invoice.number}</span>
          </p>
          <Link
            href={`/panel/pagos/factura/${p.invoice.id}` as Route}
            className="font-semibold text-brand-700 hover:underline"
          >
            {p.invoice.status === "emitida" ? t.viewInvoice : t.viewVoided}
          </Link>
        </div>
      )}
      {needsInvoice && fiscal?.enabled && (
        <section className="card space-y-3 p-4 print:hidden">
          <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
            {p.invoice ? "Emitir otra factura" : "Este pago todavía no tiene factura"}
          </h2>
          {fiscal.activeRangeId ? (
            <IssueInvoiceForm paymentId={p.id} billing={billingLabel} />
          ) : (
            <p className="text-sm text-amber-800">{fiscal.warnings[0]}</p>
          )}
        </section>
      )}
      {isBankMethod(p.method) && (
        <div className="flex flex-wrap items-center gap-4 text-sm print:hidden">
          {p.hasProof && (
            <a
              href={`/panel/pagos/comprobante/${p.id}`}
              target="_blank"
              rel="noopener"
              className="font-semibold text-brand-700 hover:underline"
            >
              {t.bankProof}
            </a>
          )}
          {office && p.status === "confirmado" && (
            <ProofUpload
              paymentId={p.id}
              label={p.hasProof ? "Cambiar comprobante" : "Adjuntar foto del comprobante"}
            />
          )}
        </div>
      )}
    </div>
  );
}
