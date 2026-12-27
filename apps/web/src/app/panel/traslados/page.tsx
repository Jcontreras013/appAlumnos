import { formatDay, TRANSFER_STATUS_LABELS } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { TransferHistory } from "@/components/transfer-history";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { cancelTransferAction } from "./actions";
import { ReceiveTransferForm, RejectTransferForm } from "./forms";

export const metadata: Metadata = { title: "Traslados" };

export default async function TransfersPage() {
  const session = await requireRole("admin", "secretaria");
  const [{ incoming, outgoing }, sections] = await Promise.all([
    academic.transfers(session.accessToken),
    academic.listSections(session.accessToken),
  ]);
  const pending = incoming.filter((t) => t.status === "pendiente");
  const options = sections.map((s) => ({ value: s.id, label: s.label }));
  const history = [...incoming.filter((t) => t.status !== "pendiente"), ...outgoing].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Traslados</h1>
        <p className="mt-1 text-sm text-slate-500">
          Alumnos que llegan de otros centros de CONECTA. Para trasladar a un alumno a otro centro (use o no
          CONECTA), entra a su ficha. Si un alumno llega de un centro que no usa CONECTA, matricúlalo como
          nuevo y anota de dónde viene.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
          Por recibir ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyState kind="listo" title="No hay traslados por recibir">
            Cuando otro centro te envíe un alumno, aparecerá aquí para aceptarlo.
          </EmptyState>
        ) : (
          pending.map((t) => (
            <article key={t.id} className="card space-y-4 p-5">
              <h3 className="text-lg font-semibold text-slate-900">{t.studentName}</h3>
              <TransferHistory transfer={t} />
              {t.snapshot.guardians.length > 0 && (
                <p className="text-xs text-slate-500">
                  Responsables: {t.snapshot.guardians.map((g) => g.fullName).join(", ")}
                </p>
              )}
              <ReceiveTransferForm id={t.id} sections={options} />
              <details className="group">
                <summary className="cursor-pointer text-sm font-medium text-slate-500 hover:text-slate-800">
                  No recibirlo (llegó por error o no hay cupo)
                </summary>
                <div className="mt-3">
                  <RejectTransferForm id={t.id} fromSchoolName={t.fromSchoolName} />
                </div>
              </details>
            </article>
          ))
        )}
      </section>

      {history.length > 0 && (
        <Fold title="Últimos dos meses" summary={<FoldTag>{history.length} traslados</FoldTag>}>
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-slate-100">
              {history.map((t) => {
                const sent = outgoing.includes(t);
                return (
                  <tr key={t.id}>
                    <td className="px-4 py-2 font-medium text-slate-900">
                      {t.studentId ? (
                        <Link href={`/panel/alumnos/${t.studentId}`} className="hover:underline">
                          {t.studentName}
                        </Link>
                      ) : (
                        t.studentName
                      )}
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {sent ? `A ${t.toSchoolName}` : `De ${t.fromSchoolName}`} · {formatDay(t.date)}
                    </td>
                    <td className="px-4 py-2">
                      {TRANSFER_STATUS_LABELS[t.status]}
                      {t.rejectReason && (
                        <span className="block text-xs text-slate-500">Motivo: {t.rejectReason}</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-3">
                        {sent && t.status !== "cancelado" && (
                          <Link
                            href={`/panel/traslados/${t.id}/constancia`}
                            className="text-xs font-semibold text-brand-700 hover:underline"
                          >
                            Constancia
                          </Link>
                        )}
                        {sent && (t.status === "pendiente" || t.status === "externo") && (
                          <form action={cancelTransferAction}>
                            <input type="hidden" name="id" value={t.id} />
                            <button
                              type="submit"
                              className="text-xs font-semibold text-slate-500 hover:text-red-700"
                            >
                              Anular
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Fold>
      )}
    </div>
  );
}
