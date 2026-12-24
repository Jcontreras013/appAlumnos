import { z } from "zod";
import type { AssignmentDto, SectionDto } from "./academic";
import type { DayOffDto } from "./calendar";
import { addDays, isIsoDate } from "./weeks";

/*
 * Evaluación como se trabaja en las escuelas de Honduras: el año se divide en parciales (por defecto
 * cuatro); en cada parcial el maestro reparte 100 puntos entre actividades (tareas, trabajos,
 * pruebas, examen) y la nota del parcial es la suma de lo que el alumno acumuló. La nota mínima de
 * aprobación es configurable por centro (por defecto 70). Las notas oficiales se pasan al SACE.
 */

export const DEFAULT_PASSING_GRADE = 70;
export const DEFAULT_PERIOD_COUNT = 4;
export const PERIOD_NAMES = [
  "I Parcial",
  "II Parcial",
  "III Parcial",
  "IV Parcial",
  "V Parcial",
  "VI Parcial",
];

/** Umbrales de la alerta temprana. */
export const RISK_RULES = {
  /** Ventana para medir asistencia. */
  attendanceWindowDays: 30,
  /** Por debajo de este porcentaje de asistencia el alumno está en riesgo. */
  minAttendanceRate: 0.85,
  /** Mínimo de días registrados para opinar sobre la asistencia. */
  minAttendanceDays: 5,
  /** Ausencias injustificadas que por sí solas ponen al alumno en riesgo. */
  maxAbsences: 5,
  /** Puntos evaluados mínimos en el parcial para proyectar la nota. */
  minPointsToProject: 20,
};

/**
 * Umbrales de asistencia según cuántos días a la semana tiene clases la sección. En una jornada de
 * fin de semana (uno o dos encuentros por semana) faltar un día es perder la semana: la alerta salta
 * desde la primera ausencia sin justificar.
 */
export function attendanceRiskRules(classDays: readonly number[]) {
  const meetings = classDays.length > 0 && classDays.length <= 2;
  return {
    maxAbsences: meetings ? 1 : RISK_RULES.maxAbsences,
    minAttendanceDays: meetings ? 1 : RISK_RULES.minAttendanceDays,
    minAttendanceRate: RISK_RULES.minAttendanceRate,
  };
}

const isoDate = z.string().refine(isIsoDate, { error: "Fecha inválida" });

// ───────────────────────────── Parciales ─────────────────────────────

export const periodsInputSchema = z
  .object({
    periods: z
      .array(
        z
          .object({
            name: z.string().trim().min(2).max(40),
            startsOn: isoDate,
            endsOn: isoDate,
            /** Último día para tener las notas completas (antes de pasarlas al SACE). */
            closesOn: isoDate,
          })
          .refine((p) => p.startsOn <= p.endsOn && p.endsOn <= p.closesOn, {
            error: "Las fechas del parcial no están en orden (inicio ≤ fin ≤ cierre de notas)",
          }),
      )
      .min(1)
      .max(6),
  })
  .refine(({ periods }) => periods.every((p, i) => i === 0 || (periods[i - 1]?.endsOn ?? "") < p.startsOn), {
    error: "Los parciales no pueden cruzarse: cada uno empieza después de que termina el anterior",
  });
export type PeriodsInput = z.infer<typeof periodsInputSchema>;

/** Divide el año lectivo en `count` parciales de igual duración; las notas cierran 7 días después. */
export function defaultPeriods(
  startsOn: string,
  endsOn: string,
  count = DEFAULT_PERIOD_COUNT,
): PeriodsInput["periods"] {
  const totalDays =
    Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86_400_000) + 1;
  const size = Math.floor(totalDays / count);
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(startsOn, i * size);
    const end = i === count - 1 ? endsOn : addDays(startsOn, (i + 1) * size - 1);
    return {
      name: PERIOD_NAMES[i] ?? `Parcial ${i + 1}`,
      startsOn: start,
      endsOn: end,
      closesOn: addDays(end, 7),
    };
  });
}

/** Parcial vigente para una fecha: el que la contiene o, en vacaciones, el último que ya terminó. */
export function currentPeriod<T extends { startsOn: string; endsOn: string }>(
  periods: T[],
  date: string,
): T | null {
  const sorted = [...periods].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return (
    sorted.find((p) => p.startsOn <= date && date <= p.endsOn) ??
    [...sorted].reverse().find((p) => p.endsOn < date) ??
    sorted[0] ??
    null
  );
}

// ───────────────────────────── Notas ─────────────────────────────

