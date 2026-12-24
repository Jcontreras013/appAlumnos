import { z } from "zod";
import { isIsoDate } from "./weeks";

// ───────────────────────────── Formatos de Honduras ─────────────────────────────

const digits = (value: string) => value.replace(/\D/g, "");

/** Número de identidad: 13 dígitos. Se acepta con guiones o espacios ("0801-2015-12345"). */
export const nationalIdSchema = z
  .string()
  .trim()
  .transform(digits)
  .pipe(z.string().regex(/^\d{13}$/, { error: "La identidad debe tener 13 dígitos" }));

export function formatNationalId(id: string | null | undefined): string {
  if (!id) return "—";
  const d = digits(id);
  return d.length === 13 ? `${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8)}` : id;
}

/** Teléfono hondureño de 8 dígitos; se acepta con +504, espacios o guiones. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => digits(v).replace(/^504(?=\d{8}$)/, ""))
  .pipe(z.string().regex(/^[2-9]\d{7}$/, { error: "El teléfono debe tener 8 dígitos" }));

export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  return phone.length === 8 ? `${phone.slice(0, 4)}-${phone.slice(4)}` : phone;
}

/** Campo opcional de formulario: "" o espacios cuentan como "no lo llenó". */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (v) => (v === null || v === undefined || (typeof v === "string" && v.trim() === "") ? undefined : v),
    schema.optional(),
  );
}

const isoDateSchema = z.string().refine(isIsoDate, { error: "Fecha inválida" });

/**
 * Fechas como las escribe una secretaria o las exporta Excel: "2015-03-21", "21/03/2015", "21-3-2015".
 * Devuelve AAAA-MM-DD o null si no se entiende (nunca adivina el formato mes/día).
 */
export function parseFlexibleDate(value: string): string | null {
  const v = value.trim();
  if (isIsoDate(v)) return v;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]?.padStart(2, "0")}-${m[1]?.padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

// ───────────────────────────── Alumnos y responsables ─────────────────────────────

export const RELATIONSHIPS = ["madre", "padre", "tutor", "abuelo", "otro"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];
export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  madre: "Madre",
  padre: "Padre",
  tutor: "Tutor/a",
  abuelo: "Abuelo/a",
  otro: "Otro",
};

export const SEXES = ["F", "M"] as const;
export const SEX_LABELS: Record<(typeof SEXES)[number], string> = { F: "Femenino", M: "Masculino" };

const namePart = z.string().trim().min(2, { error: "Muy corto" }).max(80);

export const studentFieldsSchema = z.object({
  firstNames: namePart,
  lastNames: namePart,
  nationalId: optional(nationalIdSchema),
  birthDate: optional(isoDateSchema),
  sex: optional(z.enum(SEXES)),
  medicalNotes: optional(z.string().trim().max(1000)),
  notes: optional(z.string().trim().max(2000)),
  /**
   * Responde por sí mismo (mayor de edad, o paga él su colegiatura): no necesita responsables y desde
   * su cuenta ve sus cobros y paga. Sin el dato (p. ej. al corregir desde otra pantalla) no cambia.
   */
  selfResponsible: z.boolean().optional(),
  /**
   * Centro de donde viene (si llegó de otro colegio que no usa CONECTA). Vacío = se borra; sin el dato
   * (otra pantalla) = no cambia.
   */
  previousSchool: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(150).nullable().optional(),
  ),
});
export type StudentFields = z.infer<typeof studentFieldsSchema>;

/** Edad cumplida en una fecha (para sugerir «responde por sí mismo» a los mayores de edad). */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export const guardianInputSchema = z
  .object({
    fullName: z.string().trim().min(3, { error: "Escribe el nombre completo" }).max(150),
    nationalId: optional(nationalIdSchema),
    phone: optional(phoneSchema),
    email: optional(
      z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email({ error: "Correo inválido" })),
    ),
    relationship: z.enum(RELATIONSHIPS, { error: "Elige el parentesco" }),
    isPrimary: z.boolean().default(false),
  })
  .refine((g) => g.phone || g.email, {
    error: "Indica al menos un teléfono o un correo para contactarlo",
    path: ["phone"],
  });
export type GuardianInput = z.infer<typeof guardianInputSchema>;

/**
 * Corregir a un responsable desde la ficha de un alumno. Sus datos son los mismos para todos sus
 * hijos en el centro; el parentesco es con este alumno. Un dato vacío se borra.
 */
