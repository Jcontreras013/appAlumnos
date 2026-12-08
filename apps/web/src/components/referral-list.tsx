import { formatDate, REFERRAL_STATUS_LABELS, type ReferralDto, type ReferralStatus } from "@escolar/shared";
import type { ReactNode } from "react";

const TONE: Record<ReferralStatus, string> = {
  pendiente: "bg-amber-50 text-amber-800",
  en_atencion: "bg-brand-50 text-brand-800",
  cerrada: "bg-slate-100 text-slate-700",
};

export function ReferralStatusTag({ status }: { status: ReferralStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[status]}`}>
      {REFERRAL_STATUS_LABELS[status]}
    </span>
  );
}

/** Derivaciones a psicología: el motivo, quién derivó y lo que respondió psicología. */
export function ReferralList({
  referrals,
  showStudent = true,
  actions,
}: {
  referrals: ReferralDto[];
  showStudent?: boolean;
  /** Algo más por cada derivación (el formulario de psicología, un enlace al expediente). */
  actions?: (referral: ReferralDto) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {referrals.map((r) => (
        <li key={r.id} className="space-y-1 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {showStudent && <span className="font-medium text-slate-900">{r.studentName}</span>}
            {showStudent && r.sectionLabel && (
              <span className="text-xs text-slate-500">{r.sectionLabel}</span>
            )}
            <ReferralStatusTag status={r.status} />
            <span className="text-xs text-slate-500">
              {formatDate(r.createdAt)} · derivó {r.byName}
            </span>
          </div>
          <p className="whitespace-pre-line text-slate-800">{r.reason}</p>
          {r.response && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
              <span className="font-medium">{r.attendedByName ?? "Psicología"}:</span> {r.response}
            </p>
          )}
          {actions?.(r)}
        </li>
      ))}
    </ul>
  );
}