export const activityInputSchema = z.object({
  /** El id lo genera el dispositivo: así una actividad creada sin internet se sincroniza sin duplicarse. */
  id: z.uuid(),
  assignmentId: z.uuid(),
  periodId: z.uuid(),
  name: z.string().trim().min(2, { error: "Escribe el nombre de la actividad" }).max(80),
  maxPoints: z.coerce
    .number()
    .min(0.5, { error: "El valor mínimo es 0.5 puntos" })
    .max(100, { error: "Una actividad no puede valer más de 100 puntos" })
    .refine((v) => Number.isInteger(v * 2), { error: "Usa enteros o medios puntos (ej. 7.5)" }),
  date: isoDate,
});
export type ActivityInput = z.infer<typeof activityInputSchema>;

export const scoresInputSchema = z.object({
  activityId: z.uuid(),
  entries: z
    .array(
      z.object({
        studentId: z.uuid(),
        /** null = todavía sin nota (no entregó o no se ha calificado). */
        points: z.number().min(0).nullable(),
      }),
    )
    .min(1)
    .max(200),
});
export type ScoresInput = z.infer<typeof scoresInputSchema>;

/** Redondeo como en las boletas: 69.5 => 70. */
export const roundGrade = (value: number) => Math.floor(value + 0.5);

export interface PeriodGrade {
  /** Puntos que el alumno ha acumulado. */
  points: number;
  /** Puntos que ya se evaluaron en el parcial (lo ideal es que lleguen a 100). */
  possible: number;
  /** Nota del parcial (suma de puntos) cuando ya se evaluaron los 100 puntos; si no, null. */
  grade: number | null;
  /** Proyección en base 100 con lo evaluado hasta ahora (para detectar riesgo antes del cierre). */
  projected: number | null;
  /** Actividades evaluadas que no tienen nota para este alumno. */
  missing: number;
}

export function periodGrade(
  activities: Array<{ id: string; maxPoints: number }>,
  scores: Record<string, number | null | undefined>,
): PeriodGrade {
  let points = 0;
  let possible = 0;
  let missing = 0;
  for (const activity of activities) {
    possible += activity.maxPoints;
    const score = scores[activity.id];
    if (score === null || score === undefined) missing++;
    else points += Math.min(score, activity.maxPoints);
  }
  return {
    points: Math.round(points * 100) / 100,
    possible,
    grade: possible >= 100 ? roundGrade(points) : null,
    projected: possible > 0 ? roundGrade((points / possible) * 100) : null,
    missing,
  };
}

// ───────────────────────────── Asistencia ─────────────────────────────

export const ATTENDANCE_STATUSES = ["presente", "ausente", "tarde", "justificada"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  presente: "Presente",
  ausente: "Ausente",
  tarde: "Tarde",
  justificada: "Ausencia justificada",
};

export const attendanceInputSchema = z.object({
  sectionId: z.uuid(),
  date: isoDate,
  entries: z
    .array(z.object({ studentId: z.uuid(), status: z.enum(ATTENDANCE_STATUSES) }))
    .min(1)
    .max(200),
});
export type AttendanceInput = z.infer<typeof attendanceInputSchema>;

/** Asistencia efectiva: llegar tarde cuenta como asistió; la ausencia justificada no penaliza. */
export function attendanceRate(statuses: AttendanceStatus[]): number | null {
  const counted = statuses.filter((s) => s !== "justificada");
  if (counted.length === 0) return null;
  return counted.filter((s) => s !== "ausente").length / counted.length;
}

// ───────────────────────────── DTOs ─────────────────────────────

export interface GradingPeriodDto {
  id: string;
  number: number;
  name: string;
  startsOn: string;
  endsOn: string;
  closesOn: string;
}

export interface ActivityDto {
  id: string;
  name: string;
  maxPoints: number;
  date: string;
}

export interface GradebookStudentDto extends PeriodGrade {
  studentId: string;
  name: string;
  nationalId: string | null;
  /** Versión de la foto (ms); null = sin foto. */
  photoVersion: number | null;
  scores: Record<string, number | null>;
  atRisk: boolean;
}

export interface GradebookDto {
  assignment: AssignmentDto;
  period: GradingPeriodDto;
  periods: GradingPeriodDto[];
  passingGrade: number;
  activities: ActivityDto[];
  students: GradebookStudentDto[];
  /** Puntos repartidos en el parcial (el maestro debe llegar a 100). */
  possible: number;
  /** Quién da la clase ahora (titular o sustituto). Solo esa persona y la dirección pueden calificar. */
  canEdit: boolean;
}

