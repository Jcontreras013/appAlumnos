import { z } from "zod";
import { type Cents, sumCents } from "./money";
import { rtnSchema } from "./schemas";

/**
 * Facturación con CAI (Régimen de Facturación del SAR, Acuerdo 481-2017). El centro pide a la SAR la
 * autorización de un rango de numeración para su sistema (CAI, rango y fecha límite de emisión) y lo
 * registra en CONECTA; cada pago confirmado puede llevar su factura con el siguiente número del rango.
 * Los números nunca se repiten ni se saltan: una factura anulada conserva el suyo.
 */

/** Tipo de documento en el correlativo: 01 = factura. */
export const SAR_FACTURA = "01";

/** Cómo se trata el ISV de cada cobro. La enseñanza está exenta (Ley del ISV, art. 15). */
export const TAX_KINDS = ["exento", "gravado15", "gravado18"] as const;
export type TaxKind = (typeof TAX_KINDS)[number];
export const TAX_KIND_LABELS: Record<TaxKind, string> = {
  exento: "Exento de ISV",
  gravado15: "Gravado 15 % (el monto incluye el ISV)",
  gravado18: "Gravado 18 % (el monto incluye el ISV)",
};
export const TAX_KIND_SHORT: Record<TaxKind, string> = {
  exento: "E",
  gravado15: "G15",
  gravado18: "G18",
};

/** Factura con menos de esto en el rango (o 10 % del rango, lo que sea mayor): se avisa a la dirección. */
export const RANGE_LOW_MIN = 20;
/** Días antes de la fecha límite de emisión en que se avisa. */
export const DEADLINE_WARNING_DAYS = 30;
/** El correlativo tiene 8 dígitos. */
export const MAX_CORRELATIVE = 99_999_999;

const digits = (v: unknown) => (typeof v === "string" ? v.replace(/[\s-]/g, "") : v);
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const optionalRtn = z.preprocess((v) => blank(digits(v)), rtnSchema.optional());

/** CAI: seis grupos separados por guiones (5 de 6 caracteres y uno de 2), en mayúsculas. */
export const caiSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase().replace(/\s+/g, "") : v),
  z.string().regex(/^[0-9A-Z]{6}(-[0-9A-Z]{6}){4}-[0-9A-Z]{2}$/, {
    error: "El CAI se escribe así: XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XX",
  }),
);

const threeDigits = (what: string) =>
  z.preprocess(
    (v) => {
      const text = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : v;
      return typeof text === "string" && /^\d{1,3}$/.test(text) ? text.padStart(3, "0") : text;
    },
    z.string().regex(/^\d{3}$/, { error: `El ${what} tiene 3 dígitos (por ejemplo 001)` }),
  );

export const fiscalSettingsInputSchema = z.object({
  enabled: z.boolean(),
  /** Emitir la factura sola al confirmar cada pago (si no, la oficina la emite desde el recibo). */
  autoIssue: z.boolean(),
  rtn: rtnSchema,
  legalName: z.string().trim().min(3, { error: "Escribe la razón social" }).max(120),
  tradeName: z.preprocess(blank, z.string().trim().max(120).optional()),
  address: z.string().trim().min(5, { error: "Escribe la dirección" }).max(200),
  phone: z.string().trim().min(8, { error: "Escribe el teléfono" }).max(40),
  email: z.preprocess(blank, z.email({ error: "Correo inválido" }).max(120).optional()),
});
export type FiscalSettingsInput = z.infer<typeof fiscalSettingsInputSchema>;

const correlative = z.coerce
  .number({ error: "Escribe el número" })
  .int({ error: "Solo números enteros" })
  .min(1, { error: "Empieza en 1 o más" })
  .max(MAX_CORRELATIVE, { error: "Máximo 8 dígitos" });

export const fiscalRangeInputSchema = z
  .object({
    cai: caiSchema,
    establishment: threeDigits("establecimiento"),
    emissionPoint: threeDigits("punto de emisión"),
    rangeFrom: correlative,
    rangeTo: correlative,
    deadline: z.iso.date({ error: "Elige la fecha límite de emisión" }),
    /** Si parte del rango ya se usó en otro sistema: el siguiente número que toca. */
    nextNumber: z.preprocess(blank, correlative.optional()),
  })
  .refine((v) => v.rangeTo >= v.rangeFrom, {
    error: "El final del rango no puede ser menor que el inicio",
    path: ["rangeTo"],
  })
  .refine((v) => v.nextNumber === undefined || (v.nextNumber >= v.rangeFrom && v.nextNumber <= v.rangeTo), {
    error: "El siguiente número tiene que estar dentro del rango",
    path: ["nextNumber"],
  });