export const guardianUpdateSchema = z
  .object({
    fullName: z.string().trim().min(3, { error: "Escribe el nombre completo" }).max(150),
    nationalId: optional(nationalIdSchema),
    phone: optional(phoneSchema),
    email: optional(
      z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email({ error: "Correo inválido" })),
    ),
    relationship: z.enum(RELATIONSHIPS, { error: "Elige el parentesco" }),
  })
  .refine((g) => g.phone || g.email, {
    error: "Indica al menos un teléfono o un correo para contactarlo",
    path: ["phone"],
  });
export type GuardianUpdate = z.infer<typeof guardianUpdateSchema>;

export const createStudentInputSchema = studentFieldsSchema
  .extend({
    guardians: z
      .array(guardianInputSchema)
      .max(4)
      .refine((list) => list.filter((g) => g.isPrimary).length <= 1, {
        error: "Solo puede haber un responsable principal",
      }),
    /** Si viene, el alumno queda matriculado de una vez en esa sección (del año vigente). */
    sectionId: optional(z.uuid()),
  })
  .refine((v) => v.selfResponsible || v.guardians.length > 0, {
    error: "Agrega al menos un responsable (o marca que el alumno responde por sí mismo)",
    path: ["guardians"],
  });
export type CreateStudentInput = z.infer<typeof createStudentInputSchema>;

export const enrollInputSchema = z.object({
  studentId: z.uuid(),
  sectionId: z.uuid({ error: "Elige la sección" }),
});

/** Retiro normal (la familia lo pide, traslado, etc.) o deserción: el alumno dejó de asistir sin trámite. */
export const WITHDRAW_KINDS = ["retiro", "desertor"] as const;
export type WithdrawKind = (typeof WITHDRAW_KINDS)[number];
export const WITHDRAW_KIND_LABELS: Record<WithdrawKind, string> = {
  retiro: "Retiro",
  desertor: "Deserción",
};

export const withdrawInputSchema = z.object({
  withdrawnOn: isoDateSchema,
  reason: z.string().trim().min(3, { error: "Indica el motivo del retiro" }).max(500),
  kind: z.enum(WITHDRAW_KINDS, { error: "Elige el tipo de retiro" }).default("retiro"),
});

// ───────────────────────────── Importación desde Excel ─────────────────────────────

/** Columnas del archivo de importación. Los encabezados se reconocen sin importar tildes ni mayúsculas. */
export const IMPORT_COLUMNS = [
  { key: "nombres", label: "Nombres", required: true, aliases: ["nombre", "nombres_alumno"] },
  { key: "apellidos", label: "Apellidos", required: true, aliases: ["apellido", "apellidos_alumno"] },
  { key: "identidad", label: "Identidad", required: false, aliases: ["dni", "identidad_alumno"] },
  { key: "fecha_nacimiento", label: "Fecha de nacimiento", required: false, aliases: ["nacimiento"] },
  { key: "sexo", label: "Sexo", required: false, aliases: ["genero"] },
  { key: "grado", label: "Grado", required: true, aliases: ["curso"] },
  { key: "seccion", label: "Sección", required: true, aliases: ["seccion_alumno", "paralelo"] },
  { key: "responsable", label: "Responsable", required: true, aliases: ["encargado", "padre_o_madre"] },
  { key: "parentesco", label: "Parentesco", required: false, aliases: ["relacion"] },
  {
    key: "identidad_responsable",
    label: "Identidad del responsable",
    required: false,
    aliases: ["dni_responsable"],
  },
  { key: "telefono", label: "Teléfono", required: false, aliases: ["celular", "telefono_responsable"] },
  { key: "correo", label: "Correo", required: false, aliases: ["email", "correo_responsable"] },
  {
    key: "alergias",
    label: "Alergias o condiciones",
    required: false,
    aliases: ["condiciones", "notas_medicas"],
  },
] as const;
export type ImportColumnKey = (typeof IMPORT_COLUMNS)[number]["key"];

export function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Encuentra qué columna del archivo corresponde a cada campo. Devuelve también las que faltan. */
export interface ImportColumn<K extends string = string> {
  key: K;
  label: string;
  required: boolean;
  aliases: readonly string[];
}

