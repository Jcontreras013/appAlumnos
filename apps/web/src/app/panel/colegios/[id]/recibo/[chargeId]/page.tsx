import {
  formatDate,
  formatDay,
  formatLempiras,
  formatLongDay,
  monthLabel,
  platformReceiptNumber,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { chargeMessage } from "../../../platform";
import { BrandedSheet, SheetClient, SheetNote, SheetTitle } from "../../branded-sheet";
import { SendBar } from "../../send-links";

export const metadata: Metadata = { title: "Recibo" };

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Recibo de un mes pagado o, si todavía está pendiente, aviso de cobro. Con la marca de Jc-System,
 * listo para guardar en PDF y mandar al colegio.
 */
export default async function PlatformReceiptPage({
  params,
}: PageProps<"/panel/colegios/[id]/recibo/[chargeId]">) {
  const session = await requireRole("superadmin");
  const { id, chargeId } = await params;
  if (!UUID.test(id) || !UUID.test(chargeId)) notFound();
  const detail = await academic.platformSchool(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && err.status === 404) notFound();
    throw err;
  });
  const charge = detail.billing.charges.find((c) => c.id === chargeId);
  if (!charge) notFound();
  const paid = charge.status === "pagado";
  const month = monthLabel(charge.period);
  const title = paid ? "Recibo de pago" : "Aviso de cobro";
  const number = platformReceiptNumber(charge);

  return (
    <div className="space-y-4">
      <SendBar
        detail={detail}
        subject={`${title} de ${month} · ${detail.school.name} · CONECTA`}
        message={chargeMessage(detail, charge)}
      />
      <BrandedSheet>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <SheetTitle as="h1">{title}</SheetTitle>
            <p className="text-sm capitalize text-[#475569]">CONECTA · {month}</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-[#64748b]">Número</p>
            <p className="text-lg font-extrabold tabular-nums text-[#0f172a]">{number}</p>
            <p className="text-xs text-[#64748b]">
              {paid && charge.paidOn
                ? `Pagado el ${formatDay(charge.paidOn)}`
                : formatLongDay(todayInHonduras())}
            </p>
          </div>
        </div>

        <SheetClient detail={detail} />

        {paid ? (
          <p className="text-[15px] leading-relaxed text-[#0f172a]">
            Recibimos de <strong>{detail.school.name}</strong> la cantidad de{" "}
            <strong className="tabular-nums">{formatLempiras(charge.totalCents)}</strong> por el servicio de
            la plataforma escolar CONECTA correspondiente a {month}.
          </p>
        ) : (
          <p className="text-[15px] leading-relaxed text-[#0f172a]">
            Le recordamos el pago del servicio de la plataforma escolar CONECTA correspondiente a {month}:{" "}
            <strong className="tabular-nums">{formatLempiras(charge.totalCents)}</strong>.
          </p>
        )}

        <div>
          <SheetTitle>Detalle</SheetTitle>
          <dl className="mt-2 divide-y divide-[#e2e8f0] text-sm">
            {(
              [
                ["Concepto", `Plataforma CONECTA · ${month}`],
                ["Alumnos con matrícula activa", charge.students.toLocaleString("es-HN")],
                ["Precio por alumno", formatLempiras(charge.priceCents)],
                ["Registrado el", formatDate(charge.createdAt)],
                ...(charge.note ? [["Nota", charge.note]] : []),
              ] as Array<[string, string]>
            ).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2">
                <dt className="text-[#475569]">{label}</dt>
                <dd className="text-right font-medium first-letter:uppercase">{value}</dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-4 border-t-2 border-[#0a2147] py-3">
              <dt className="font-bold">Total</dt>
              <dd className="text-xl font-extrabold tabular-nums">{formatLempiras(charge.totalCents)}</dd>
            </div>
          </dl>
        </div>

        <div
          className={`rounded-2xl px-4 py-3 text-center text-sm font-bold ${
            paid ? "bg-[#10a37f]/10 text-[#0b7a5f]" : "bg-[#071833] text-[#e6ebf2]"
          }`}
        >
          {paid
            ? `Pagado${charge.paidOn ? ` el ${formatDay(charge.paidOn)}` : ""} · ¡Gracias por su pago!`
            : "Pendiente de pago"}
        </div>

        {paid && (
          <div className="flex justify-end pt-6">
            <div className="w-56 border-t border-[#0a2147] pt-1 text-center text-xs text-[#475569]">
              Recibido por Jc-System
            </div>
          </div>
        )}

        <SheetNote />
      </BrandedSheet>
    </div>
  );
}