export type FiscalRangeInput = z.infer<typeof fiscalRangeInputSchema>;

/** Datos del comprador y del registro de exonerados (si aplica) al emitir una factura. */
export const issueInvoiceSchema = z.object({
  buyerName: z.preprocess(blank, z.string().trim().min(3).max(120).optional()),
  buyerRtn: optionalRtn,
  exemptOrder: z.preprocess(blank, z.string().trim().max(40).optional()),
  exoneratedRecord: z.preprocess(blank, z.string().trim().max(40).optional()),
  sagRecord: z.preprocess(blank, z.string().trim().max(40).optional()),
});
export type IssueInvoiceInput = z.infer<typeof issueInvoiceSchema>;

export const voidInvoiceSchema = z.object({
  reason: z.string().trim().min(5, { error: "Escribe por qué se anula" }).max(200),
});

/** A nombre de quién sale la factura de un alumno (si no se dice, «Consumidor final»). */
export const billingInputSchema = z
  .object({
    name: z.preprocess(blank, z.string().trim().min(3, { error: "Escribe el nombre" }).max(120).optional()),
    rtn: optionalRtn,
  })
  .refine((v) => !v.rtn || v.name, { error: "Con RTN, escribe también el nombre", path: ["name"] });
export type BillingInput = z.infer<typeof billingInputSchema>;

export const invoicesQuerySchema = z.object({
  mes: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});

export const CONSUMIDOR_FINAL = "Consumidor final";

/** «001-001-01-00000025» */
export function invoiceNumber(
  establishment: string,
  emissionPoint: string,
  n: number,
  docType = SAR_FACTURA,
) {
  return `${establishment}-${emissionPoint}-${docType}-${String(n).padStart(8, "0")}`;
}

/** Lo que es base y lo que es ISV de un monto que ya lo incluye (redondeo al centavo, el resto es ISV). */
export function splitTax(totalCents: Cents, kind: TaxKind): { base: Cents; tax: Cents } {
  if (kind === "exento") return { base: totalCents, tax: 0 };
  const rate = kind === "gravado15" ? 115n : 118n;
  // base = total × 100 / tasa, redondeado al centavo más cercano (medio centavo sube).
  const base = Number((BigInt(totalCents) * 200n + rate) / (rate * 2n));
  return { base, tax: totalCents - base };
}

export interface InvoiceLine {
  description: string;
  quantity: number;
  unitCents: Cents;
  discountCents: Cents;
  taxKind: TaxKind;
  /** Lo que se pagó por el renglón (incluye el ISV si es gravado). */
  totalCents: Cents;
}

export interface InvoiceTotals {
  discountCents: Cents;
  exemptCents: Cents;
  exoneratedCents: Cents;
  taxed15Cents: Cents;
  taxed18Cents: Cents;
  isv15Cents: Cents;
  isv18Cents: Cents;
  totalCents: Cents;
}

/** Los importes de la factura: el ISV se calcula sobre la suma de cada tasa (no renglón por renglón). */
export function invoiceTotals(lines: readonly InvoiceLine[]): InvoiceTotals {
  const of = (kind: TaxKind) => sumCents(lines.filter((l) => l.taxKind === kind).map((l) => l.totalCents));
  const g15 = splitTax(of("gravado15"), "gravado15");
  const g18 = splitTax(of("gravado18"), "gravado18");
  return {
    discountCents: sumCents(lines.map((l) => l.discountCents)),
    exemptCents: of("exento"),
    exoneratedCents: 0,
    taxed15Cents: g15.base,
    taxed18Cents: g18.base,
    isv15Cents: g15.tax,
    isv18Cents: g18.tax,
    totalCents: sumCents(lines.map((l) => l.totalCents)),
  };
}

const UNITS = [
  "",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
  "veinte",
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
];
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = [
  "",
  "ciento",
  "doscientos",
  "trescientos",
  "cuatrocientos",
  "quinientos",
  "seiscientos",
  "setecientos",
  "ochocientos",
  "novecientos",
];

