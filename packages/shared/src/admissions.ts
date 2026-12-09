import { z } from "zod";
import { nationalIdSchema, phoneSchema, RELATIONSHIPS, SEXES } from "./enrollment";
import { isIsoDate } from "./weeks";

/**
 * Admisiones en línea: una familia nueva llena la solicitud en la página pública del centro (sin
 * cuenta), sube los documentos y recibe un código para ver cómo va. La secretaría la revisa, le
 * escribe a la familia y, cuando la acepta, la matricula: el alumno y su responsable quedan creados.
 */

export const ADMISSION_STATUSES = [
  "recibida",
  "en_revision",
  "aceptada",
  "en_espera",
  "rechazada",
  "matriculada",
] as const;
export type AdmissionStatus = (typeof ADMISSION_STATUSES)[number];

export const ADMISSION_STATUS_LABELS: Record<AdmissionStatus, string> = {
  recibida: "Recibida",
  en_revision: "En revisión",
  aceptada: "Aceptada",
  en_espera: "En lista de espera",
  rechazada: "No admitida",
  matriculada: "Matriculada",
};

/** Lo que ve la familia al consultar (sin detalles internos). */
export const ADMISSION_STATUS_FAMILY: Record<AdmissionStatus, string> = {
  recibida: "El centro recibió tu solicitud y la va a revisar.",
  en_revision: "El centro está revisando tu solicitud.",
  aceptada: "¡Tu solicitud fue aceptada! El centro te indicará cómo completar la matrícula.",
  en_espera: "Tu solicitud está en lista de espera: el centro te avisará si se abre un cupo.",
  rechazada: "Esta vez el centro no pudo admitir la solicitud.",
  matriculada: "¡Matrícula completa! Bienvenidos al centro.",
};

/** A qué estados se puede pasar a mano (matriculada solo al matricular). */
export const ADMISSION_MANUAL_STATUSES = ["en_revision", "aceptada", "en_espera", "rechazada"] as const;

export const ADMISSION_DOC_KINDS = ["partida", "identidad", "boleta", "foto", "otro"] as const;
export type AdmissionDocKind = (typeof ADMISSION_DOC_KINDS)[number];
export const ADMISSION_DOC_LABELS: Record<AdmissionDocKind, string> = {
  partida: "Partida de nacimiento",
  identidad: "Identidad del responsable",
  boleta: "Última boleta de calificaciones",
  foto: "Foto del alumno",
  otro: "Otro documento",
};
/**
 * Hasta 8 documentos de hasta 10 MB cada uno. Las fotos se achican en el teléfono antes de subirse
 * (quedan en 0.5 a 1.5 MB); el tope pesa sobre todo para los PDF escaneados.
 */
export const ADMISSION_MAX_DOCS = 8;
export const ADMISSION_DOC_MAX_BYTES = 10 * 1024 * 1024;

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());

/** Lo que la dirección configura: si recibe solicitudes, para qué año y grados, y qué pide. */
export const admissionSettingsInputSchema = z.object({
  enabled: z.boolean(),
  schoolYearId: z.uuid({ error: "Elige el año escolar" }),
  gradeIds: z.array(z.uuid()).min(1, { error: "Elige al menos un grado" }).max(40),
  intro: optionalText(1500),
  requirements: optionalText(1500),
});
export type AdmissionSettingsInput = z.infer<typeof admissionSettingsInputSchema>;

export interface AdmissionSettingsDto {
  enabled: boolean;
  schoolYearId: string | null;
  gradeIds: string[];
  intro: string | null;
  requirements: string | null;
}

/** La página pública del centro: si recibe solicitudes y a qué grados. */
export interface PublicAdmissionDto {
  open: boolean;
  schoolYearName: string | null;
  grades: Array<{ id: string; name: string }>;
  intro: string | null;
  requirements: string | null;
}

