import { z } from "zod";
import { phoneSchema } from "./enrollment";
import { isIsoDate } from "./weeks";

/**
 * Enfermería y psicología del centro.
 *
 * - Ficha de salud de cada alumno (tipo de sangre, alergias, medicamentos, a quién llamar) y las
 *   visitas a enfermería, que la familia ve y de las que recibe aviso en el teléfono.
 * - Psicología u orientación: notas de cada atención, confidenciales (solo las lee el personal de
 *   psicología; la dirección solo ve fechas y cuántas). Los maestros derivan alumnos con un motivo.
 */

const blank = (v: unknown) => (v === null || (typeof v === "string" && v.trim() === "") ? undefined : v);
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());

export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

export const healthRecordInputSchema = z.object({
  bloodType: z.preprocess(blank, z.enum(BLOOD_TYPES, { error: "Tipo de sangre inválido" }).optional()),
  allergies: optionalText(500),
  conditions: optionalText(500),
  medications: optionalText(500),
  emergencyName: optionalText(150),
  emergencyPhone: z.preprocess(blank, phoneSchema.optional()),
  insurance: optionalText(150),
  doctor: optionalText(150),
  notes: optionalText(1000),
});
export type HealthRecordInput = z.infer<typeof healthRecordInputSchema>;

export interface HealthRecordDto {
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  bloodType: BloodType | null;
  allergies: string | null;
  conditions: string | null;
  medications: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  insurance: string | null;
  doctor: string | null;
  notes: string | null;
  /** Lo que se anotó en «Salud» al matricular. */
  enrollmentNotes: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  guardians: Array<{ name: string; relationship: string; phone: string | null; isPrimary: boolean }>;
}

export const NURSE_OUTCOMES = [
  "regreso_a_clase",
  "descanso",
  "enviado_a_casa",
  "referido",
  "emergencia",
] as const;
export type NurseOutcome = (typeof NURSE_OUTCOMES)[number];
export const NURSE_OUTCOME_LABELS: Record<NurseOutcome, string> = {
  regreso_a_clase: "Regresó a clase",
  descanso: "Descansó en enfermería",
  enviado_a_casa: "Se fue a casa con la familia",
  referido: "Se recomendó ir al médico",
  emergencia: "Emergencia: traslado a un centro de salud",
};

export const nurseVisitInputSchema = z.object({
  studentId: z.uuid({ error: "Elige al alumno" }),
  reason: z.string().trim().min(3, { error: "Escribe el motivo" }).max(300),
  care: optionalText(1000),
  medication: optionalText(300),
  temperature: z.preprocess(
    (v) => (blank(v) === undefined ? undefined : Number(String(v).replace(",", "."))),
    z
      .number({ error: "Temperatura inválida" })
      .min(34, { error: "Revisa la temperatura (°C)" })
      .max(43, { error: "Revisa la temperatura (°C)" })
      .optional(),
  ),
  outcome: z.enum(NURSE_OUTCOMES, { error: "Elige cómo terminó" }),
  /** Avisar ya al teléfono de la familia (la visita la ve igual en CONECTA). */
  notifyFamily: z.boolean().default(true),
});
export type NurseVisitInput = z.input<typeof nurseVisitInputSchema>;

export interface NurseVisitDto {
  id: string;
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  occurredAt: string;
  reason: string;
  care: string | null;
  medication: string | null;
  temperature: number | null;
  outcome: NurseOutcome;
  byName: string;
  familyNotified: boolean;
}

/** Lo que ve la familia de la salud de su hijo: lo esencial de la ficha y las visitas a enfermería. */
export interface FamilyHealthDto {
  bloodType: BloodType | null;
  allergies: string | null;
  conditions: string | null;
  medications: string | null;
  visits: Array<Omit<NurseVisitDto, "studentName" | "sectionLabel" | "familyNotified" | "studentId">>;
}

export interface HealthStudentDto {
  id: string;
  fullName: string;
  sectionLabel: string | null;
  /** Tiene alergias o condiciones anotadas (para resaltarlo en la lista). */
  alert: boolean;
}

// ───────────────────────────── Psicología y orientación ─────────────────────────────

export const COUNSELING_KINDS = [
  "entrevista_alumno",
  "reunion_familia",
  "seguimiento",
  "derivacion_externa",
  "otro",
] as const;
export type CounselingKind = (typeof COUNSELING_KINDS)[number];
export const COUNSELING_KIND_LABELS: Record<CounselingKind, string> = {
  entrevista_alumno: "Entrevista con el alumno",
  reunion_familia: "Reunión con la familia",
  seguimiento: "Seguimiento",
  derivacion_externa: "Derivación a un especialista",
  otro: "Otra atención",
};

export const counselingNoteInputSchema = z.object({
  studentId: z.uuid({ error: "Elige al alumno" }),
  sessionDate: z.string().refine(isIsoDate, { error: "Escribe la fecha" }),
  kind: z.enum(COUNSELING_KINDS, { error: "Elige el tipo de atención" }),
  summary: z.string().trim().min(3, { error: "Escribe lo principal de la atención" }).max(5000),
  agreements: optionalText(2000),
  followUpOn: z.preprocess(blank, z.string().refine(isIsoDate, { error: "Fecha inválida" }).optional()),
});
export type CounselingNoteInput = z.infer<typeof counselingNoteInputSchema>;
export const counselingNoteUpdateSchema = counselingNoteInputSchema.omit({ studentId: true });

export interface CounselingNoteDto {
  id: string;
  studentId: string;
  sessionDate: string;
  kind: CounselingKind;
  summary: string;
  agreements: string | null;
  followUpOn: string | null;
  byName: string;
  /** Solo quien la escribió la puede corregir. */
  mine: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Un alumno atendido: lo que ve la dirección (sin el contenido) y la lista de psicología. */
export interface CounselingCaseDto {
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  sessions: number;
  lastSession: string;
  nextFollowUp: string | null;
}

export const REFERRAL_STATUSES = ["pendiente", "en_atencion", "cerrada"] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];
export const REFERRAL_STATUS_LABELS: Record<ReferralStatus, string> = {
  pendiente: "Por atender",
  en_atencion: "En atención",
  cerrada: "Cerrada",
};

export const referralInputSchema = z.object({
  studentId: z.uuid({ error: "Elige al alumno" }),
  reason: z
    .string()
    .trim()
    .min(10, { error: "Cuenta en pocas palabras qué observaste (al menos 10 letras)" })
    .max(1000),
});

export const referralUpdateSchema = z.object({
  status: z.enum(REFERRAL_STATUSES),
  /** Lo que ve quien derivó: corto y sin detalles confidenciales. */
  response: optionalText(500),
});

export interface ReferralDto {
  id: string;
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  reason: string;
  byName: string;
  createdAt: string;
  status: ReferralStatus;
  response: string | null;
  attendedByName: string | null;
  attendedAt: string | null;
}

export interface CounselingStudentDto {
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  notes: CounselingNoteDto[];
  referrals: ReferralDto[];
}
