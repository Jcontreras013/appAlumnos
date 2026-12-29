import { z } from "zod";
import { type BillingDto, type PaymentInvoiceRefDto, TAX_KINDS, type TaxKind } from "./invoicing";
import { parseToCents } from "./money";

/*
 * Pagos de las familias al centro: la secretaría o la dirección definen los cobros (matrícula,
 * mensualidades, uniformes…), las familias los ven y los pagan con tarjeta en línea (Tilopay) o en
 * la oficina (efectivo, depósito, transferencia), y cada pago tiene su recibo numerado.
 *
 * Los montos viajan en centavos (enteros) para no perder centavos al sumar; en pantalla, en lempiras.
 */

export const FEE_SCOPES = ["centro", "grado", "seccion", "alumno"] as const;
export type FeeScope = (typeof FEE_SCOPES)[number];
export const FEE_SCOPE_LABELS: Record<FeeScope, string> = {
  centro: "Todo el centro",
  grado: "Un grado",
  seccion: "Una sección",
  alumno: "Un alumno",
};

export const PAYMENT_METHODS = ["efectivo", "deposito", "transferencia", "tarjeta"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  deposito: "Depósito bancario",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta (en línea)",
};
/** Los que registra la oficina a mano (la tarjeta llega sola desde la pasarela). */
export const OFFICE_PAYMENT_METHODS = ["efectivo", "deposito", "transferencia"] as const;

/** Depósito y transferencia: llevan banco, fecha y número de referencia (para cuadrar con el banco). */
export const BANK_PAYMENT_METHODS = ["deposito", "transferencia"] as const;
export type BankPaymentMethod = (typeof BANK_PAYMENT_METHODS)[number];
export const isBankMethod = (m: string): m is BankPaymentMethod =>
  (BANK_PAYMENT_METHODS as readonly string[]).includes(m);

/** Bancos más comunes en Honduras (sugerencias: se puede escribir otro). */
export const HONDURAS_BANKS = [
  "Banco Atlántida",
  "BAC Credomatic",
  "Banco Ficohsa",
  "Banco de Occidente",
  "Banpaís",
  "Davivienda",
  "Banrural",
  "Banco Lafise",
  "Banco Promerica",
  "Banco Cuscatlán",
  "Banco Azteca",
  "Banco Popular",
  "Banhcafé",
  "Banco de los Trabajadores",
  "Banadesa",
  "Cooperativa",
] as const;

export type ChargeStatus = "pendiente" | "pagado" | "anulado";
/**
 * «reportado»: la familia avisó que depositó o transfirió y la oficina todavía no lo confirma
 * (aparta esos cobros); «rechazado»: la oficina no encontró el dinero y dijo por qué.
 */
export type PaymentStatus = "pendiente" | "reportado" | "confirmado" | "rechazado" | "fallido" | "anulado";

/** Lempiras escritos («1,250.50», «L 300») a centavos enteros (ver money.ts). */
export const moneySchema = z
  .union([z.string(), z.number()], { error: "Escribe el monto" })
  .transform((v, ctx) => {
    try {
      const cents = parseToCents(String(v));
      if (cents <= 0 || cents > 100_000_000) {
        ctx.addIssue({ code: "custom", message: "El monto debe ser mayor que cero" });
        return z.NEVER;
      }
      return cents;
    } catch {
      ctx.addIssue({ code: "custom", message: "Monto inválido (máximo dos decimales)" });
      return z.NEVER;
    }
  });

export const feeInputSchema = z
  .object({
    name: z.string().trim().min(3, { error: "Escribe el nombre del cobro" }).max(60),
    amount: moneySchema,
    dueOn: z.iso.date({ error: "Elige la fecha de vencimiento" }),
    scope: z.enum(FEE_SCOPES, { error: "Elige a quiénes se cobra" }),
    /**
     * ISV del cobro en la factura: la colegiatura y la matrícula son exentas; un uniforme puede ser gravado.
     * Sin facturación con CAI el formulario no pinta el selector y el campo llega vacío: cuenta como exento.
     */
    taxKind: z.preprocess(
      (v) => (v === "" || v == null ? undefined : v),
      z.enum(TAX_KINDS).default("exento"),
    ),
    /** El grado, la sección o el alumno (vacío para todo el centro). */
    targetId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  })
  .refine((v) => v.scope === "centro" || v.targetId, {
    error: "Elige el grado, la sección o el alumno",
    path: ["targetId"],
  });