const namePart = z
  .string()
  .trim()
  .min(2, { error: "Escribe al menos 2 letras" })
  .max(80)
  .regex(/^[\p{L}\p{M}' .-]+$/u, { error: "Solo letras" });

/** La solicitud que llena la familia. */
export const admissionApplicationInputSchema = z.object({
  gradeId: z.uuid({ error: "Elige el grado" }),
  firstNames: namePart,
  lastNames: namePart,
  birthDate: z.string().refine(isIsoDate, { error: "Escribe la fecha de nacimiento" }),
  sex: z.enum(SEXES, { error: "Elige una opción" }),
  nationalId: z.preprocess(blank, nationalIdSchema.optional()),
  previousSchool: optionalText(150),
  medicalNotes: optionalText(1000),
  notes: optionalText(1500),
  guardian: z.object({
    fullName: z.string().trim().min(5, { error: "Escribe el nombre completo" }).max(150),
    nationalId: z.preprocess(blank, nationalIdSchema.optional()),
    /** La secretaría llama o escribe por WhatsApp: el teléfono es obligatorio. */
    phone: phoneSchema,
    email: z.preprocess(
      blank,
      z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email({ error: "Correo inválido" }))
        .optional(),
    ),
    relationship: z.enum(RELATIONSHIPS, { error: "Elige el parentesco" }),
  }),
  /** Aceptó que el centro use estos datos para la admisión. */
  consent: z.literal(true, { error: "Marca la casilla para enviar la solicitud" }),
  /** Trampa para robots: una persona nunca la llena (está oculta). */
  website: z.string().max(0).optional(),
});
export type AdmissionApplicationInput = z.infer<typeof admissionApplicationInputSchema>;

export interface AdmissionCreatedDto {
  code: string;
  /** Para subir los documentos en la siguiente hora (solo lo tiene quien envió la solicitud). */
  uploadToken: string;
}

/** Consultar cómo va: el código y la fecha de nacimiento del alumno (las dos cosas). */
export const admissionLookupSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => v.replace(/[^A-Z0-9]/g, ""))
    .pipe(z.string().length(8, { error: "El código tiene 8 letras y números" })),
  birthDate: z.string().refine(isIsoDate, { error: "Escribe la fecha de nacimiento del alumno" }),
});

export interface AdmissionPublicStatusDto {
  code: string;
  studentName: string;
  gradeName: string;
  status: AdmissionStatus;
  statusText: string;
  /** Lo que la secretaría le escribió a la familia. */
  message: string | null;
  submittedAt: string;
  documents: Array<{ id: string; kind: AdmissionDocKind; fileName: string }>;
}

export const admissionStatusInputSchema = z.object({
  status: z.enum(ADMISSION_MANUAL_STATUSES),
  familyMessage: optionalText(1000),
  staffNotes: optionalText(2000),
});

export const admissionEnrollSchema = z.object({ sectionId: z.uuid({ error: "Elige la sección" }) });

export interface AdmissionDocumentDto {
  id: string;
  kind: AdmissionDocKind;
  fileName: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export interface AdmissionListItemDto {
  id: string;
  code: string;
  studentName: string;
  gradeId: string;
  gradeName: string;
  guardianName: string;
  guardianPhone: string | null;
  status: AdmissionStatus;
  documents: number;
  submittedAt: string;
}

export interface AdmissionDetailDto extends AdmissionListItemDto {
  firstNames: string;
  lastNames: string;
  birthDate: string;
  sex: (typeof SEXES)[number];
  nationalId: string | null;
  previousSchool: string | null;
  medicalNotes: string | null;
  notes: string | null;
  guardianNationalId: string | null;
  guardianEmail: string | null;
  guardianRelationship: (typeof RELATIONSHIPS)[number];
  schoolYearId: string;
  familyMessage: string | null;
  staffNotes: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  studentId: string | null;
  documentList: AdmissionDocumentDto[];
}

export interface AdmissionInboxDto {
  items: AdmissionListItemDto[];
  counts: Record<AdmissionStatus, number>;
}

/** Código para la familia: 8 letras y números sin los que se confunden (0/O, 1/I/L). */
export const ADMISSION_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const formatAdmissionCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
