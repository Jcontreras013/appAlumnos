import { formatLempiras, type StudentAccountDto } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { formatDayIn } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";
import { withdrawReportAction } from "./actions";
import { PayOnlineForm, ProofUpload, ReportPaymentForm } from "./forms";
import { BillingForm } from "./invoice-forms";

/**
 * Estado de cuenta de un alumno para quien paga (la familia, o el alumno que responde por sí mismo):
 * lo que debe, pagar con tarjeta si el centro la recibe, avisar que ya pagó por depósito o
 * transferencia (con su comprobante), cómo van esos avisos y sus recibos.
 */
export async function AccountCard({ account: a, email }: { account: StudentAccountDto; email: string }) {
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.pay;
  const day = (iso: string) => formatDayIn(locale, iso);
  const pending = a.charges.filter((c) => c.status === "pendiente");
  const free = pending.filter((c) => !c.inReview);
  const inReview = pending.filter((c) => c.inReview);
  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
          {a.studentName} <span className="font-normal text-slate-500">· {a.sectionLabel ?? ""}</span>
        </h2>
        <p className={`text-sm font-semibold ${a.overdueCents > 0 ? "text-amber-700" : "text-slate-700"}`}>
          {a.pendingCents > 0 ? t.owes(formatLempiras(a.pendingCents)) : t.upToDate}
        </p>
      </div>

      {free.length > 0 &&
        (a.onlinePayments ? (
          <PayOnlineForm studentId={a.studentId} charges={free} email={email} />
        ) : (
          <ul className="space-y-1 text-sm">
            {free.map((c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span>
                  {c.name} <span className="text-xs text-slate-500">· {t.dueOn(day(c.dueOn))}</span>
                </span>
                <span className="tabular-nums">{formatLempiras(c.amountCents)}</span>
              </li>
            ))}
            <li className="pt-2 text-xs text-slate-500">{t.payAtOffice}</li>
          </ul>
        ))}

      {free.length > 0 && (
        <details
          className="rounded-lg border border-slate-200"
          open={!a.onlinePayments && a.reports.length === 0}
        >
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-brand-700">
            {t.alreadyPaid}
          </summary>
          <div className="border-t border-slate-100 p-3">
            <ReportPaymentForm studentId={a.studentId} charges={free} bankInfo={a.bankInfo} />
          </div>
        </details>
      )}

      {inReview.length > 0 && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          {t.inReview(inReview.map((c) => c.name).join(", "))}
        </p>
      )}

      {a.reports.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.reports}</h3>
          <ul className="space-y-2">
            {a.reports.map((r) => (
              <li
                key={r.id}
                className={`rounded-lg border px-3 py-2 text-sm ${
                  r.status === "rechazado" ? "border-red-200 bg-red-50" : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">
                    {t.methods[r.method]} · {r.bank} · {t.reference(r.reference ?? "")}
                  </span>
                  <span className="tabular-nums">{formatLempiras(r.amountCents)}</span>
                </div>
                <p className="text-xs text-slate-500">
                  {r.items.map((i) => i.name).join(", ")}
                  {r.paidOn && t.paidOn(day(r.paidOn))}
                </p>
                {r.status === "reportado" ? (
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-xs font-semibold text-sky-700">{t.reviewing}</span>
                    {r.hasProof ? (
                      <a
                        href={`/panel/pagos/comprobante/${r.id}`}
                        target="_blank"
                        rel="noopener"
                        className="text-xs text-brand-700 hover:underline"
                      >
                        {t.viewProof}
                      </a>
                    ) : (
                      <span className="text-xs text-amber-700">{t.noProof}</span>
                    )}
                    <ProofUpload paymentId={r.id} label={r.hasProof ? t.changeProof : t.uploadProof} />
                    <form action={withdrawReportAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button
                        type="submit"
                        className="text-xs font-semibold text-slate-500 hover:text-red-700"
                      >
                        {t.withdraw}
                      </button>
                    </form>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-red-800">
                    <strong>{t.notConfirmed}</strong> {r.rejectReason} {t.notConfirmedHelp}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {a.payments.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.receipts}</h3>
          <ul className="space-y-1 text-sm">
            {a.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <Link href={`/panel/pagos/recibo/${p.id}`} className="text-brand-700 hover:underline">
                  {t.receipt(p.receiptNumber ?? "")} · {t.methods[p.method]}
                  {p.status === "anulado" && t.voided}
                </Link>
                {p.invoice?.status === "emitida" && (
                  <Link
                    href={`/panel/pagos/factura/${p.invoice.id}` as Route}
                    className="font-mono text-xs text-brand-700 hover:underline"
                  >
                    {t.invoice(p.invoice.number)}
                  </Link>
                )}
                <span className="ml-auto tabular-nums">{formatLempiras(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {a.invoicing && (
        <div className="border-t border-slate-100 pt-3">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t.invoiceTitle}
          </h3>
          <BillingForm studentId={a.studentId} billing={a.billing} />
        </div>
      )}
    </section>
  );
}
