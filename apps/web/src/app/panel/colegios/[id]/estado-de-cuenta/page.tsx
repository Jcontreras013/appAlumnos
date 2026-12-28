import {
  formatDay,
  formatLempiras,
  formatLongDay,
  monthLabel,
  monthOf,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { plural, statementMessage } from "../../platform";
import { BrandedSheet, SheetClient, SheetNote, SheetTitle } from "../branded-sheet";
import { SendBar } from "../send-links";

export const metadata: Metadata = { title: "Estado de cuenta" };

/** Estado de cuenta de un colegio con la marca de Jc-System, listo para guardar en PDF y mandar. */
export default async function StatementPage({ params }: PageProps<"/panel/colegios/[id]/estado-de-cuenta">) {
  const session = await requireRole("superadmin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await academic.platformSchool(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  });
  const { school, billing } = detail;
  const today = todayInHonduras();
  const current = monthOf(today);
  // Del más viejo al más nuevo, como se lee un estado de cuenta.
  const charges = [...billing.charges].reverse();

  return (
    <div className="space-y-4">
      <SendBar
        detail={detail}
        subject={`Estado de cuenta de ${school.name} · CONECTA`}
        message={statementMessage(detail)}
      />
      <BrandedSheet>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <SheetTitle as="h1">Estado de cuenta</SheetTitle>
            <p className="text-sm text-[#475569]">Plataforma escolar CONECTA</p>
          </div>
          <div className="text-sm sm:text-right">
            <p className="text-xs uppercase tracking-wide text-[#64748b]">Fecha</p>
            <p className="font-semibold text-[#0f172a]">{formatLongDay(today)}</p>
          </div>
        </div>

        <SheetClient detail={detail} />

        <div className="grid grid-cols-3 gap-3">
          {[
            ["Saldo pendiente", formatLempiras(billing.pendingCents), billing.pendingCents > 0],
            ["Total pagado", formatLempiras(billing.paidCents), false],
            [
              "Precio por alumno",
              billing.priceCents === null ? "—" : formatLempiras(billing.priceCents),
              false,
            ],
          ].map(([label, value, strong]) => (
            <div
              key={String(label)}
              className={`rounded-2xl px-3 py-3 ${strong ? "bg-[#071833] text-[#e6ebf2]" : "bg-[#f1f5f9] text-[#0f172a]"}`}
            >
              <p
                className={`text-[11px] font-bold uppercase tracking-wide ${strong ? "text-[#4cc3ff]" : "text-[#64748b]"}`}
              >
                {label}
              </p>
              <p className="mt-0.5 whitespace-nowrap text-[15px] font-extrabold tabular-nums sm:text-xl">
                {value}
              </p>
            </div>
          ))}
        </div>

        <div>
          <SheetTitle>Detalle por mes</SheetTitle>
          {charges.length === 0 ? (
            <p className="mt-2 text-sm text-[#475569]">Todavía no hay cobros registrados.</p>
          ) : (
            <table className="mt-2 w-full text-left text-sm">
              <thead className="border-b-2 border-[#0a2147] text-[11px] uppercase tracking-wide text-[#475569]">
                <tr>
                  <th className="py-2 pr-2 font-bold">Mes</th>
                  <th className="hidden py-2 pr-2 text-right font-bold sm:table-cell">Alumnos</th>
                  <th className="hidden py-2 pr-2 text-right font-bold sm:table-cell">Precio</th>
                  <th className="py-2 pr-2 text-right font-bold">Total</th>
                  <th className="py-2 text-right font-bold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e8f0]">
                {charges.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap py-2 pr-2 font-medium capitalize text-[#0f172a]">
                      {monthLabel(c.period)}
                      <span className="block text-xs font-normal normal-case text-[#64748b] sm:hidden">
                        {plural(c.students, "alumno", "alumnos")} × {formatLempiras(c.priceCents)}
                      </span>
                    </td>
                    <td className="hidden py-2 pr-2 text-right tabular-nums sm:table-cell">
                      {c.students.toLocaleString("es-HN")}
                    </td>
                    <td className="hidden py-2 pr-2 text-right tabular-nums sm:table-cell">
                      {formatLempiras(c.priceCents)}
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold tabular-nums">
                      {formatLempiras(c.totalCents)}
                    </td>
                    <td className="py-2 text-right text-xs font-semibold">
                      {c.status === "pagado" ? (
                        <span className="text-[#10a37f]">Pagado {c.paidOn && formatDay(c.paidOn)}</span>
                      ) : (
                        <span className={c.period < current ? "text-[#dc2626]" : "text-[#b45309]"}>
                          {c.period < current ? "Atrasado" : "Pendiente"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#0a2147]">
                  <td className="py-2.5 font-bold" colSpan={1}>
                    Saldo pendiente
                  </td>
                  <td className="hidden sm:table-cell" colSpan={2} />
                  <td className="whitespace-nowrap py-2.5 pr-2 text-right text-base font-extrabold tabular-nums">
                    {formatLempiras(billing.pendingCents)}
                  </td>
                  <td className="py-2.5 text-right text-xs text-[#64748b]">
                    {billing.pendingMonths ? plural(billing.pendingMonths, "mes", "meses") : "Al día"}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>

        <SheetNote>
          <p>
            El cobro de cada mes es la matrícula activa del colegio el día en que se registró por el precio
            por alumno de ese día.
          </p>
        </SheetNote>
      </BrandedSheet>
    </div>
  );
}
