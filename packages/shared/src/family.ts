import { z } from "zod";
import { nationalIdSchema } from "./enrollment";
import type { AttendanceStatus, GradingPeriodDto } from "./evaluation";
import { emailSchema } from "./schemas";
import type { FamilyAccountDto } from "./types";

/*
 * Portal de familias: el padre, la madre o el encargado ve las notas, la asistencia y las tareas de
 * sus hijos. La cuenta la crea la secretaría o la dirección desde la ficha del alumno.
 */

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Con qué entrará el encargado: si no se indica, se usa la identidad o el correo de su ficha. */
export const portalAccessInputSchema = z.object({
  nationalId: z.preprocess(blankToUndefined, nationalIdSchema.optional()),
  email: z.preprocess(blankToUndefined, emailSchema.optional()),
});
export type PortalAccessInput = z.infer<typeof portalAccessInputSchema>;

/** Cuenta del alumno en el aula virtual recién creada (o enlazada, o con contraseña nueva). */
export interface StudentAccessDto extends FamilyAccountDto {
  studentId: string;
  studentName: string;
  /** Grado y sección del año vigente, para la carta de acceso. */
  sectionLabel: string | null;
}

/** Cuentas para toda una sección: las nuevas (con su contraseña temporal) y las que no se pudieron. */
export interface SectionStudentAccessDto {
  created: StudentAccessDto[];
  /** Ya tenían cuenta: siguen con su contraseña. */
  alreadyActive: number;
  /** Sin identidad ni correo en su ficha: hay que completarla primero. */
  skipped: Array<{ studentId: string; studentName: string }>;
}

export interface PortalAccessDto extends FamilyAccountDto {
  guardianId: string;
  guardianName: string;
  /** Hijos que verá en el portal (en este centro). */
  children: string[];
}

/** Acceso al portal para las familias de toda una sección. */
export const sectionFamilyAccessInputSchema = z.object({
  /** También a los demás encargados (no solo al responsable principal de cada alumno). */
  allGuardians: z.boolean().default(false),
});
export type SectionFamilyAccessInput = z.infer<typeof sectionFamilyAccessInputSchema>;

export interface SectionFamilyAccessDto {
  /** Las nuevas (con su contraseña temporal) y las que ya tenían cuenta en otro centro (sin ella). */
  created: PortalAccessDto[];
  /** Ya tenían acceso en este centro: siguen con su contraseña. */
  alreadyActive: number;
  /** Alumnos que responden por sí mismos sin responsable registrado: usan su cuenta de alumno. */
  selfResponsible: number;
  /** No se pudo: sin encargado, sin identidad ni correo, o identity no lo aceptó (con el motivo). */
  skipped: Array<{ studentId: string; studentName: string; guardianName: string | null; reason: string }>;
  /** Se cortó a medias (identity no respondió): lo creado hasta ahí sí quedó y se muestra. */
  interrupted: string | null;
}

export interface FamilyGradeDto {
  /** Nota del parcial cuando ya se evaluaron los 100 puntos. */
  grade: number | null;
  /** Proyección en base 100 con lo evaluado hasta ahora. */
  projected: number | null;
  points: number;
  possible: number;
}

export interface FamilySubjectDto {
  assignmentId: string;
  subjectName: string;
  teacherName: string;
  /** Por parcial (clave: id del parcial). */
  grades: Record<string, FamilyGradeDto>;
  /** Actividades del parcial vigente con lo que sacó. */
  activities: Array<{ name: string; date: string; maxPoints: number; points: number | null }>;
  /** Promedio de los parciales ya cerrados con nota. */
  average: number | null;
  atRisk: boolean;
}

export interface FamilyHomeworkDto {
  subjectName: string;
  weekStart: string;
  topic: string | null;
  homework: string | null;
}