export interface AttendanceSheetDto {
  section: SectionDto;
  date: string;
  students: Array<{
    studentId: string;
    name: string;
    /** Versión de la foto (ms); null = sin foto. */
    photoVersion: number | null;
    status: AttendanceStatus | null;
    /** Último día de una suspensión vigente en esta fecha, o null. */
    suspendedUntil: string | null;
  }>;
  totals: Record<AttendanceStatus | "sin_registro", number>;
  /** Ese día el centro no tiene clases (feriado, vacaciones): no hace falta pasar asistencia. */
  dayOff: DayOffDto | null;
  canEdit: boolean;
  /**
   * La racha: días de clase seguidos, justo antes de esta fecha, con la asistencia pasada (los fines de
   * semana y los feriados no la cortan). Si hoy también se pasa, suma uno.
   */
  streak: number;
}

export interface TeacherClassDto {
  assignment: AssignmentDto;
  /** La da porque cubre a otro maestro de licencia. */
  substituting: boolean;
  students: number;
}

/** El día del maestro, para su inicio: sus clases de hoy, la asistencia que falta y lo que hay que calificar. */
export interface TeacherTodayDto {
  date: string;
  /** Hoy es feriado o vacaciones: no se espera asistencia. */
  dayOff: import("./calendar").DayOffDto | null;
  /** Clases de hoy en el orden del horario (sin hora si el centro no armó el horario). */
  classes: Array<{
    assignmentId: string;
    subjectName: string;
    sectionId: string;
    sectionLabel: string;
    startsAt: string | null;
    endsAt: string | null;
    substituting: boolean;
    attendanceTaken: boolean;
  }>;
  /**
   * Lo que espera su nota: tareas con nota con entregas sin calificar y exámenes con respuestas
   * abiertas sin revisar (los que tienen más pendientes primero; hasta 8).
   */
  toGrade: Array<{
    kind: "tarea" | "examen";
    id: string;
    assignmentId: string;
    title: string;
    label: string;
    pending: number;
  }>;
  /** Cuántas entregas esperan nota en total (también las que no caben en `toGrade`). */
  toGradeTotal: number;
  /** Cierre de notas del parcial vigente: cuántas de sus clases ya tienen las notas completas. */
  close: { period: GradingPeriodDto; daysToClose: number; complete: number; total: number } | null;
}

export interface StudentRiskDto {
  studentId: string;
  name: string;
  sectionId: string;
  sectionLabel: string;
  attendanceRate: number | null;
  absences: number;
  failing: Array<{ subjectName: string; projected: number }>;
  /** Lo último que se hizo con el alumno (llamada, reunión…) y cuántas acciones lleva. */
  lastFollowUp: { kind: FollowUpKind; date: string } | null;
  followUps: number;
}

// ───────────────────────────── Seguimiento de alumnos en riesgo ─────────────────────────────

export const FOLLOW_UP_KINDS = ["llamada", "reunion", "visita", "orientacion", "compromiso", "otro"] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];
export const FOLLOW_UP_LABELS: Record<FollowUpKind, string> = {
  llamada: "Llamada a la familia",
  reunion: "Reunión con la familia",
  visita: "Visita al hogar",
  orientacion: "Referido a orientación",
  compromiso: "Compromiso del alumno",
  otro: "Otra acción",
};

export const followUpInputSchema = z.object({
  kind: z.enum(FOLLOW_UP_KINDS, { error: "Elige qué se hizo" }),
  date: z.string().refine(isIsoDate, { error: "Fecha inválida" }),
  notes: z
    .string({ error: "Escribe qué se acordó" })
    .trim()
    .min(3, { error: "Escribe qué se acordó" })
    .max(1000, { error: "Máximo 1000 caracteres" }),
});
export type FollowUpInput = z.infer<typeof followUpInputSchema>;

export interface FollowUpDto {
  id: string;
  kind: FollowUpKind;
  date: string;
  notes: string;
  authorName: string;
  createdAt: string;
  /** Quien lo registró (o la dirección) lo puede borrar si se equivocó. */
  canDelete: boolean;
}

export interface GradeProgressDto {
  assignment: AssignmentDto;
  activities: number;
  possible: number;
  studentsComplete: number;
  students: number;
  complete: boolean;
}

export interface SchoolFollowUpDto {
  date: string;
  period: GradingPeriodDto | null;
  passingGrade: number;
  /** Días que faltan para el cierre de notas del parcial (negativo si ya pasó). */
  daysToClose: number | null;
  gradeProgress: { complete: number; total: number; items: GradeProgressDto[] };
  attendance: {
    rate7d: number | null;
    sectionsRecordedToday: number;
    sections: number;
    /** Hoy no hay clases: la asistencia de hoy no se espera. */
    dayOff: DayOffDto | null;
    /** De los alumnos que ya están en la lista de hoy, cuántos vinieron (presentes o tarde). */
    todayRate: number | null;
    /** La semana de `date` por sección (el mapa de calor): la asistencia de cada día de clase. */
    week: AttendanceWeekDto;
  };
  studentsAtRisk: StudentRiskDto[];
  /** Planificación semanal de la semana de `date`: entregadas = enviadas, devueltas o aprobadas. */
  plans: PlansSummaryDto;
}