export type FeeInput = z.infer<typeof feeInputSchema>;
/** Lo que se envía al servicio: el monto tal como se escribió (el servicio lo pasa a centavos). */
export type FeeRequest = z.input<typeof feeInputSchema>;

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
/** «banco atlantida» → «Banco Atlántida»: los bancos conocidos se guardan siempre igual (para los totales). */
export function canonicalBank(name: string): string {
  const key = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim()
      // «Ficohsa» y «Banco Ficohsa» son el mismo.
      .replace(/^banco (de )?/, "");
  const typed = key(name);
  return HONDURAS_BANKS.find((b) => key(b) === typed) ?? name.trim().replace(/\s+/g, " ");
}
const bankSchema = z.preprocess(
  blankToUndefined,
  z.string().trim().min(2).max(60).transform(canonicalBank).optional(),
);
const referenceSchema = z.preprocess(blankToUndefined, z.string().trim().max(80).optional());
const paidOnSchema = z.preprocess(
  blankToUndefined,
  z.iso.date({ error: "Elige la fecha en que se hizo el depósito" }).optional(),
);

/** En depósito y transferencia el banco y el número de referencia son obligatorios. */
function requireBankData(
  v: { method: string; bank?: string; reference?: string },
  ctx: z.RefinementCtx<unknown>,
) {
  if (!isBankMethod(v.method)) return;
  if (!v.bank) ctx.addIssue({ code: "custom", path: ["bank"], message: "Escribe el banco" });
  if (!v.reference || v.reference.length < 3)
    ctx.addIssue({
      code: "custom",
      path: ["reference"],
      message: "Escribe el número de referencia o de la boleta",
    });
}

export const officePaymentInputSchema = z
  .object({
    studentId: z.uuid(),
    chargeIds: z.array(z.uuid()).min(1, { error: "Marca al menos un cobro" }).max(50),
    method: z.enum(OFFICE_PAYMENT_METHODS, { error: "Elige cómo pagó" }),
    /** Banco del depósito o de la transferencia. */
    bank: bankSchema,
    /** Número de la boleta de depósito o de la transferencia (obligatorio si no es efectivo). */
    reference: referenceSchema,
    /** Fecha del depósito o la transferencia (si no se dice, hoy). */
    paidOn: paidOnSchema,
  })
  .superRefine(requireBankData);
export type OfficePaymentInput = z.infer<typeof officePaymentInputSchema>;

/**
 * La familia (o el alumno que responde por sí mismo) avisa que ya pagó por depósito o transferencia.
 * Queda «por confirmar» hasta que la oficina lo revisa en el banco.
 */
export const paymentReportInputSchema = z
  .object({
    chargeIds: z.array(z.uuid()).min(1, { error: "Marca lo que pagaste" }).max(50),
    method: z.enum(BANK_PAYMENT_METHODS, { error: "Elige si fue depósito o transferencia" }),
    bank: bankSchema,
    reference: referenceSchema,
    paidOn: z.iso.date({ error: "Elige la fecha en que pagaste" }),
  })
  .superRefine(requireBankData);
export type PaymentReportInput = z.infer<typeof paymentReportInputSchema>;

/** La oficina no encontró el depósito: la familia ve el motivo. */
export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(5, { error: "Escribe por qué no se confirma" }).max(300),
});

/** Cuentas del centro para depósitos y transferencias (texto libre que ven las familias). */
export const bankInfoInputSchema = z.object({
  bankInfo: z.string().trim().max(1000, { error: "Máximo 1,000 letras" }),
});

/** Reporte de lo recibido (fechas en hora de Honduras, ambas incluidas). */
export const receivedQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  method: z.preprocess(blankToUndefined, z.enum(PAYMENT_METHODS).optional()),
});
export type ReceivedQuery = z.infer<typeof receivedQuerySchema>;

export const voidPaymentSchema = z.object({
  reason: z.string().trim().min(3, { error: "Escribe por qué se anula" }).max(300),
});