export interface FamilyChildDto {
  /** La jornada del alumno (null si su sección no tiene jornada). Da el logo y el color de sus documentos. */
  shift: {
    id: string;
    name: string;
    brandColor: string | null;
    /** Versión del logo de la jornada (ms); null = el del colegio. */
    logoVersion: number | null;
  } | null;
  student: {
    id: string;
    name: string;
    nationalId: string | null;
    /** Versión de la foto (ms); null = sin foto. */
    photoVersion: number | null;
    sectionId: string | null;
    sectionLabel: string | null;
    schoolYearName: string | null;
  };
  passingGrade: number;
  periods: GradingPeriodDto[];
  period: GradingPeriodDto | null;
  subjects: FamilySubjectDto[];
  attendance: {
    rate30d: number | null;
    absences30d: number;
    tardies30d: number;
    justified30d: number;
    recordedDays30d: number;
    /** En lo que va del año lectivo. */
    yearRate: number | null;
    /** Días de los últimos 60 en que no estuvo presente (ausente, tarde o justificada). */
    recent: Array<{ date: string; status: AttendanceStatus }>;
    /** Cada día con lista pasada en las últimas 6 semanas (también los presentes), del más antiguo al más reciente: el calendario de colores. */
    days: Array<{ date: string; status: AttendanceStatus }>;
    /** Días de clase de su sección (1 = lunes … 7 = domingo), para dibujar solo esas columnas. */
    classDays: number[];
  };
  /** Tareas y temas de esta semana y la próxima (de la planificación de cada maestro). */
  homework: FamilyHomeworkDto[];
  generalAverage: number | null;
  atRisk: boolean;
  /** Medidas de conducta del año (sin la descripción del incidente), la más reciente primero. */
  conduct: import("./conduct").ConductRecordDto[];
  /** Feriados y vacaciones de hoy en adelante (próximos 60 días), del calendario escolar del centro. */
  upcomingDaysOff: import("./calendar").DayOffDto[];
  /** Observaciones del maestro en la boleta, por parcial (del primero al último). */
  observations: import("./report-observations").ReportCardObservationDto[];
}

/**
 * El resumen de la semana de un hijo: lo que la familia ve en su inicio (y le avisamos los viernes en la
 * tarde). Asistencia de lunes a hoy, notas de actividades de esta semana, tareas y el próximo pago.
 */
export interface FamilyWeekDto {
  studentId: string;
  name: string;
  /** El lunes de la semana. */
  weekStart: string;
  attendance: { days: number; present: number; absent: number; late: number; justified: number };
  /** Actividades de esta semana que ya tienen nota. */
  newGrades: Array<{ subjectName: string; activity: string; points: number; maxPoints: number }>;
  /** Tareas de la planificación de esta semana. */
  homework: Array<{ subjectName: string; homework: string }>;
  /** El próximo cobro pendiente (el más antiguo); null si no debe nada. */
  nextCharge: { name: string; amountCents: number; dueOn: string; overdue: boolean } | null;
  /** Cuántos cobros tiene vencidos. */
  overdueCharges: number;
}

export interface FamilyChildSummaryDto {
  studentId: string;
  name: string;
  /** Versión de la foto (ms); null = sin foto. */
  photoVersion: number | null;
  sectionLabel: string | null;
  periodName: string | null;
  /** Promedio (proyectado) del parcial vigente. */
  periodAverage: number | null;
  attendanceRate30d: number | null;
  absences30d: number;
  subjectsAtRisk: string[];
  homeworkThisWeek: number;
  /** La nota mínima para pasar (la raya de las barras de notas). */
  passingGrade: number;
  /** Cada materia con su nota del parcial vigente (la proyectada si todavía no se cierra). */
  subjects: Array<{ subjectName: string; grade: number | null }>;
  /** Lo de hoy: cómo quedó en la lista y las notas que le pusieron hoy. */
  today: {
    attendance: AttendanceStatus | null;
    grades: Array<{ subjectName: string; activity: string; points: number; maxPoints: number }>;
  };
}

// ───────────────────────────── Avisos del centro ─────────────────────────────

export const ANNOUNCEMENT_AUDIENCES = ["todos", "personal", "familias"] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];
export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  todos: "Personal y familias",
  personal: "Solo el personal",
  familias: "Solo las familias",
};

/**
 * Qué respuesta pide un aviso a las familias: «Enterado» (lo leyó), una autorización (permiso de una
 * excursión) o si asiste (reunión, cita). Las dos últimas tienen sí y no.
 */
