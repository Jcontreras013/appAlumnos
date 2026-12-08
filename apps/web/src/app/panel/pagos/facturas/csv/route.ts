import { formatDay, toCsv, todayInHonduras } from "@escolar/shared";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { invoiceMonth } from "../month";

const lempiras = (cents: number) => (cents / 100).toFixed(2);

/** El libro de ventas del mes en CSV (se abre en Excel), para el contador y la declaración del ISV. */
export async function GET(request: Request) {
  const session = await requireRole("admin", "secretaria");
  const month = invoiceMonth(new URL(request.url).searchParams.get("mes"));
  const book = await academic.invoiceBook(session.accessToken, month);
  const rows = book.invoices.map((i) => {
    const voided = i.status === "anulada";
    const amount = (cents: number) => (voided ? "0.00" : lempiras(cents));
    return [
      formatDay(todayInHonduras(new Date(i.issuedAt))),
      i.number,
      i.cai,
      i.buyerName,
      i.buyerRtn ?? "",
      i.studentName,
      amount(i.exemptCents),
      amount(i.exoneratedCents),
      amount(i.taxed15Cents),
      amount(i.isv15Cents),
      amount(i.taxed18Cents),
      amount(i.isv18Cents),
      amount(i.totalCents),
      voided ? `ANULADA: ${i.voidReason ?? ""}` : "Emitida",
    ];
  });
  const t = book.totals;
  const csv = toCsv([
    [
      "Fecha",
      "Factura",
      "CAI",
      "Cliente",
      "RTN",
      "Alumno",
      "Exento (L)",
      "Exonerado (L)",
      "Gravado 15% (L)",
      "ISV 15% (L)",
      "Gravado 18% (L)",
      "ISV 18% (L)",
      "Total (L)",
      "Estado",
    ],
    ...rows,
    [],
    [
      "",
      "",
      "",
      "",
      "",
      "Totales (sin anuladas)",
      lempiras(t.exemptCents),
      lempiras(t.exoneratedCents),
      lempiras(t.taxed15Cents),
      lempiras(t.isv15Cents),
      lempiras(t.taxed18Cents),
      lempiras(t.isv18Cents),
      lempiras(t.totalCents),
    ],
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="libro-de-ventas-${book.month}.csv"`,
      "cache-control": "no-store",
    },
  });
}