export const onlinePaymentInputSchema = z.object({
  chargeIds: z.array(z.uuid()).min(1, { error: "Marca al menos un cobro" }).max(50),
  /** Correo para el comprobante de la pasarela (Tilopay lo pide). */
  email: z.email({ error: "Escribe un correo válido para el comprobante" }),
  /** Dirección pública de CONECTA a la que vuelve la familia (la pone la web). */
  returnBase: z.url(),
});
export type OnlinePaymentInput = z.infer<typeof onlinePaymentInputSchema>;

export const PAYMENT_MODES = ["sandbox", "produccion"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const paymentSettingsInputSchema = z.object({
  enabled: z.boolean(),
  /** «sandbox» = la cuenta de Tilopay está en modo de prueba (los pagos se marcan como prueba). */
  mode: z.enum(PAYMENT_MODES),
  /** API Key de Tilopay (Administración · Integraciones de plataforma). */
  apiKey: z.string().trim().min(3, { error: "Escribe el API Key" }).max(100),
  /** API User de Tilopay. */
  apiUser: z.string().trim().min(3, { error: "Escribe el API User" }).max(100),
  /** API Password de Tilopay. Vacío = se conserva la que ya estaba guardada. */
  apiPassword: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().min(4).max(200).optional()),
});
export type PaymentSettingsInput = z.infer<typeof paymentSettingsInputSchema>;

export interface FeeDto {
  id: string;
  name: string;
  amountCents: number;
  dueOn: string;
  scope: FeeScope;
  /** «Séptimo grado A», «Primer grado», el nombre del alumno o «Todo el centro». */
  scopeLabel: string;
  taxKind: TaxKind;
  createdByName: string;
  createdAt: string;
  cancelled: boolean;
  charges: number;
  paid: number;
  collectedCents: number;
  pendingCents: number;
}

export interface ChargeDto {
  id: string;
  feeId: string;
  name: string;
  amountCents: number;
  dueOn: string;
  status: ChargeStatus;
  overdue: boolean;
  paidAt: string | null;
  paymentId: string | null;
  /** La familia avisó que lo pagó por depósito o transferencia y la oficina lo está revisando. */
  inReview: boolean;
}

export interface PaymentDto {
  id: string;
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  receiptNumber: number | null;
  amountCents: number;
  method: PaymentMethod;
  reference: string | null;
  status: PaymentStatus;
  /** Quién lo registró en la oficina, quién pagó en línea o quién avisó del depósito. */
  byName: string;
  createdAt: string;
  confirmedAt: string | null;
  voidReason: string | null;
  items: Array<{ name: string; amountCents: number }>;
  /** Banco del depósito o la transferencia. */
  bank: string | null;
  /** Fecha del depósito o la transferencia. */
  paidOn: string | null;
  /** Hay foto o PDF del comprobante (se abre en /payments/:id/proof). */
  hasProof: boolean;
  /** La factura con CAI del pago (la vigente, o la última anulada). */
  invoice: PaymentInvoiceRefDto | null;
  /** Quién de la oficina confirmó o rechazó el aviso de la familia. */
  reviewedByName: string | null;
  reviewedAt: string | null;
  /** Por qué la oficina no confirmó el aviso. */
  rejectReason: string | null;
  /** Lo registró la familia (aviso), no la oficina ni la pasarela. */
  reported: boolean;
}

/** Lo recibido entre dos fechas, con totales para cuadrar con el estado de cuenta del banco. */
export interface ReceivedReportDto {
  from: string;
  to: string;
  payments: PaymentDto[];
  totalCents: number;
  count: number;
  byMethod: Array<{ method: PaymentMethod; totalCents: number; count: number }>;
  byBank: Array<{ bank: string; totalCents: number; count: number }>;
  voidedCents: number;
  /** Se cortó la lista (hay más pagos que los mostrados): conviene un rango más corto. */
  truncated: boolean;
}

