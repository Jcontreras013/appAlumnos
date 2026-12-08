import { COUNSELING_KIND_LABELS, formatDay, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { ReferralList } from "@/components/referral-list";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { CounselingNoteForm, ReferralUpdateForm } from "../forms";

export const metadata: Metadata = { title: "Expediente de psicología" };

/** El expediente confidencial de un alumno: notas de cada atención y las derivaciones que recibió. */
export default async function CounselingFilePage({ params }: PageProps<"/panel/psicologia/[studentId]">) {
  const { accessToken } = await requireRole("psicologia");
  const { studentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) notFound();
  const file = await academic.counselingStudent(accessToken, studentId).catch((err) => {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  });
  const today = todayInHonduras();
  const open = file.referrals.filter((r) => r.status !== "cerrada");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/psicologia" className="text-sm text-slate-500 hover:text-slate-900">
          ← Psicología
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">{file.studentName}</h1>
        <p className="text-sm text-slate-500">
          {file.sectionLabel ?? "Sin matrícula vigente"} · Expediente confidencial: cada vez que se abre queda
          en la bitácora.
        </p>
      </div>

      {open.length > 0 && (
        <Fold open title="Derivaciones abiertas" summary={<FoldTag tone="alert">{open.length}</FoldTag>}>
          <ReferralList
            referrals={open}
            showStudent={false}
            actions={(r) => (
              <details className="mt-2 rounded-lg border border-slate-200">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">
                  Responder
                </summary>
                <ReferralUpdateForm referral={r} />
              </details>
            )}
          />
        </Fold>
      )}

      <Fold open={file.notes.length === 0} title="Nueva nota de atención">
        <CounselingNoteForm studentId={studentId} today={today} />
      </Fold>

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">
          Atenciones ({file.notes.length})
        </h2>
        {file.notes.length === 0 ? (
          <EmptyState kind="general" title="Sin notas todavía" framed={false} compact>
            Anota cada entrevista, reunión con la familia o seguimiento.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {file.notes.map((n) => (
              <li key={n.id} className="space-y-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium text-slate-900">{formatDay(n.sessionDate)}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                    {COUNSELING_KIND_LABELS[n.kind]}
                  </span>
                  <span className="text-xs text-slate-500">{n.byName}</span>
                  {n.followUpOn && (
                    <span className="text-xs text-amber-700">Seguimiento: {formatDay(n.followUpOn)}</span>
                  )}
                </div>
                <p className="whitespace-pre-line text-slate-800">{n.summary}</p>
                {n.agreements && (
                  <p className="whitespace-pre-line text-slate-600">
                    <span className="font-medium">Acuerdos:</span> {n.agreements}
                  </p>
                )}
                {n.mine && (
                  <details className="mt-2 rounded-lg border border-slate-200">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">
                      Corregir
                    </summary>
                    <CounselingNoteForm studentId={studentId} today={today} note={n} />
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {file.referrals.length > open.length && (
        <Fold
          title="Derivaciones cerradas"
          summary={<FoldTag>{file.referrals.length - open.length}</FoldTag>}
        >
          <ReferralList
            referrals={file.referrals.filter((r) => r.status === "cerrada")}
            showStudent={false}
          />
        </Fold>
      )}
    </div>
  );
}
