import { z } from "zod";
import { phoneSchema } from "./enrollment";
import type { Cents } from "./money";
import type { PlatformChargeDto } from "./platform-billing";
import type { Role } from "./roles";
import type { ScopedSchoolDto } from "./types";
import { isIsoDate } from "./weeks";

/**
 * La ficha de cada colegio para el equipo de Jc-System (el superadmin): contacto para los cobros,
 * cuánto usa CONECTA de verdad, sus cobros y las notas internas del equipo. Los colegios no ven nada
 * de esto. Los avisos de la plataforma (abajo) sí les llegan: es lo que el equipo les quiere decir.
 */

/** Campo opcional de formulario: "" o espacios cuentan como "no lo llenó" (se guarda null). */
function nullable<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (v) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v),
    schema.nullable(),
  );
}

/** A quién se le cobra en el colegio (puede no ser quien dirige en CONECTA). */
export const platformSchoolContactInputSchema = z.object({
  contactName: nullable(z.string().trim().max(120, { error: "Máximo 120 caracteres" })),
  contactPhone: nullable(phoneSchema),
  contactEmail: nullable(
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email({ error: "Correo inválido" })),
  ),
  city: nullable(z.string().trim().max(120, { error: "Máximo 120 caracteres" })),
});
export type PlatformSchoolContactInput = z.infer<typeof platformSchoolContactInputSchema>;

export interface PlatformSchoolContactDto {
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  city: string | null;
  updatedAt: string;
}

export const platformSchoolNoteInputSchema = z.object({
  body: z
    .string({ error: "Escribe la nota" })
    .trim()
    .min(1, { error: "Escribe la nota" })
    .max(2000, { error: "Máximo 2000 caracteres" }),
});
export type PlatformSchoolNoteInput = z.infer<typeof platformSchoolNoteInputSchema>;

/** Nota interna del equipo sobre un colegio (llamadas, acuerdos, pendientes). */
export interface PlatformSchoolNoteDto {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
}

/** Las señales de uso que salen del servicio académico (asistencia, notas, aula virtual). */
export interface PlatformSchoolSignalsDto {
  schoolId: string;
  schoolYear: { name: string; startsOn: string; endsOn: string } | null;
  /** Hoy hay clases: dentro del año lectivo vigente y fuera de sus días sin clases. */
  inClassPeriod: boolean;
  activeStudents: number;
  sections: number;
  /** Maestros con clases asignadas en el año vigente. */
  teachers: number;
  /** Secciones que tomaron asistencia en los últimos 7 días. */
  sectionsWithAttendance7d: number;
  /** Días distintos con asistencia en los últimos 14 días. */
  attendanceDays14d: number;
  lastAttendanceOn: string | null;
  /** Actividades (para notas) creadas en los últimos 30 días. */
  activities30d: number;
  lastActivityOn: string | null;
  /** Tareas del aula virtual creadas en los últimos 30 días. */
  tasks30d: number;
}

/** La ficha completa que arma el servicio académico (el colegio viene de identity). */
export interface PlatformSchoolDetailDto {
  school: ScopedSchoolDto;
  signals: PlatformSchoolSignalsDto;
  contact: PlatformSchoolContactDto | null;
  notes: PlatformSchoolNoteDto[];
  billing: {
    priceCents: Cents | null;
    /** Todos los cobros del colegio, del más nuevo al más viejo. */
    charges: PlatformChargeDto[];
    paidCents: Cents;
    /** Todo lo pendiente (también el mes en curso). */
    pendingCents: Cents;
    pendingMonths: number;
    /** Meses pendientes de antes del mes en curso (los atrasados). */
    overdueMonths: number;
  };
}

/** Cuántas cuentas de un cargo hay en un colegio y cuántas se usan. */
export interface PlatformRoleUsageDto {
  role: Role;
  /** Accesos activos con ese cargo. */
  accounts: number;
  /** Ya entraron alguna vez y cambiaron la contraseña temporal. */
  inUse: number;
  /** Usaron CONECTA en los últimos 7 días. */
  active7d: number;
}

