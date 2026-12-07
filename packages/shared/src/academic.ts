import { z } from "zod";
import { BRAND_COLOR_KEYS } from "./brand";
import type { DayOffDto } from "./calendar";
import { isIsoDate, isMonday, WEEKDAYS, type Weekday } from "./weeks";

// ───────────────────────────── Estructura académica ─────────────────────────────

const isoDateSchema = z.string().refine(isIsoDate, { error: "Fecha inválida (usa AAAA-MM-DD)" });
const nameSchema = (max = 80) => z.string().trim().min(1, { error: "Escribe un nombre" }).max(max);

export const schoolYearInputSchema = z
  .object({
    name: nameSchema(40),
    startsOn: isoDateSchema,
    endsOn: isoDateSchema,
  })
  .refine((v) => v.startsOn < v.endsOn, {
    error: "La fecha de fin debe ser posterior a la de inicio",
    path: ["endsOn"],
  });
export type SchoolYearInput = z.infer<typeof schoolYearInputSchema>;

export const gradeInputSchema = z.object({
  name: nameSchema(),
  sortOrder: z.coerce.number().int().min(0).max(100).default(0),
});
export type GradeInput = z.infer<typeof gradeInputSchema>;

export const sectionInputSchema = z.object({
  schoolYearId: z.uuid({ error: "Elige el año lectivo" }),
  gradeId: z.uuid({ error: "Elige el grado" }),
  name: nameSchema(20),
  /** Cupo máximo. Vacío = sin límite. */
  capacity: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.coerce.number().int().min(1, { error: "El cupo debe ser al menos 1" }).max(200).nullable(),
  ),
  /** Jornada (matutina, nocturna, fin de semana…). Vacío = la de siempre, de lunes a viernes. */
  shiftId: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().optional()),
});
export type SectionInput = z.infer<typeof sectionInputSchema>;

/** Corregir una sección: nombre, cupo y jornada (el grado y el año no cambian: tiene alumnos de ese grado). */
export const sectionUpdateSchema = sectionInputSchema.pick({ name: true, capacity: true, shiftId: true });
export type SectionUpdate = z.infer<typeof sectionUpdateSchema>;

/**
 * Idioma en que se imparte la materia. En los colegios bilingües unas materias son en inglés: el
 * asistente de planificación escribe el borrador en ese idioma.
 */
export const SUBJECT_LANGUAGES = ["es", "en"] as const;
export type SubjectLanguage = (typeof SUBJECT_LANGUAGES)[number];
export const SUBJECT_LANGUAGE_LABELS: Record<SubjectLanguage, string> = { es: "Español", en: "Inglés" };

export const subjectInputSchema = z.object({
  name: nameSchema(),
  /** Si no se indica, queda como estaba (al crear: español). */
  language: z.enum(SUBJECT_LANGUAGES, { error: "Elige el idioma" }).optional(),
});
export type SubjectInput = z.infer<typeof subjectInputSchema>;

export const assignmentInputSchema = z.object({
  sectionId: z.uuid({ error: "Elige la sección" }),
  subjectId: z.uuid({ error: "Elige la materia" }),
  teacherUserId: z.uuid({ error: "Elige el docente" }),
});
export type AssignmentInput = z.infer<typeof assignmentInputSchema>;

/** Cambiar el docente de una clase conservando sus actividades, notas y planificaciones. */
export const assignmentTeacherSchema = assignmentInputSchema.pick({ teacherUserId: true });

// ───────────────────────────── Plantilla de planificación ─────────────────────────────

/**
 * Tipos de campo de la plantilla:
 * - texto: una línea ("Tema de la semana")
 * - parrafo: texto largo ("Contenidos")
 * - dias: un texto por día, de lunes a viernes ("Actividades por día")
 */
export const PLAN_FIELD_TYPES = ["texto", "parrafo", "dias"] as const;
export type PlanFieldType = (typeof PLAN_FIELD_TYPES)[number];

export const PLAN_FIELD_TYPE_LABELS: Record<PlanFieldType, string> = {
  texto: "Texto corto",
  parrafo: "Párrafo",
  dias: "Un texto por día (lunes a viernes)",
};