export interface StudentAccountDto {
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  charges: ChargeDto[];
  payments: PaymentDto[];
  pendingCents: number;
  overdueCents: number;
  /** El centro cobra con tarjeta en línea. */
  onlinePayments: boolean;
  /** Avisos de depósito o transferencia por confirmar y los rechazados de los últimos 60 días. */
  reports: PaymentDto[];
  /** Cuentas del centro para depositar o transferir (lo escribe la dirección). */
  bankInfo: string;
  /** El centro emite factura con CAI. */
  invoicing: boolean;
  /** A nombre de quién salen las facturas de este alumno. */
  billing: BillingDto;
}

/** El cobro del mes (el anillo del inicio de la dirección): lo que vence este mes y cuánto ya se pagó. */
export interface MonthCollectionDto {
  /** «2026-12». */
  month: string;
  dueCents: number;
  paidCents: number;
  charges: number;
  paidCharges: number;
}

/** Quién debe: un renglón por alumno con cobros pendientes. */
export interface BalanceRowDto {
  studentId: string;
  studentName: string;
  sectionId: string | null;
  sectionLabel: string | null;
  pendingCents: number;
  overdueCents: number;
  pendingCharges: number;
  /** Alguien de su familia (o el alumno que responde por sí mismo) tiene cuenta en CONECTA. */
  reachable: boolean;
  /** Último recordatorio de pago (automático o de la oficina). */
  lastReminderAt: string | null;
}

/**
 * Recordatorios de pago al teléfono de las familias: `daysBefore` días antes de vencer, al día
 * siguiente de vencido y luego cada semana (hasta tres veces). El aviso no dice montos ni nombres.
 */
export interface PaymentReminderSettingsDto {
  enabled: boolean;
  daysBefore: number;
}

export const DEFAULT_PAYMENT_REMINDERS: PaymentReminderSettingsDto = { enabled: true, daysBefore: 3 };

/** Cada cuántos días se repite el recordatorio de un cobro vencido. */
export const OVERDUE_REMINDER_EVERY_DAYS = 7;
/** Cuántos recordatorios automáticos recibe, como máximo, un cobro vencido. */
export const OVERDUE_REMINDER_MAX = 3;
/**
 * Solo los cobros que vencieron en este plazo reciben su primer recordatorio automático: al encender
 * los recordatorios no se le avisa a nadie por deudas de hace meses (para eso está «Recordar»).
 */
export const OVERDUE_REMINDER_WINDOW_DAYS = 30;
/** La oficina no puede recordarle dos veces el mismo día a la misma familia. */
export const MANUAL_REMINDER_COOLDOWN_HOURS = 12;

export const paymentRemindersInputSchema = z.object({
  enabled: z.boolean(),
  daysBefore: z.coerce
    .number({ error: "Elige cuántos días antes" })
    .int()
    .min(1, { error: "Entre 1 y 10 días" })
    .max(10, { error: "Entre 1 y 10 días" }),
});
export type PaymentRemindersInput = z.infer<typeof paymentRemindersInputSchema>;

/** «Recordar» desde la oficina: a la familia de un alumno, o a todas las que tienen algo vencido. */
export const sendRemindersInputSchema = z.object({ studentId: z.uuid().optional() });

export interface SendRemindersResultDto {
  /** Alumnos a cuyas familias se les avisó. */
  students: number;
  /** Cuentas que recibieron el aviso (si activaron los avisos en su teléfono). */
  accounts: number;
  /** Alumnos que se saltaron: sin cuenta en CONECTA o ya recordados hoy. */
  skipped: number;
}

export interface PaymentSettingsDto {
  enabled: boolean;
  mode: PaymentMode;
  apiKey: string;
  apiUser: string;
  /** Ya hay un API Password guardado (nunca se devuelve). */
  hasPassword: boolean;
  /** La instalación tiene con qué cifrar las contraseñas (si no, no se pueden guardar). */
  canStoreSecrets: boolean;
  /** Cuentas del centro para depósitos y transferencias. */
  bankInfo: string;
  /** Recordatorios automáticos de pago. */
  reminders: PaymentReminderSettingsDto;
}

/** Lo que devuelve CONECTA al empezar un pago con tarjeta: la página de pago de Tilopay. */
export interface OnlinePaymentStartDto {
  orderId: string;
  /** Página de pago de Tilopay a la que se lleva a la familia. */
  url: string;
}