/** Uso de CONECTA en un colegio según identity (sesiones). */
export interface PlatformSchoolUsageDto {
  schoolId: string;
  /** Última vez que alguien del colegio usó CONECTA (null = nadie todavía). */
  lastActiveAt: string | null;
  /** Personas distintas que usaron CONECTA en los últimos 7 días. */
  active7d: number;
  roles: PlatformRoleUsageDto[];
  /** Quienes dirigen el colegio en CONECTA. */
  directors: Array<{ name: string; login: string | null; lastActiveAt: string | null }>;
}

/** Resumen de uso de todos los colegios (para la lista y el Inicio del superadmin). */
export interface PlatformUsageSummaryDto {
  schoolId: string;
  lastActiveAt: string | null;
  active7d: number;
  /** Maestros con acceso y los que usaron CONECTA en los últimos 7 días. */
  teachers: number;
  teachersActive7d: number;
}

export type SchoolHealthLevel = "bien" | "atencion" | "riesgo";

export const SCHOOL_HEALTH_LABELS: Record<SchoolHealthLevel, string> = {
  bien: "Lo usan bien",
  atencion: "Revisar",
  riesgo: "En riesgo",
};

export interface SchoolHealth {
  level: SchoolHealthLevel;
  /** Por qué: frases cortas para mostrar tal cual. */
  reasons: string[];
}

/** Días completos entre una fecha y otra (ISO). */
function daysBetween(fromIso: string, to: Date): number {
  return Math.floor((to.getTime() - new Date(fromIso).getTime()) / 86_400_000);
}

/**
 * ¿El colegio usa CONECTA de verdad? Junta las señales en un semáforo con sus razones:
 * - Nadie entra desde hace 7 días: revisar; 14 o más: en riesgo.
 * - En época de clases: si ninguna sección tomó asistencia esta semana, en riesgo; si menos de la
 *   mitad, revisar. Fuera de clases (vacaciones) la asistencia no cuenta.
 * - Maestros: si menos de la mitad entró esta semana (en época de clases), revisar.
 * - Cobros: 2 meses sin pagar, revisar; 3 o más, en riesgo.
 */
export function schoolHealth(input: {
  now: Date;
  active: boolean;
  lastActiveAt: string | null;
  inClassPeriod: boolean;
  sections: number;
  sectionsWithAttendance7d: number;
  teachers: number;
  teachersActive7d: number;
  owedMonths: number;
}): SchoolHealth {
  if (!input.active) return { level: "atencion", reasons: ["El colegio está desactivado"] };
  const reasons: string[] = [];
  let level: SchoolHealthLevel = "bien";
  const raise = (to: SchoolHealthLevel, reason: string) => {
    reasons.push(reason);
    if (to === "riesgo" || (to === "atencion" && level === "bien")) level = to;
  };

  if (input.lastActiveAt === null) raise("riesgo", "Nadie del colegio ha entrado todavía");
  else {
    const days = daysBetween(input.lastActiveAt, input.now);
    if (days >= 14) raise("riesgo", `Nadie entra desde hace ${days} días`);
    else if (days >= 7) raise("atencion", `Nadie entra desde hace ${days} días`);
  }

  if (input.inClassPeriod && input.sections > 0) {
    if (input.sectionsWithAttendance7d === 0) raise("riesgo", "Ninguna sección tomó asistencia esta semana");
    else if (input.sectionsWithAttendance7d * 2 < input.sections)
      raise(
        "atencion",
        `Solo ${input.sectionsWithAttendance7d} de ${input.sections} secciones tomaron asistencia esta semana`,
      );
    if (input.teachers > 0 && input.teachersActive7d * 2 < input.teachers)
      raise("atencion", `Solo ${input.teachersActive7d} de ${input.teachers} maestros entraron esta semana`);
  }

  if (input.owedMonths >= 3) raise("riesgo", `Debe ${input.owedMonths} meses`);
  else if (input.owedMonths === 2) raise("atencion", "Debe 2 meses");

  return { level, reasons };
}