export const planFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, { error: "Clave inválida" }),
  label: z.string().trim().min(2, { error: "Escribe el nombre del campo" }).max(80),
  type: z.enum(PLAN_FIELD_TYPES),
  required: z.boolean(),
  help: z.string().trim().max(200).optional(),
});
export type PlanField = z.infer<typeof planFieldSchema>;

export const planTemplateInputSchema = z.object({
  fields: z
    .array(planFieldSchema)
    .min(1, { error: "La plantilla necesita al menos un campo" })
    .max(20, { error: "Máximo 20 campos" })
    .refine((fields) => new Set(fields.map((f) => f.key)).size === fields.length, {
      error: "Hay dos campos con la misma clave",
    }),
  /** Días antes del lunes en que vence la entrega (3 = el viernes anterior). */
  deadlineDaysBefore: z.coerce.number().int().min(0).max(14),
});
export type PlanTemplateInput = z.infer<typeof planTemplateInputSchema>;

/** Plantilla por defecto, basada en los elementos que pide el Currículo Nacional Básico. */
export const DEFAULT_PLAN_TEMPLATE: PlanTemplateInput = {
  deadlineDaysBefore: 3,
  fields: [
    { key: "tema", label: "Tema de la semana", type: "texto", required: true },
    {
      key: "estandar",
      label: "Estándar / expectativa de logro",
      type: "parrafo",
      required: true,
      help: "Lo que el alumno debe lograr al terminar la semana.",
    },
    { key: "contenidos", label: "Contenidos", type: "parrafo", required: true },
    {
      key: "actividades",
      label: "Actividades por día",
      type: "dias",
      required: true,
      help: "Inicio, desarrollo y cierre de cada clase.",
    },
    { key: "recursos", label: "Recursos y materiales", type: "parrafo", required: false },
    { key: "evaluacion", label: "Evaluación", type: "parrafo", required: true },
    {
      key: "tareas",
      label: "Tareas para la casa",
      type: "parrafo",
      required: false,
      help: "Cuando se active el portal de padres, esto será lo que vean las familias.",
    },
  ],
};

/** Convierte una etiqueta en clave de campo: "Recursos y materiales" => "recursos_y_materiales". */
export function fieldKeyFromLabel(label: string): string {
  const key = label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return /^[a-z]/.test(key) ? key : `campo_${key}`.slice(0, 40);
}

// ───────────────────────────── Planificaciones ─────────────────────────────

export const PLAN_STATUSES = ["borrador", "enviada", "devuelta", "aprobada"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const PLAN_STATUS_LABELS: Record<PlanStatus | "sin_iniciar", string> = {
  sin_iniciar: "Sin iniciar",
  borrador: "Borrador",
  enviada: "En revisión",
  devuelta: "Devuelta con observaciones",
  aprobada: "Aprobada",
};

export type DaysValue = Record<Weekday, string>;
export type PlanContent = Record<string, string | DaysValue>;

export const weekStartSchema = z.string().refine(isMonday, { error: "La semana debe empezar en lunes" });

const dayValueSchema = z.object(
  Object.fromEntries(WEEKDAYS.map((d) => [d, z.string().max(5000).default("")])) as Record<
    Weekday,
    z.ZodDefault<z.ZodString>
  >,
);

/** Valida el contenido contra los campos de la plantilla y descarta claves que no existen en ella. */
export function parsePlanContent(
  fields: readonly PlanField[],
  raw: unknown,
): { content: PlanContent; errors: Record<string, string> } {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const content: PlanContent = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const value = source[field.key];
    if (field.type === "dias") {
      const parsed = dayValueSchema.safeParse(value ?? {});
      if (!parsed.success) errors[field.key] = "Valor inválido";
      else
        content[field.key] = Object.fromEntries(WEEKDAYS.map((d) => [d, parsed.data[d].trim()])) as DaysValue;
    } else {
      const parsed = z
        .string()
        .max(10_000)
        .safeParse(value ?? "");
      if (!parsed.success) errors[field.key] = "Texto demasiado largo";
      else content[field.key] = parsed.data.trim();
    }
  }
  return { content, errors };
}

