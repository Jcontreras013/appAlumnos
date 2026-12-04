import { formatDay, PAYMENT_METHOD_LABELS, toCsv, todayInHonduras } from "@escolar/shared";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { receivedRange } from "../range";

const lempiras = (cents: number) => (cents / 100).toFixed(2);

/** Lo recibido en el rango, en CSV (se abre directo en Excel) para cuadrar con el banco. */
export async function GET(request: Request) {
  const session = await requireRole("admin", "secretaria");
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = receivedRange(params);
  const report = await academic.receivedPayments(session.accessToken, query);
  const rows = report.payments.map((p) => [
    String(p.receiptNumber ?? ""),
    p.confirmedAt ? formatDay(todayInHonduras(new Date(p.confirmedAt))) : "",
    p.studentName,
    p.sectionLabel ?? "",
    p.items.map((i) => i.name).join(", "),
    PAYMENT_METHOD_LABELS[p.method],
    p.bank ?? "",
    p.reference ?? "",
    p.paidOn ? formatDay(p.paidOn) : "",
    lempiras(p.amountCents),
    p.status === "anulado" ? `ANULADO: ${p.voidReason ?? ""}` : "Confirmado",
    p.reviewedByName ? `${p.byName} (avisó) / ${p.reviewedByName} (confirmó)` : p.byName,
  ]);
  const csv = toCsv([
    [
      "Recibo",
      "Fecha de registro",
      "Alumno",
      "Sección",
      "Conceptos",
      "Forma de pago",
      "Banco",
      "Referencia",
      "Fecha del depósito",
      "Monto (L)",
      "Estado",
      "Registró",
    ],
    ...rows,
    [],
    ["", "", "", "", "", "", "", "", "Total confirmado", lempiras(report.totalCents)],
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pagos-recibidos-${report.from}-a-${report.to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