/** 0–999 en palabras; `short`: «uno» → «un» (antes de «mil», «millones» o «lempiras»). */
function below1000(n: number, short: boolean): string {
  if (n === 0) return "";
  if (n === 100) return "cien";
  const hundreds = HUNDREDS[Math.floor(n / 100)] ?? "";
  const rest = n % 100;
  let tail = "";
  if (rest < 30) tail = UNITS[rest] ?? "";
  else {
    const unit = rest % 10;
    tail = `${TENS[Math.floor(rest / 10)]}${unit ? ` y ${UNITS[unit]}` : ""}`;
  }
  if (short) tail = tail.replace(/uno$/, "un").replace(/veintiun$/, "veintiún");
  return [hundreds, tail].filter(Boolean).join(" ");
}

/** Un entero en palabras: 1501 → «mil quinientos uno»; con `short`, «… un» (antes de un sustantivo). */
export function numberToWords(n: number, short = false): string {
  if (!Number.isSafeInteger(n) || n < 0 || n > 999_999_999_999) throw new RangeError(`Fuera de rango: ${n}`);
  if (n === 0) return "cero";
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(millions === 1 ? "un millón" : `${numberToWords(millions, true)} millones`);
  if (thousands) parts.push(thousands === 1 ? "mil" : `${below1000(thousands, true)} mil`);
  if (rest) parts.push(below1000(rest, short));
  return parts.join(" ");
}

/** El total en letras, como va en la factura: «Mil quinientos lempiras con 50/100». */
export function amountInWords(cents: Cents): string {
  const whole = Math.trunc(cents / 100);
  const fraction = String(Math.abs(cents % 100)).padStart(2, "0");
  const words = `${numberToWords(whole, true)} ${whole === 1 ? "lempira" : "lempiras"} con ${fraction}/100`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ── Lo que devuelve el servicio ──

export type FiscalRangeStatus = "activo" | "en_espera" | "agotado" | "vencido" | "retirado";

export interface FiscalRangeDto {
  id: string;
  cai: string;
  establishment: string;
  emissionPoint: string;
  rangeFrom: number;
  rangeTo: number;
  /** «001-001-01-00000001 al 001-001-01-00000500» */
  label: string;
  deadline: string;
  nextNumber: number;
  used: number;
  remaining: number;
  status: FiscalRangeStatus;
  createdByName: string;
  createdAt: string;
}

export interface FiscalSettingsDto {
  enabled: boolean;
  autoIssue: boolean;
  rtn: string;
  legalName: string;
  tradeName: string | null;
  address: string;
  phone: string;
  email: string | null;
  ranges: FiscalRangeDto[];
  /** El rango con el que sale la siguiente factura (null: no se puede facturar). */
  activeRangeId: string | null;
  /** Avisos para la dirección: rango por agotarse, fecha límite cerca, sin rango vigente. */
  warnings: string[];
}

export type InvoiceStatus = "emitida" | "anulada";

export interface InvoiceIssuer {
  rtn: string;
  legalName: string;
  tradeName: string | null;
  address: string;
  phone: string;
  email: string | null;
}

export interface InvoiceDto extends InvoiceTotals {
  id: string;
  paymentId: string | null;
  receiptNumber: number | null;
  /** «001-001-01-00000025» */
  number: string;
  cai: string;
  rangeFrom: string;
  rangeTo: string;
  deadline: string;
  issuedAt: string;
  issuer: InvoiceIssuer;
  buyerName: string;
  buyerRtn: string | null;
  studentName: string;
  lines: InvoiceLine[];
  amountInWords: string;
  exemptOrder: string | null;
  exoneratedRecord: string | null;
  sagRecord: string | null;
  status: InvoiceStatus;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName: string | null;
  byName: string;
}

/** Libro de ventas del mes: las facturas y la suma de cada importe (sin las anuladas). */
export interface InvoiceBookDto {
  month: string;
  invoices: InvoiceDto[];
  totals: InvoiceTotals;
  issued: number;
  voided: number;
}

/** Lo que ve el recibo de su factura. */
export interface PaymentInvoiceRefDto {
  id: string;
  number: string;
  status: InvoiceStatus;
}

export interface BillingDto {
  name: string | null;
  rtn: string | null;
}