/** Ubica cada columna conocida en los encabezados del archivo (sin importar tildes ni mayúsculas). */
export function mapHeaders<K extends string>(
  columns: readonly ImportColumn<K>[],
  headers: string[],
): { mapping: Partial<Record<K, number>>; missing: string[] } {
  const normalized = headers.map(normalizeHeader);
  const mapping: Partial<Record<K, number>> = {};
  for (const column of columns) {
    // El nombre visible de la columna (el de la plantilla) también vale como encabezado.
    const candidates: string[] = [column.key, ...column.aliases, normalizeHeader(column.label)];
    const index = normalized.findIndex((h) => candidates.includes(h));
    if (index >= 0) mapping[column.key] = index;
  }
  const missing = columns.filter((c) => c.required && mapping[c.key] === undefined).map((c) => c.label);
  return { mapping, missing };
}

export function mapImportHeaders(headers: string[]): {
  mapping: Partial<Record<ImportColumnKey, number>>;
  missing: string[];
} {
  return mapHeaders(IMPORT_COLUMNS, headers);
}

export type ImportRow = Partial<Record<ImportColumnKey, string>>;

export const importInputSchema = z.object({
  rows: z
    .array(z.record(z.string(), z.string()))
    .min(1, { error: "El archivo no tiene filas" })
    .max(2000, { error: "Máximo 2,000 alumnos por archivo" }),
  dryRun: z.boolean(),
});

// ───────────────────────────── DTOs ─────────────────────────────

export interface GuardianDto {
  id: string;
  fullName: string;
  nationalId: string | null;
  phone: string | null;
  email: string | null;
}

export interface GuardianLinkDto extends GuardianDto {
  relationship: Relationship;
  isPrimary: boolean;
  /** Ya tiene cuenta en el portal de familias. */
  hasPortalAccess: boolean;
}

export interface EnrollmentDto {
  id: string;
  schoolYearId: string;
  schoolYearName: string;
  sectionId: string;
  sectionLabel: string;
  status: "activa" | "retirada";
  enrolledOn: string;
  withdrawnOn: string | null;
  withdrawReason: string | null;
  withdrawKind: WithdrawKind;
}

/**
 * Fotos de los alumnos: se guardan cuadradas de 400 px (unos 20-40 KB). La foto original puede pesar
 * hasta 10 MB (el servidor la achica); en el teléfono ya se achica antes de subir.
 */
export const STUDENT_PHOTO_SIDE = 400;
export const STUDENT_PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** Para la carga de muchas fotos: a qué alumno corresponde cada número de identidad. */
/** Lo mínimo para el encabezado del alumno en su aula: su nombre y su foto. */
export interface StudentCardDto {
  studentId: string;
  name: string;
  photoVersion: number | null;
}

export interface StudentPhotoMatchDto {
  nationalId: string;
  studentId: string;
  name: string;
  sectionLabel: string | null;
  hasPhoto: boolean;
}

export interface StudentListItemDto {
  id: string;
  firstNames: string;
  lastNames: string;
  nationalId: string | null;
  /** Versión de la foto (ms) para la dirección de la imagen; null = sin foto. */
  photoVersion: number | null;
  /** Matrícula del año vigente, si tiene. */
  enrollment: Pick<EnrollmentDto, "id" | "sectionId" | "sectionLabel" | "status"> | null;
  primaryGuardian: Pick<GuardianDto, "fullName" | "phone"> | null;
}

/**
 * Lo que la dirección delega a los maestros (la matrícula y la entrega de credenciales) y, para un
 * maestro, sus secciones.
 */
export interface EnrollmentSettingsDto {
  teachersEnroll: boolean;
  /** Cada maestro crea las cuentas que faltan (familias y aula virtual) en sus secciones. */
  teachersGiveAccess: boolean;
  /** Secciones del año vigente donde quien pregunta da clase (vacío para la oficina). */
  mySectionIds: string[];
}

/** La dirección cambia uno o los dos permisos de los maestros. */
export const teacherDelegationInputSchema = z
  .object({ teachersEnroll: z.boolean().optional(), teachersGiveAccess: z.boolean().optional() })
  .refine((v) => v.teachersEnroll !== undefined || v.teachersGiveAccess !== undefined, {
    error: "Indica qué permiso cambiar",
  });
export type TeacherDelegationInput = z.infer<typeof teacherDelegationInputSchema>;