/** Campos obligatorios sin llenar. En "dias" basta con un día (hay semanas con feriados). */
export function missingRequiredFields(fields: readonly PlanField[], content: PlanContent): PlanField[] {
  return fields.filter((field) => {
    if (!field.required) return false;
    const value = content[field.key];
    if (field.type === "dias") {
      return !value || typeof value === "string" || WEEKDAYS.every((d) => !value[d]);
    }
    return typeof value !== "string" || value.length === 0;
  });
}

export const savePlanInputSchema = z.object({
  content: z.record(z.string(), z.unknown()),
  /** Versión que se editó: si alguien guardó otra cosa mientras tanto, se avisa en vez de pisarla. */
  version: z.number().int().positive().optional(),
});
export type SavePlanInput = z.infer<typeof savePlanInputSchema>;

export const createPlanInputSchema = z.object({
  assignmentId: z.uuid(),
  weekStart: weekStartSchema,
  /** Si viene, se copia el contenido de esa planificación (del mismo docente). */
  copyFromPlanId: z.uuid().optional(),
});
export type CreatePlanInput = z.infer<typeof createPlanInputSchema>;

export const reviewPlanInputSchema = z
  .object({
    decision: z.enum(["aprobar", "devolver"]),
    comment: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.decision === "aprobar" || (v.comment && v.comment.length >= 5), {
    error: "Al devolver una planificación explica qué debe corregirse",
    path: ["comment"],
  });
export type ReviewPlanInput = z.infer<typeof reviewPlanInputSchema>;

// ───────────────────────────── DTOs ─────────────────────────────

export interface SchoolYearDto {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  isCurrent: boolean;
}

export interface GradeDto {
  id: string;
  name: string;
  sortOrder: number;
}

export interface SectionDto {
  id: string;
  schoolYearId: string;
  gradeId: string;
  gradeName: string;
  name: string;
  /** "Primer grado A" */
  label: string;
  capacity: number | null;
  /** Alumnos con matrícula activa. */
  enrolledCount: number;
  /** Jornada de la sección (null = la de siempre). */
  shiftId: string | null;
  shiftName: string | null;
  /** Días de clase: 1 = lunes … 7 = domingo (lunes a viernes si no tiene jornada). */
  classDays: number[];
}

export interface SubjectDto {
  id: string;
  name: string;
  language: SubjectLanguage;
}

export interface AssignmentDto {
  id: string;
  schoolYearId: string;
  sectionId: string;
  sectionLabel: string;
  subjectId: string;
  subjectName: string;
  /** Idioma en que se imparte la materia. */
  subjectLanguage: SubjectLanguage;
  teacherUserId: string;
  teacherName: string;
  /** Días de clase de la jornada de la sección (1 = lunes … 7 = domingo). */
  classDays: number[];
}

export interface PlanTemplateDto extends PlanTemplateInput {
  isDefault: boolean;
  updatedAt: string | null;
}

export interface LessonPlanDto {
  id: string;
  assignment: AssignmentDto;
  weekStart: string;
  status: PlanStatus;
  fields: PlanField[];
  content: PlanContent;
  version: number;
  deadline: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewerName: string | null;
  reviewComment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlanHistoryDto {
  id: string;
  action: "creada" | "guardada" | "enviada" | "aprobada" | "devuelta";
  actorName: string;
  comment: string | null;
  version: number;
  createdAt: string;
}

export interface PlanDetailDto {
  plan: LessonPlanDto;
  history: PlanHistoryDto[];
  /** Quien la escribe (titular o sustituto) y solo mientras sea borrador o esté devuelta. */
  canEdit: boolean;
  /** Dirección o coordinación, cuando está en revisión. */
  canReview: boolean;
}

export interface PlanBoardRowDto {
  assignment: AssignmentDto;
  planId: string | null;
  status: PlanStatus | "sin_iniciar";
  submittedAt: string | null;
  /** No se ha enviado y ya pasó la fecha límite. */
  overdue: boolean;
}

export interface PlanBoardDto {
  weekStart: string;
  deadline: string;
  /** Toda la semana sin clases (vacaciones, feriados): no se pide planificación ni hay atrasadas. */
  dayOff: DayOffDto | null;
  rows: PlanBoardRowDto[];
  totals: Record<PlanStatus | "sin_iniciar" | "atrasadas", number>;
}

// ───────────────────────────── Horario de clases ─────────────────────────────

// ───────────────────────────── Jornadas ─────────────────────────────

/**
 * Jornadas del centro (matutina, vespertina, nocturna, fin de semana, dominical…): cada una con sus
 * días de clase y sus horas. Cada sección pertenece a una; un centro sin jornadas trabaja de lunes a
 * viernes como siempre.
 */
export const shiftInputSchema = z.object({
  name: nameSchema(40),
  classDays: z
    .array(z.coerce.number().int().min(1).max(7))
    .min(1, { error: "Marca al menos un día de clase" })
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
});
export type ShiftInput = z.infer<typeof shiftInputSchema>;

export interface ShiftDto {
  id: string;
  name: string;
  classDays: number[];
  /** Secciones del año vigente en esta jornada. */
  sections: number;
  /** Color propio de la jornada (clave de BRAND_COLORS); null = el del colegio. */
  brandColor: string | null;
  /** Versión del logo (ms): null = sin logo propio. Sirve para la caché del navegador. */
  logoVersion: number | null;
}

/** El color de la jornada: una clave de BRAND_COLORS, o null para usar el del colegio. */
export const shiftBrandInputSchema = z.object({
  color: z.union([z.enum(BRAND_COLOR_KEYS), z.literal("").transform(() => null), z.null()], {
    error: "Elige uno de los colores de la lista",
  }),
});
export type ShiftBrandInput = z.infer<typeof shiftBrandInputSchema>;

const timeSchema = z
  .string({ error: "Escribe la hora" })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Hora inválida (usa HH:MM)" });

/** Los bloques (horas de clase) del centro, en orden. */
export const scheduleBlocksInputSchema = z.object({
  /** Las horas de esa jornada (vacío = las de las secciones sin jornada). */
  shiftId: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().optional()),
  blocks: z
    .array(z.object({ startsAt: timeSchema, endsAt: timeSchema }))
    .max(12, { error: "Máximo 12 bloques" })
    .refine((list) => list.every((b) => b.startsAt < b.endsAt), {
      error: "Cada bloque debe terminar después de empezar",
    })
    .refine((list) => list.every((b, i) => i === 0 || (list[i - 1] as typeof b).endsAt <= b.startsAt), {
      error: "Los bloques no pueden encimarse: cada uno empieza cuando termina el anterior o después",
    }),
});
export type ScheduleBlocksInput = z.infer<typeof scheduleBlocksInputSchema>;

/** El horario completo de una sección: qué clase va en cada día y bloque (vacío = libre). */
export const sectionScheduleInputSchema = z.object({
  slots: z
    .array(
      z.object({
        weekday: z.number().int().min(1).max(7),
        block: z.number().int().min(1).max(12),
        assignmentId: z.uuid(),
      }),
    )
    .max(60),
});
export type SectionScheduleInput = z.infer<typeof sectionScheduleInputSchema>;

export interface ScheduleBlockDto {
  number: number;
  startsAt: string;
  endsAt: string;
}

export interface ScheduleSlotDto {
  weekday: number;
  block: number;
  assignmentId: string;
  subjectName: string;
  teacherName: string;
  sectionId: string;
  sectionLabel: string;
}

export interface ScheduleDto {
  blocks: ScheduleBlockDto[];
  slots: ScheduleSlotDto[];
  /** Días que se muestran (los de la jornada; en el horario de un docente, todos los que tiene clase). */
  classDays: number[];
  /** El de un docente con clases en varias jornadas: un horario por jornada (con sus horas). */
  shifts?: Array<{
    shiftName: string | null;
    blocks: ScheduleBlockDto[];
    slots: ScheduleSlotDto[];
    classDays: number[];
  }>;
}
