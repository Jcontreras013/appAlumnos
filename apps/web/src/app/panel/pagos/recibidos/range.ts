import { PAYMENT_METHODS, type ReceivedQuery, todayInHonduras } from "@escolar/shared";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Rango del reporte desde la dirección (?desde=&hasta=&forma=); por omisión, el mes en curso. */
export function receivedRange(params: Record<string, string | string[] | undefined>): ReceivedQuery {
  const today = todayInHonduras();
  const desde = one(params.desde);
  const hasta = one(params.hasta);
  const forma = one(params.forma);
  return {
    from: desde && DATE.test(desde) ? desde : `${today.slice(0, 7)}-01`,
    to: hasta && DATE.test(hasta) ? hasta : today,
    method: (PAYMENT_METHODS as readonly string[]).includes(forma ?? "")
      ? (forma as ReceivedQuery["method"])
      : undefined,
  };
}
