/** RTN hondureño guardado como 14 dígitos => "0801-1990-123456". */
export function formatRtn(rtn: string | null | undefined): string {
  if (!rtn) return "—";
  const digits = rtn.replace(/\D/g, "");
  if (digits.length !== 14) return rtn;
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
}

const DATE_FORMAT = new Intl.DateTimeFormat("es-HN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "America/Tegucigalpa",
});

export function formatDate(iso: string): string {
  return DATE_FORMAT.format(new Date(iso));
}

export const MONTH_NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

/** Fecha de calendario AAAA-MM-DD => "9 de noviembre de 2026", para documentos impresos. */
export function formatLongDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number) as [number, number, number];
  return `${day} de ${MONTH_NAMES[month - 1]} de ${year}`;
}

/** Fecha de calendario AAAA-MM-DD => "08 de nov de 2026" (sin desfase por zona horaria). */
export function formatDay(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  return formatDate(`${isoDate}T12:00:00Z`);
}

/**
 * El nombre de una persona como se lee en pantalla: primero los nombres y después los apellidos
 * («María Fernanda Aguilar Reyes»). Las listas se siguen ordenando por apellido.
 */
export function personName(p: { firstNames: string; lastNames: string }): string {
  return `${p.firstNames} ${p.lastNames}`.replace(/\s+/g, " ").trim();
}