export const ANNOUNCEMENT_RESPONSES = ["enterado", "autorizacion", "asistencia"] as const;
export type AnnouncementResponse = (typeof ANNOUNCEMENT_RESPONSES)[number];
export const ANNOUNCEMENT_RESPONSE_LABELS: Record<
  AnnouncementResponse,
  { option: string; yes: string; no: string | null; yesMany: string; noMany: string }
> = {
  enterado: {
    option: "Que confirmen «Enterado»",
    yes: "Enterado",
    no: null,
    yesMany: "Enterado",
    noMany: "",
  },
  autorizacion: {
    option: "Que autoricen o no (permiso, excursión)",
    yes: "Autorizo",
    no: "No autorizo",
    yesMany: "Autorizan",
    noMany: "No autorizan",
  },
  asistencia: {
    option: "Que digan si asisten (reunión, cita)",
    yes: "Asistiré",
    no: "No podré asistir",
    yesMany: "Asistirán",
    noMany: "No podrán",
  },
};

const blankToUndefinedAnnouncement = (v: unknown) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v;

export const announcementInputSchema = z.object({
  title: z.string({ error: "Escribe el título" }).trim().min(3, { error: "Escribe el título" }).max(120),
  body: z
    .string({ error: "Escribe el aviso" })
    .trim()
    .min(3, { error: "Escribe el aviso" })
    .max(2000, { error: "Máximo 2000 caracteres" }),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES, { error: "Elige para quién es" }),
  /** Solo para una sección (sus familias y su personal). Vacío = todo el centro. */
  sectionId: z.preprocess(blankToUndefinedAnnouncement, z.uuid().optional()),
  /** Hasta cuándo se muestra. Vacío = 30 días. */
  expiresOn: z.preprocess(
    blankToUndefinedAnnouncement,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Fecha inválida" })
      .optional(),
  ),
  /** Las familias responden (ver `responseKind`); quien publica ve quién falta. */
  requiresAck: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
  /** Qué responden: «Enterado», autorizo / no autorizo, o asistiré / no podré. */
  responseKind: z.preprocess(
    blankToUndefinedAnnouncement,
    z.enum(ANNOUNCEMENT_RESPONSES).default("enterado"),
  ),
  /** Solo para la familia de este alumno (un aviso personal o una cita). */
  studentId: z.preprocess(blankToUndefinedAnnouncement, z.uuid().optional()),
});
export type AnnouncementInput = z.infer<typeof announcementInputSchema>;

/** La respuesta de la familia. `answer` va en las autorizaciones y asistencias (sí o no). */
export const announcementAnswerSchema = z.object({
  answer: z.preprocess(
    (v) => (v === "si" || v === "true" ? true : v === "no" || v === "false" ? false : v),
    z.boolean().optional(),
  ),
  note: z.preprocess(blankToUndefinedAnnouncement, z.string().trim().max(300).optional()),
});
export type AnnouncementAnswerInput = z.infer<typeof announcementAnswerSchema>;

export interface AnnouncementFileDto {
  id: string;
  name: string;
  contentType: string;
  size: number;
}

/** Un aviso lleva hasta 5 fotos o archivos. */
export const ANNOUNCEMENT_FILES_MAX = 5;

export interface AnnouncementDto {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  sectionId: string | null;
  sectionLabel: string | null;
  authorName: string;
  createdAt: string;
  expiresOn: string;
  canDelete: boolean;
  requiresAck: boolean;
  responseKind: AnnouncementResponse;
  /** Si es para la familia de un solo alumno. */
  studentName: string | null;
  /** Familia: ya respondió (null si el aviso no lo pide). */
  acked: boolean | null;
  /** Familia: lo que respondió en una autorización o asistencia (null si no ha respondido). */
  answer: boolean | null;
  /** Quien lo publicó (o la dirección): cuántas familias respondieron de cuántas, y cuántas dijeron sí o no. */
  ackStats: { acked: number; expected: number; yes: number; no: number } | null;
  /** Fotos y archivos adjuntos (la circular en PDF, la foto del evento). */
  files: AnnouncementFileDto[];
}
