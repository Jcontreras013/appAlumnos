import { z } from "zod";
import { MONTH_NAMES } from "./format";
import type { Cents } from "./money";
import { isIsoDate } from "./weeks";

/**
 * Cobro mensual de la plataforma a cada colegio (lo lleva el equipo de Jc-System, el superadmin).
 * Cada colegio tiene su precio por alumno; el cobro del mes es la matrícula activa de su año lectivo
 * vigente por ese precio. Al registrar el mes se guardan los alumnos y el precio de ese día: si
 * después cambia la matrícula o el precio, el cobro ya registrado no cambia. Los colegios no ven nada
 * de esto.
 */

export const PLATFORM_CHARGE_STATUSES = ["pendiente", "pagado"] as const;
export type PlatformChargeStatus = (typeof PLATFORM_CHARGE_STATUSES)[number];

/** Precio por alumno máximo que se acepta (L 100,000.00): evita un cero de más por error. */
export const MAX_PRICE_PER_STUDENT_CENTS = 10_000_000;

/** Un mes como AAAA-MM. */
export const monthPeriodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: "Mes inválido (usa AAAA-MM)" });

/** "2026-12" => "diciembre 2026". */
export function monthLabel(period: string): string {
  const [year, month] = period.split("-").map(Number) as [number, number];
  return `${MONTH_NAMES[month - 1] ?? "?"} ${year}`;
}

/** El mes (AAAA-MM) de una fecha AAAA-MM-DD. */
export const monthOf = (isoDate: string) => isoDate.slice(0, 7);

/** El mes anterior o siguiente: shiftMonth("2026-01", -1) => "2025-12". */
export function shiftMonth(period: string, delta: number): string {
  const [year, month] = period.split("-").map(Number) as [number, number];
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Cobro de un mes a un colegio, con los alumnos y el precio que tenía cuando se registró. */
export interface PlatformChargeDto {
  id: string;
  schoolId: string;
  period: string;
  students: number;
  priceCents: Cents;
  totalCents: Cents;
  status: PlatformChargeStatus;
  paidOn: string | null;
  note: string | null;
  createdAt: string;
}

/** Una fila de la tabla de cobros: el colegio, su matrícula de hoy, su precio y el cobro del mes. */
export interface PlatformBillingSchoolDto {
  schoolId: string;
  schoolName: string;
  districtName: string | null;
  active: boolean;
  /** Año lectivo vigente del colegio (null si todavía no tiene). */
  schoolYear: string | null;
  /** Matrícula activa de hoy en el año lectivo vigente. */
  activeStudents: number;
  /** Precio por alumno (null = sin precio: no se le cobra). */
  priceCents: Cents | null;
  priceUpdatedAt: string | null;
  /** Lo que se le cobraría hoy: matrícula activa por precio (null sin precio). */
  estimatedCents: Cents | null;
  /** El cobro ya registrado del mes elegido (null si todavía no se registró). */
  charge: PlatformChargeDto | null;
  /** Lo que debe de meses anteriores al elegido (cobros pendientes). */
  owedCents: Cents;
  owedMonths: number;
}

/** Totales de un mes en el historial. */
export interface PlatformBillingMonthDto {
  period: string;
  schools: number;
  students: number;
  totalCents: Cents;
  paidCents: Cents;
}

export interface PlatformBillingDto {
  /** El mes que se está viendo. */
  period: string;
  /** El mes de hoy (en Honduras). */
  currentPeriod: string;
  schools: PlatformBillingSchoolDto[];
  totals: {
    /** Colegios activos. */
    schools: number;
    /** Colegios activos sin precio. */
    withoutPrice: number;
    activeStudents: number;
    /** Lo que se cobraría hoy a los colegios activos con precio. */
    estimatedCents: Cents;
    /** Cobros registrados del mes. */
    charges: number;
    chargedCents: Cents;
    paidCents: Cents;
    pendingCents: Cents;
    /** Lo pendiente de meses anteriores, de todos los colegios. */
    owedCents: Cents;
  };
  /** Los meses con cobros registrados, del más reciente al más antiguo (hasta 12). */
  months: PlatformBillingMonthDto[];
}

export const platformBillingQuerySchema = z.object({ mes: monthPeriodSchema.optional() });

export const platformPriceInputSchema = z.object({
  /** null quita el precio: el colegio deja de cobrarse. */
  priceCents: z
    .number()
    .int()
    .min(1, { error: "El precio debe ser mayor que cero" })
    .max(MAX_PRICE_PER_STUDENT_CENTS, { error: "El precio por alumno no puede pasar de L 100,000.00" })
    .nullable(),
});
export type PlatformPriceInput = z.infer<typeof platformPriceInputSchema>;

/** Registrar el cobro del mes: de un colegio, o de todos los que tienen precio y aún no lo tienen. */
export const platformChargesInputSchema = z.object({
  period: monthPeriodSchema,
  schoolId: z.uuid().optional(),
});
export type PlatformChargesInput = z.infer<typeof platformChargesInputSchema>;

export interface PlatformChargesResultDto {
  created: number;
  /** Colegios activos que se saltaron porque no tienen precio. */
  withoutPrice: number;
  /** Colegios que ya tenían el cobro del mes. */
  alreadyCharged: number;
}

export const platformChargePaymentInputSchema = z.object({
  paid: z.boolean(),
  /** Día en que se recibió el pago (por omisión, hoy). */
  paidOn: z.string().refine(isIsoDate, { error: "Fecha inválida" }).optional(),
  note: z.string().trim().max(300, { error: "La nota no puede pasar de 300 caracteres" }).optional(),
});
export type PlatformChargePaymentInput = z.infer<typeof platformChargePaymentInputSchema>;
