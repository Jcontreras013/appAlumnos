import { formatDay, formatLempiras, PAYMENT_METHOD_LABELS, type StudentAccountDto } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { withdrawReportAction } from "./actions";
import { PayOnlineForm, ProofUpload, ReportPaymentForm } from "./forms";
import { BillingForm } from "./invoice-forms";

/**
 * Estado de cuenta de un alumno para quien paga (la familia, o el alumno que responde por sí mismo):
 * lo que debe, pagar con tarjeta si el centro la recibe, avisar que ya pagó por depósito o
 * transferencia (con su comprobante), cómo van esos avisos y sus recibos.
 */
export function AccountCard({ account: a, email }: { account: StudentAccountDto; email: string }) {
  const pending = a.charges.filter((c) => c.status === "pendiente");
  const free = pending.filter((c) => !c.inReview);
  const inReview = pending.filter((c) => c.inReview);
  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-slate-900">
          {a.studentName} <span className="font-normal text-slate-500">· {a.sectionLabel ?? ""}</span>
        </h2>
        <p className={`text-sm font-semibold ${a.overdueCents > 0 ? "text-amber-700" : "text-slate-700"}`}>
          {a.pendingCents > 0 ? `Debe ${formatLempiras(a.pendingCents)}` : "Al día ✓"}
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
                  {c.name} <span className="text-xs text-slate-500">· vence {formatDay(c.dueOn)}</span>
                </span>
                <span className="tabular-nums">{formatLempiras(c.amountCents)}</span>
              </li>
            ))}
            <li className="pt-2 text-xs text-slate-500">
              Paga en la secretaría del centro, o deposita o transfiere y avisa aquí abajo.
            </li>
          </ul>
        ))}

      {free.length > 0 && (
        <details
          className="rounded-lg border border-slate-200"
          open={!a.onlinePayments && a.reports.length === 0}
        >
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-brand-700">
            ¿Ya pagaste por depósito o transferencia? Avisa al centro
          </summary>
          <div className="border-t border-slate-100 p-3">
            <ReportPaymentForm studentId={a.studentId} charges={free} bankInfo={a.bankInfo} />
          </div>
        </details>
      )}

      {inReview.length > 0 && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          En revisión: {inReview.map((c) => c.name).join(", ")}. El centro está confirmando tu pago en el
          banco.
        </p>
      )}

      {a.reports.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Avisos de pago
          </h3>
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
                    {PAYMENT_METHOD_LABELS[r.method]} · {r.bank} · Ref. {r.reference}
                  </span>
                  <span className="tabular-nums">{formatLempiras(r.amountCents)}</span>
                </div>
                <p className="text-xs text-slate-500">
                  {r.items.map((i) => i.name).join(", ")}
                  {r.paidOn && ` · pagado el ${formatDay(r.paidOn)}`}
                </p>
                {r.status === "reportado" ? (
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-xs font-semibold text-sky-700">En revisión</span>
                    {r.hasProof ? (
                      <a
                        href={`/panel/pagos/comprobante/${r.id}`}
                        target="_blank"
                        rel="noopener"
                        className="text-xs text-brand-700 hover:underline"
                      >
                        Ver comprobante
                      </a>
                    ) : (
                      <span className="text-xs text-amber-700">Sin comprobante</span>
                    )}
                    <ProofUpload
                      paymentId={r.id}
                      label={r.hasProof ? "Cambiar comprobante" : "Subir comprobante"}
                    />
                    <form action={withdrawReportAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button
                        type="submit"
                        className="text-xs font-semibold text-slate-500 hover:text-red-700"
                      >
                        Quitar aviso
                      </button>
                    </form>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-red-800">
                    <strong>No se confirmó:</strong> {r.rejectReason} Si sí pagaste, vuelve a avisar con los
                    datos correctos o comunícate con la secretaría.
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {a.payments.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Recibos</h3>
          <ul className="space-y-1 text-sm">
            {a.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <Link href={`/panel/pagos/recibo/${p.id}`} className="text-brand-700 hover:underline">
                  Recibo {p.receiptNumber} · {PAYMENT_METHOD_LABELS[p.method]}
                  {p.status === "anulado" && " (anulado)"}
                </Link>
                {p.invoice?.status === "emitida" && (
                  <Link
                    href={`/panel/pagos/factura/${p.invoice.id}` as Route}
                    className="font-mono text-xs text-brand-700 hover:underline"
                  >
                    Factura {p.invoice.number}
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
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Factura</h3>
          <BillingForm studentId={a.studentId} billing={a.billing} />
        </div>
      )}
    </section>
  );
}