/** Enlace de WhatsApp con el mensaje escrito (teléfono hondureño de 8 dígitos o con código de país). */
export function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  const full = digits.length === 8 ? `504${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

/** Número del recibo de un cobro: JC-AAAAMM-XXXXXX (el mes y el principio del id del cobro). */
export function platformReceiptNumber(charge: Pick<PlatformChargeDto, "id" | "period">): string {
  return `JC-${charge.period.replace("-", "")}-${charge.id.slice(0, 6).toUpperCase()}`;
}

// ───────────────────────────── Avisos de la plataforma ─────────────────────────────

export const PLATFORM_NOTICE_KINDS = ["novedad", "mantenimiento", "importante", "cobro"] as const;
export type PlatformNoticeKind = (typeof PLATFORM_NOTICE_KINDS)[number];

export const PLATFORM_NOTICE_KIND_LABELS: Record<PlatformNoticeKind, string> = {
  novedad: "Novedad",
  mantenimiento: "Mantenimiento",
  importante: "Importante",
  cobro: "Pago pendiente",
};

/** A quién le sale el aviso dentro de cada colegio. */
export const PLATFORM_NOTICE_AUDIENCES = ["direccion", "personal", "todos"] as const;
export type PlatformNoticeAudience = (typeof PLATFORM_NOTICE_AUDIENCES)[number];

export const PLATFORM_NOTICE_AUDIENCE_LABELS: Record<PlatformNoticeAudience, string> = {
  direccion: "Solo la dirección",
  personal: "Todo el personal",
  todos: "Todos (también familias y alumnos)",
};

/** Cargos que ven cada público (los regionales cuentan como personal en los avisos a todos los colegios). */
export const PLATFORM_NOTICE_ROLES: Record<PlatformNoticeAudience, readonly Role[]> = {
  direccion: ["admin"],
  personal: [
    "admin",
    "coordinador",
    "finanzas",
    "secretaria",
    "docente",
    "enfermeria",
    "psicologia",
    "director_departamental",
    "director_distrital",
  ],
  todos: [
    "admin",
    "coordinador",
    "finanzas",
    "secretaria",
    "docente",
    "enfermeria",
    "psicologia",
    "director_departamental",
    "director_distrital",
    "padre",
    "estudiante",
  ],
};

export const platformNoticeInputSchema = z
  .object({
    title: z
      .string({ error: "Escribe el título" })
      .trim()
      .min(3, { error: "Escribe el título" })
      .max(120, { error: "Máximo 120 caracteres" }),
    body: z
      .string({ error: "Escribe el mensaje" })
      .trim()
      .min(3, { error: "Escribe el mensaje" })
      .max(1500, { error: "Máximo 1500 caracteres" }),
    kind: z.enum(PLATFORM_NOTICE_KINDS, { error: "Elige el tipo de aviso" }),
    audience: z.enum(PLATFORM_NOTICE_AUDIENCES, { error: "Elige a quién le sale" }),
    /** null = todos los colegios. */
    schoolId: z.uuid({ error: "Colegio inválido" }).nullable().default(null),
    /** Desde qué día sale (por defecto, hoy) y hasta qué día (incluido). AAAA-MM-DD, hora de Honduras. */
    startsOn: z.string().refine(isIsoDate, { error: "Fecha inválida" }).optional(),
    endsOn: z.string({ error: "Elige hasta qué día sale" }).refine(isIsoDate, { error: "Fecha inválida" }),
  })
  .refine((v) => !v.startsOn || v.startsOn <= v.endsOn, {
    error: "El último día no puede ser antes del primero",
    path: ["endsOn"],
  });
export type PlatformNoticeInput = z.input<typeof platformNoticeInputSchema>;

export type PlatformNoticeStatus = "programado" | "activo" | "terminado";

/** Un aviso tal como lo ve el equipo de la plataforma. */
export interface PlatformNoticeDto {
  id: string;
  title: string;
  body: string;
  kind: PlatformNoticeKind;
  audience: PlatformNoticeAudience;
  schoolId: string | null;
  schoolName: string | null;
  startsOn: string;
  endsOn: string;
  status: PlatformNoticeStatus;
  /** Personas que tocaron «Entendido». */
  reads: number;
  createdByName: string;
  createdAt: string;
}

/** Lo que ve cada persona en su panel. */
export interface MyPlatformNoticeDto {
  id: string;
  title: string;
  body: string;
  kind: PlatformNoticeKind;
  startsOn: string;
}