export interface StudentDetailDto {
  id: string;
  firstNames: string;
  lastNames: string;
  nationalId: string | null;
  /** Versión de la foto (ms); null = sin foto. */
  photoVersion: number | null;
  birthDate: string | null;
  sex: "F" | "M" | null;
  medicalNotes: string | null;
  notes: string | null;
  /** Correo del alumno (para entrar al aula virtual si no tiene identidad a mano). */
  email: string | null;
  /** Ya tiene su cuenta del aula virtual. */
  hasStudentAccess: boolean;
  /** Responde por sí mismo: sin responsables obligatorios; ve sus cobros y paga desde su cuenta. */
  selfResponsible: boolean;
  /** Centro de donde viene, si se anotó al matricularlo. */
  previousSchool: string | null;
  guardians: GuardianLinkDto[];
  enrollments: EnrollmentDto[];
  /** Hermanos: otros alumnos que comparten algún responsable. */
  siblings: Array<{ id: string; fullName: string }>;
  createdAt: string;
}

export interface ImportRowResultDto {
  row: number;
  student: string;
  section: string | null;
  errors: string[];
}

export interface ImportResultDto {
  dryRun: boolean;
  total: number;
  valid: number;
  created: number;
  guardiansReused: number;
  rows: ImportRowResultDto[];
}

// ───────────────────────────── Traslados entre centros ─────────────────────────────

/** Un centro de CONECTA al que se puede trasladar un alumno (primero los del mismo departamento). */
export interface TransferTargetDto {
  id: string;
  name: string;
  code: string | null;
  districtName: string | null;
  departmentName: string | null;
  /** Del mismo departamento que el centro que traslada. */
  sameDepartment?: boolean;
}

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/**
 * A un centro de CONECTA (`toSchoolId`: lo recibe allá) o a uno que no usa CONECTA
 * (`externalSchoolName`: se imprime la constancia para la familia). Uno de los dos.
 */
export const transferInputSchema = z
  .object({
    toSchoolId: z.preprocess(
      blankToUndefined,
      z.uuid({ error: "Elige el centro al que se traslada" }).optional(),
    ),
    externalSchoolName: z.preprocess(
      blankToUndefined,
      z.string().trim().min(3, { error: "Escribe el nombre del centro" }).max(150).optional(),
    ),
    date: isoDateSchema,
    notes: z.preprocess(blankToUndefined, z.string().trim().max(500).optional()),
  })
  .superRefine((v, ctx) => {
    if (!v.toSchoolId && !v.externalSchoolName) {
      ctx.addIssue({
        code: "custom",
        path: ["toSchoolId"],
        message: "Elige el centro al que se traslada",
      });
    }
  });
export type TransferInput = z.infer<typeof transferInputSchema>;

/** El centro que recibe no acepta el traslado (le llegó por error, no tiene cupo…). */
export const rejectTransferSchema = z.object({
  reason: z.string().trim().min(3, { error: "Escribe por qué no se recibe" }).max(300),
});

export const receiveTransferSchema = z.object({ sectionId: z.uuid({ error: "Elige la sección" }) });

/** Lo que viaja con el alumno: sus datos, sus responsables y cómo iba en el centro anterior. */
export interface TransferSnapshot {
  student: {
    firstNames: string;
    lastNames: string;
    nationalId: string | null;
    birthDate: string | null;
    sex: "F" | "M" | null;
    medicalNotes: string | null;
  };
  guardians: Array<{
    fullName: string;
    nationalId: string | null;
    phone: string | null;
    email: string | null;
    relationship: Relationship;
    isPrimary: boolean;
  }>;
  history: {
    schoolYearName: string | null;
    sectionLabel: string | null;
    periods: string[];
    subjects: Array<{ name: string; grades: Array<number | null> }>;
    attendance: { days: number; absent: number; rate: number | null };
  };
}

export const TRANSFER_STATUSES = ["pendiente", "recibido", "cancelado", "rechazado", "externo"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];
export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  pendiente: "Pendiente",
  recibido: "Recibido",
  cancelado: "Anulado",
  rechazado: "No recibido",
  externo: "A un centro sin CONECTA",
};

export interface TransferDto {
  id: string;
  /** Para el centro que pregunta: un alumno que se fue (salida) o que llegó (entrada). */
  direction: "salida" | "entrada";
  /**
   * pendiente: espera que el otro centro lo reciba · recibido · cancelado: lo anuló el centro de
   * origen · rechazado: el otro centro no lo recibió · externo: se fue a un centro que no usa CONECTA.
   */
  status: TransferStatus;
  fromSchoolName: string;
  toSchoolName: string;
  studentName: string;
  date: string;
  notes: string | null;
  createdByName: string;
  createdAt: string;
  receivedAt: string | null;
  /** El alumno en el centro de origen (salida) o en el de destino (ya recibido). */
  studentId: string | null;
  /** Por qué el otro centro no lo recibió. */
  rejectReason: string | null;
  snapshot: TransferSnapshot;
}