export interface AttendanceWeekDto {
  /** Los días de clase de la semana (lunes a viernes, y sábado o domingo si alguna jornada los usa). */
  days: string[];
  /** Cada sección con la asistencia de cada día (null: ese día no se pasó lista o no le toca clase). */
  sections: Array<{ sectionId: string; label: string; rates: Array<number | null> }>;
}

export interface PlansSummaryDto {
  weekStart: string;
  deadline: string;
  total: number;
  delivered: number;
  approved: number;
  /** Sin entregar y con la fecha límite vencida. */
  overdue: number;
  /** Toda la semana sin clases: no se pide planificación. */
  dayOff: DayOffDto | null;
}

// ───────────────────────────── Fin de año: nota final, recuperación y promoción ─────────────────────────────

/**
 * Resultado de una materia en el año: el promedio de los parciales. Si no llega a la nota mínima,
 * la recuperación puede aprobarla. Si falta algún parcial, todavía no hay resultado.
 */
export type FinalStatus = "incompleta" | "aprobada" | "aprobada_recuperacion" | "reprobada";
export const FINAL_STATUS_LABELS: Record<FinalStatus, string> = {
  incompleta: "Incompleta",
  aprobada: "Aprobada",
  aprobada_recuperacion: "Aprobada en recuperación",
  reprobada: "Reprobada",
};

export function finalResult(
  periodGrades: Array<number | null>,
  recovery: number | null,
  passingGrade: number,
): { average: number | null; status: FinalStatus } {
  if (periodGrades.length === 0 || periodGrades.some((g) => g === null))
    return { average: null, status: "incompleta" };
  const average = roundGrade((periodGrades as number[]).reduce((a, b) => a + b, 0) / periodGrades.length);
  if (average >= passingGrade) return { average, status: "aprobada" };
  if (recovery !== null && recovery >= passingGrade) return { average, status: "aprobada_recuperacion" };
  return { average, status: "reprobada" };
}

export interface FinalSubjectDto {
  assignmentId: string;
  subjectName: string;
  periods: Array<number | null>;
  average: number | null;
  recovery: number | null;
  status: FinalStatus;
}

/** Lo que propone el sistema para el año siguiente; la dirección puede cambiarlo antes de confirmar. */
export type PromotionDecision = "promovido" | "repite" | "pendiente";
export const PROMOTION_LABELS: Record<PromotionDecision, string> = {
  promovido: "Promovido",
  repite: "Repite el grado",
  pendiente: "Pendiente (faltan notas)",
};

export interface FinalStudentDto {
  studentId: string;
  name: string;
  nationalId: string | null;
  subjects: FinalSubjectDto[];
  proposal: PromotionDecision;
}

export interface SectionFinalsDto {
  sectionId: string;
  sectionLabel: string;
  gradeName: string;
  passingGrade: number;
  periods: string[];
  students: FinalStudentDto[];
}

export const recoveriesInputSchema = z.object({
  entries: z
    .array(
      z.object({
        studentId: z.uuid(),
        score: z.number().min(0, { error: "De 0 a 100" }).max(100, { error: "De 0 a 100" }).nullable(),
      }),
    )
    .min(1)
    .max(200),
});
export type RecoveriesInput = z.infer<typeof recoveriesInputSchema>;

/** Paso al año siguiente: a qué sección del año nuevo va cada sección, y las decisiones finales. */
export const promotionInputSchema = z.object({
  toSchoolYearId: z.uuid({ error: "Elige el año lectivo siguiente" }),
  dryRun: z.boolean().default(true),
  sections: z
    .array(
      z.object({
        fromSectionId: z.uuid(),
        /** Sección del año nuevo para los promovidos (vacío = egresan: último grado). */
        promotedToSectionId: z.uuid().nullable(),
        /** Sección del año nuevo para quienes repiten. */
        repeatToSectionId: z.uuid().nullable(),
      }),
    )
    .min(1),
  /** Cambios de la dirección a lo que propone el sistema. */
  overrides: z
    .array(z.object({ studentId: z.uuid(), decision: z.enum(["promovido", "repite"]) }))
    .default([]),
});
export type PromotionInput = z.infer<typeof promotionInputSchema>;

export interface PromotionRowDto {
  studentId: string;
  name: string;
  fromSectionLabel: string;
  decision: PromotionDecision | "egresa";
  toSectionLabel: string | null;
  /** Ya matriculado en el año nuevo, o sin cupo, o con notas pendientes. */
  problem: string | null;
}

export interface PromotionSummaryDto {
  dryRun: boolean;
  rows: PromotionRowDto[];
  enrolled: number;
}
