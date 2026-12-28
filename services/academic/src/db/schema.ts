import {
  type AdmissionDocKind,
  type AdmissionStatus,
  ANNOUNCEMENT_AUDIENCES,
  type AnnouncementResponse,
  ATTENDANCE_STATUSES,
  type ClassMaterialKind,
  type ClassPostKind,
  CONDUCT_CATEGORIES,
  CONDUCT_MEASURES,
  CONDUCT_SEVERITIES,
  type CounselingKind,
  DAY_OFF_KINDS,
  DEFAULT_PASSING_GRADE,
  type DocContent,
  type DocumentTemplate,
  type DocumentVisibility,
  type ExcuseStatus,
  FOLLOW_UP_KINDS,
  type InquiryKind,
  type InquiryStatus,
  type InquiryTopic,
  LEAVE_TYPES,
  type LibraryAudience,
  type LibraryKind,
  type MeetingPlace,
  type NurseOutcome,
  PLAN_STATUSES,
  type PlanContent,
  type PlanField,
  type QuestionKind,
  type ReferralStatus,
  type SubjectLanguage,
  type TransferSnapshot,
} from "@escolar/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Aislamiento entre colegios a nivel de base de datos: cada tabla tiene school_id y las llaves
 * foráneas son compuestas (school_id, id). Así es imposible, aunque la API tuviera un bug, que una
 * sección cuelgue de un grado de otro colegio o que un alumno quede matriculado en una sección ajena.
 */

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const schoolId = () => uuid("school_id").notNull();

export const sexEnum = pgEnum("sex", ["F", "M"]);
export const relationshipEnum = pgEnum("relationship", ["madre", "padre", "tutor", "abuelo", "otro"]);
export const enrollmentStatusEnum = pgEnum("enrollment_status", ["activa", "retirada"]);
export const withdrawKindEnum = pgEnum("enrollment_withdraw_kind", ["retiro", "desertor"]);
export const leaveTypeEnum = pgEnum("leave_type", LEAVE_TYPES);
export const attendanceStatusEnum = pgEnum("attendance_status", ATTENDANCE_STATUSES);
export const planStatusEnum = pgEnum("plan_status", PLAN_STATUSES);
export const followUpKindEnum = pgEnum("follow_up_kind", FOLLOW_UP_KINDS);
export const conductSeverityEnum = pgEnum("conduct_severity", CONDUCT_SEVERITIES);
export const conductCategoryEnum = pgEnum("conduct_category", CONDUCT_CATEGORIES);
export const conductMeasureEnum = pgEnum("conduct_measure", CONDUCT_MEASURES);
export const announcementAudienceEnum = pgEnum("announcement_audience", ANNOUNCEMENT_AUDIENCES);
export const dayOffKindEnum = pgEnum("day_off_kind", DAY_OFF_KINDS);
export const transferStatusEnum = pgEnum("transfer_status", [
  "pendiente",
  "recibido",
  "cancelado",
  // El centro de destino no lo recibió (con su motivo).
  "rechazado",
  // Se fue a un centro que no usa CONECTA: no hay quién lo reciba, la familia lleva la constancia.
  "externo",
]);
export const planActionEnum = pgEnum("plan_action", [
  "creada",
  "guardada",
  "enviada",
  "aprobada",
  "devuelta",
]);

// ───────────────────────────── Estructura académica ─────────────────────────────

export const schoolYears = pgTable(
  "school_years",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    name: text("name").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique("school_years_tenant_key").on(t.schoolId, t.id),
    unique("school_years_name_unique").on(t.schoolId, t.name),
    // Un solo año lectivo vigente por colegio
    uniqueIndex("school_years_one_current").on(t.schoolId).where(sql`${t.isCurrent}`),
  ],
);

export const grades = pgTable(
  "grades",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    unique("grades_tenant_key").on(t.schoolId, t.id),
    unique("grades_name_unique").on(t.schoolId, t.name),
  ],
);

/**
 * Jornadas del centro (matutina, nocturna, fin de semana…): sus días de clase (1 = lunes … 7 =
 * domingo). Las secciones sin jornada trabajan de lunes a viernes.
 */
export const shifts = pgTable(
  "shifts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    name: text("name").notNull(),
    classDays: integer("class_days").array().notNull(),
    /** Color de la jornada (clave de BRAND_COLORS); null = el del colegio. */
    brandColor: text("brand_color"),
    /** Logo de la jornada (archivo en el almacenamiento); null = el del colegio. */
    logoKey: text("logo_key"),
    logoType: text("logo_type"),
    /** Cuándo cambió el logo (sirve para la caché del navegador). */
    logoUpdatedAt: timestamp("logo_updated_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("shifts_tenant_key").on(t.schoolId, t.id),
    unique("shifts_name_unique").on(t.schoolId, t.name),
  ],
);

export const sections = pgTable(
  "sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    schoolYearId: uuid("school_year_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    name: text("name").notNull(),
    /** Cupo máximo de alumnos. null = sin límite. */
    capacity: integer("capacity"),
    /** Jornada (null = la de siempre, lunes a viernes). */
    shiftId: uuid("shift_id"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("sections_tenant_key").on(t.schoolId, t.id),
    foreignKey({
      name: "sections_shift_fk",
      columns: [t.schoolId, t.shiftId],
      foreignColumns: [shifts.schoolId, shifts.id],
    }),
    unique("sections_year_key").on(t.schoolYearId, t.id),
    unique("sections_name_unique").on(t.schoolYearId, t.gradeId, t.name),
    foreignKey({
      name: "sections_school_year_fk",
      columns: [t.schoolId, t.schoolYearId],
      foreignColumns: [schoolYears.schoolId, schoolYears.id],
    }),
    foreignKey({
      name: "sections_grade_fk",
      columns: [t.schoolId, t.gradeId],
      foreignColumns: [grades.schoolId, grades.id],
    }),
  ],
);

export const subjects = pgTable(
  "subjects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    name: text("name").notNull(),
    /** Idioma en que se imparte (colegios bilingües): el asistente planifica en ese idioma. */
    language: text("language").$type<SubjectLanguage>().notNull().default("es"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("subjects_tenant_key").on(t.schoolId, t.id),
    unique("subjects_name_unique").on(t.schoolId, t.name),
    check("subjects_language", sql`${t.language} in ('es', 'en')`),
  ],
);

/** Qué docente da qué materia en qué sección. El nombre se guarda como copia para mostrarlo sin llamar a identity. */
export const teachingAssignments = pgTable(
  "teaching_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    sectionId: uuid("section_id").notNull(),
    subjectId: uuid("subject_id").notNull(),
    teacherUserId: uuid("teacher_user_id").notNull(),
    teacherName: text("teacher_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("assignments_tenant_key").on(t.schoolId, t.id),
    unique("assignments_section_subject_unique").on(t.sectionId, t.subjectId),
    index("assignments_teacher_idx").on(t.schoolId, t.teacherUserId),
    foreignKey({
      name: "assignments_section_fk",
      columns: [t.schoolId, t.sectionId],
      foreignColumns: [sections.schoolId, sections.id],
    }),
    foreignKey({
      name: "assignments_subject_fk",
      columns: [t.schoolId, t.subjectId],
      foreignColumns: [subjects.schoolId, subjects.id],
    }),
  ],
);

// ───────────────────────────── Alumnos y familias ─────────────────────────────

export const students = pgTable(
  "students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    firstNames: text("first_names").notNull(),
    lastNames: text("last_names").notNull(),
    /** Número de identidad (13 dígitos). Opcional: no todos los alumnos pequeños lo tienen a mano. */
    nationalId: text("national_id"),
    birthDate: date("birth_date", { mode: "string" }),
    sex: sexEnum("sex"),
    /** Alergias o condiciones de salud: se mostrarán también en la cafetería (fase 4). */
    medicalNotes: text("medical_notes"),
    /** Centro de donde viene, si llegó de otro colegio (sobre todo de uno que no usa CONECTA). */
    previousSchool: text("previous_school"),
    notes: text("notes"),
    /** Correo del alumno: con él entra al aula virtual si no tiene identidad a mano. */
    email: text("email"),
    /** Cuenta del alumno en el aula virtual (identity), cuando se le cree una. */
    userId: uuid("user_id"),
    /**
     * Responde por sí mismo (mayor de edad, o paga él su colegiatura): no necesita responsables y desde
     * su cuenta ve sus cobros y paga.
     */
    selfResponsible: boolean("self_responsible").notNull().default(false),
    /** A nombre de quién salen sus facturas (si no hay, «Consumidor final») y su RTN. */
    billingName: text("billing_name"),
    billingRtn: text("billing_rtn"),
    /** Foto del alumno (JPEG cuadrado y chico, en el almacenamiento de archivos). Null = sin foto. */
    photoKey: text("photo_key"),
    /** Cuándo se cambió la foto: va en la dirección de la imagen para que el navegador no muestre la vieja. */
    photoUpdatedAt: timestamp("photo_updated_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("students_tenant_key").on(t.schoolId, t.id),
    uniqueIndex("students_national_id_unique")
      .on(t.schoolId, t.nationalId)
      .where(sql`${t.nationalId} is not null`),
    uniqueIndex("students_user_unique").on(t.schoolId, t.userId).where(sql`${t.userId} is not null`),
    index("students_name_idx").on(t.schoolId, t.lastNames, t.firstNames),
  ],
);

/**
 * Responsables (madre, padre, tutor). Un mismo responsable puede estar ligado a varios hermanos:
 * es la base de la "familia" para estados de cuenta y descuentos por hermanos (fase 3).
 */
export const guardians = pgTable(
  "guardians",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    fullName: text("full_name").notNull(),
    nationalId: text("national_id"),
    phone: text("phone"),
    email: text("email"),
    /** Cuenta del portal de padres (identity), cuando se le cree una. */
    userId: uuid("user_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("guardians_tenant_key").on(t.schoolId, t.id),
    uniqueIndex("guardians_national_id_unique")
      .on(t.schoolId, t.nationalId)
      .where(sql`${t.nationalId} is not null`),
  ],
);

export const studentGuardians = pgTable(
  "student_guardians",
  {
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    guardianId: uuid("guardian_id").notNull(),
    relationship: relationshipEnum("relationship").notNull(),
    /** Responsable principal: contacto para cobros y emergencias. Exactamente uno por alumno. */
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "student_guardians_pk", columns: [t.studentId, t.guardianId] }),
    uniqueIndex("student_guardians_one_primary").on(t.studentId).where(sql`${t.isPrimary}`),
    index("student_guardians_guardian_idx").on(t.guardianId),
    foreignKey({
      name: "student_guardians_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "student_guardians_guardian_fk",
      columns: [t.schoolId, t.guardianId],
      foreignColumns: [guardians.schoolId, guardians.id],
    }),
  ],
);

/** Matrícula de un alumno en una sección para un año lectivo. Una por alumno y año. */
export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    schoolYearId: uuid("school_year_id").notNull(),
    sectionId: uuid("section_id").notNull(),
    status: enrollmentStatusEnum("status").notNull().default("activa"),
    enrolledOn: date("enrolled_on", { mode: "string" }).notNull(),
    withdrawnOn: date("withdrawn_on", { mode: "string" }),
    withdrawReason: text("withdraw_reason"),
    withdrawKind: withdrawKindEnum("withdraw_kind").notNull().default("retiro"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("enrollments_tenant_key").on(t.schoolId, t.id),
    unique("enrollments_student_year_unique").on(t.studentId, t.schoolYearId),
    index("enrollments_section_idx").on(t.sectionId, t.status),
    foreignKey({
      name: "enrollments_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }),
    // La sección debe ser del mismo colegio Y del mismo año lectivo de la matrícula.
    foreignKey({
      name: "enrollments_section_fk",
      columns: [t.schoolId, t.sectionId],
      foreignColumns: [sections.schoolId, sections.id],
    }),
    foreignKey({
      name: "enrollments_section_year_fk",
      columns: [t.schoolYearId, t.sectionId],
      foreignColumns: [sections.schoolYearId, sections.id],
    }),
  ],
);

// ───────────────────────────── Licencias y sustituciones ─────────────────────────────

/**
 * Biblioteca virtual: libros, guías y lecturas (archivo guardado en S3 o la carpeta de la demo) o
 * enlaces, por grado y materia (ambos opcionales: sin grado, es para todo el centro).
 */
export const libraryItems = pgTable(
  "library_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    kind: text("kind").$type<LibraryKind>().notNull(),
    title: text("title").notNull(),
    description: text("description"),
    url: text("url"),
    fileName: text("file_name"),
    contentType: text("content_type"),
    sizeBytes: integer("size_bytes"),
    storageKey: text("storage_key").unique(),
    gradeId: uuid("grade_id"),
    subjectId: uuid("subject_id"),
    audience: text("audience").$type<LibraryAudience>().notNull(),
    uploadedByUserId: uuid("uploaded_by_user_id").notNull(),
    uploadedByName: text("uploaded_by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "library_items_grade_fk",
      columns: [t.schoolId, t.gradeId],
      foreignColumns: [grades.schoolId, grades.id],
    }),
    foreignKey({
      name: "library_items_subject_fk",
      columns: [t.schoolId, t.subjectId],
      foreignColumns: [subjects.schoolId, subjects.id],
    }),
    index("library_items_school_idx").on(t.schoolId, t.createdAt),
    check("library_items_kind", sql`${t.kind} in ('archivo', 'enlace')`),
    check("library_items_audience", sql`${t.audience} in ('personal', 'familias')`),
    check(
      "library_items_content",
      sql`(${t.kind} = 'enlace' and ${t.url} is not null and ${t.storageKey} is null) or (${t.kind} = 'archivo' and ${t.storageKey} is not null and ${t.sizeBytes} > 0)`,
    ),
  ],
);

/**
 * Documentos del centro (circulares, actas, informes…) escritos en CONECTA. El contenido es el JSON
 * del editor, validado al guardar. Solo quien lo escribe lo edita; «personal» lo ve todo el personal.
 */
export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    title: text("title").notNull(),
    template: text("template").$type<DocumentTemplate>().notNull(),
    content: jsonb("content").$type<DocContent>().notNull(),
    visibility: text("visibility").$type<DocumentVisibility>().notNull().default("privado"),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("documents_author_idx").on(t.schoolId, t.authorUserId),
    index("documents_shared_idx").on(t.schoolId, t.visibility),
    check("documents_visibility", sql`${t.visibility} in ('privado', 'personal')`),
  ],
);

/**
 * Calendario escolar: días o períodos sin clases del centro (feriados, vacaciones). Los marca la
 * secretaría o la dirección; en esos días no se espera asistencia ni planificación.
 */
export const schoolDaysOff = pgTable(
  "school_days_off",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    schoolYearId: uuid("school_year_id").notNull(),
    name: text("name").notNull(),
    kind: dayOffKindEnum("kind").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdByName: text("created_by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "school_days_off_year_fk",
      columns: [t.schoolId, t.schoolYearId],
      foreignColumns: [schoolYears.schoolId, schoolYears.id],
    }).onDelete("cascade"),
    index("school_days_off_dates_idx").on(t.schoolId, t.startsOn),
    check("school_days_off_dates", sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);

/** Ausencia de un maestro (vacaciones, enfermedad, etc.). Cancelar no borra: queda el historial. */
export const teacherLeaves = pgTable(
  "teacher_leaves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    teacherUserId: uuid("teacher_user_id").notNull(),
    teacherName: text("teacher_name").notNull(),
    type: leaveTypeEnum("type").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdByName: text("created_by_name").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("teacher_leaves_tenant_key").on(t.schoolId, t.id),
    index("teacher_leaves_teacher_idx").on(t.schoolId, t.teacherUserId),
    check("teacher_leaves_dates", sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);

/** Quién da una clase mientras su maestro titular está de licencia. */
export const substitutions = pgTable(
  "substitutions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    leaveId: uuid("leave_id").notNull(),
    assignmentId: uuid("assignment_id").notNull(),
    substituteUserId: uuid("substitute_user_id").notNull(),
    substituteName: text("substitute_name").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("substitutions_tenant_key").on(t.schoolId, t.id),
    // Una sola sustitución vigente por clase dentro de una licencia
    uniqueIndex("substitutions_active_unique")
      .on(t.leaveId, t.assignmentId)
      .where(sql`${t.cancelledAt} is null`),
    index("substitutions_substitute_idx").on(t.schoolId, t.substituteUserId),
    check("substitutions_dates", sql`${t.endsOn} >= ${t.startsOn}`),
    foreignKey({
      name: "substitutions_leave_fk",
      columns: [t.schoolId, t.leaveId],
      foreignColumns: [teacherLeaves.schoolId, teacherLeaves.id],
    }),
    foreignKey({
      name: "substitutions_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

// ───────────────────────────── Evaluación y asistencia ─────────────────────────────

/** Configuración del centro: la nota mínima de aprobación y si los maestros matriculan. */
export const evaluationSettings = pgTable("evaluation_settings", {
  schoolId: uuid("school_id").primaryKey(),
  passingGrade: integer("passing_grade").notNull().default(DEFAULT_PASSING_GRADE),
  /**
   * La dirección deja que cada maestro matricule a los alumnos de las secciones donde da clase
   * (en Honduras es común en tiempo de matrícula). Retiros y traslados siguen en la secretaría.
   */
  teachersEnroll: boolean("teachers_enroll").notNull().default(false),
  /**
   * La dirección deja que cada maestro entregue las credenciales (cuentas del portal de familias y
   * del aula virtual) a las familias y alumnos de las secciones donde da clase. Solo crea las que
   * faltan con los datos de la ficha: restablecer y quitar accesos sigue en la secretaría.
   */
  teachersGiveAccess: boolean("teachers_give_access").notNull().default(false),
  updatedAt: updatedAt(),
});

/** Parciales del año lectivo, con la fecha en que deben estar completas las notas. */
export const gradingPeriods = pgTable(
  "grading_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    schoolYearId: uuid("school_year_id").notNull(),
    number: integer("number").notNull(),
    name: text("name").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    closesOn: date("closes_on", { mode: "string" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("grading_periods_tenant_key").on(t.schoolId, t.id),
    unique("grading_periods_number_unique").on(t.schoolYearId, t.number),
    check("grading_periods_dates", sql`${t.startsOn} <= ${t.endsOn} and ${t.endsOn} <= ${t.closesOn}`),
    foreignKey({
      name: "grading_periods_school_year_fk",
      columns: [t.schoolId, t.schoolYearId],
      foreignColumns: [schoolYears.schoolId, schoolYears.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Actividad evaluada (tarea, trabajo, prueba, examen) de una clase en un parcial.
 * El id lo genera el dispositivo del maestro: una actividad creada sin internet se sincroniza
 * después sin duplicarse.
 */
export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    periodId: uuid("period_id").notNull(),
    name: text("name").notNull(),
    maxPoints: numeric("max_points", { precision: 5, scale: 2, mode: "number" }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("activities_tenant_key").on(t.schoolId, t.id),
    index("activities_assignment_period_idx").on(t.assignmentId, t.periodId),
    check("activities_points", sql`${t.maxPoints} > 0 and ${t.maxPoints} <= 100`),
    foreignKey({
      name: "activities_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "activities_period_fk",
      columns: [t.schoolId, t.periodId],
      foreignColumns: [gradingPeriods.schoolId, gradingPeriods.id],
    }).onDelete("cascade"),
  ],
);

/** Nota de un alumno en una actividad. null = sin nota todavía. */
export const scores = pgTable(
  "scores",
  {
    schoolId: schoolId(),
    activityId: uuid("activity_id").notNull(),
    studentId: uuid("student_id").notNull(),
    points: numeric("points", { precision: 5, scale: 2, mode: "number" }),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "scores_pk", columns: [t.activityId, t.studentId] }),
    check("scores_points", sql`${t.points} is null or ${t.points} >= 0`),
    foreignKey({
      name: "scores_activity_fk",
      columns: [t.schoolId, t.activityId],
      foreignColumns: [activities.schoolId, activities.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "scores_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }),
  ],
);

/** Asistencia diaria por sección. */
export const attendanceRecords = pgTable(
  "attendance_records",
  {
    schoolId: schoolId(),
    sectionId: uuid("section_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    studentId: uuid("student_id").notNull(),
    status: attendanceStatusEnum("status").notNull(),
    recordedByUserId: uuid("recorded_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "attendance_pk", columns: [t.sectionId, t.date, t.studentId] }),
    index("attendance_school_date_idx").on(t.schoolId, t.date),
    index("attendance_student_idx").on(t.studentId, t.date),
    foreignKey({
      name: "attendance_section_fk",
      columns: [t.schoolId, t.sectionId],
      foreignColumns: [sections.schoolId, sections.id],
    }),
    foreignKey({
      name: "attendance_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }),
  ],
);

/** Un incidente de conducta que reporta el personal (maestro, coordinación o dirección). */
export const conductIncidents = pgTable(
  "conduct_incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    severity: conductSeverityEnum("severity").notNull(),
    category: conductCategoryEnum("category").notNull(),
    description: text("description").notNull(),
    reportedByUserId: uuid("reported_by_user_id").notNull(),
    reportedByName: text("reported_by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("conduct_incidents_tenant_key").on(t.schoolId, t.id),
    index("conduct_incidents_school_date_idx").on(t.schoolId, t.date),
    index("conduct_incidents_student_idx").on(t.schoolId, t.studentId, t.date),
    foreignKey({
      name: "conduct_incidents_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }),
  ],
);

/**
 * Lo que decidió el centro por un incidente: llamado de atención, citación, compromiso, suspensión o
 * expulsión. No se borra: si fue un error se anula y queda en el historial.
 */
export const conductMeasures = pgTable(
  "conduct_measures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    incidentId: uuid("incident_id").notNull(),
    kind: conductMeasureEnum("kind").notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }),
    notes: text("notes").notNull(),
    decidedByUserId: uuid("decided_by_user_id").notNull(),
    decidedByName: text("decided_by_name").notNull(),
    createdAt: createdAt(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id"),
    /** La familia la ve en su portal (en el llamado de atención se elige; lo demás, siempre). */
    notifyFamily: boolean("notify_family").notNull().default(true),
  },
  (t) => [
    index("conduct_measures_incident_idx").on(t.schoolId, t.incidentId),
    foreignKey({
      name: "conduct_measures_incident_fk",
      columns: [t.schoolId, t.incidentId],
      foreignColumns: [conductIncidents.schoolId, conductIncidents.id],
    }),
    // Solo la suspensión tiene último día, y nunca antes del primero.
    check(
      "conduct_measures_dates",
      sql`(${t.kind} = 'suspension' and ${t.endsOn} is not null and ${t.endsOn} >= ${t.startsOn}) or (${t.kind} <> 'suspension' and ${t.endsOn} is null)`,
    ),
  ],
);

/** Lo que se hizo con un alumno en riesgo: llamada a la familia, reunión, referido a orientación… */
export const studentFollowUps = pgTable(
  "student_follow_ups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    kind: followUpKindEnum("kind").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    notes: text("notes").notNull(),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("student_follow_ups_tenant_key").on(t.schoolId, t.id),
    index("student_follow_ups_student_idx").on(t.schoolId, t.studentId, t.date),
    foreignKey({
      name: "student_follow_ups_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Avisos del centro para el personal, las familias o una sección. Vencen solos. */
export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    audience: announcementAudienceEnum("audience").notNull(),
    sectionId: uuid("section_id"),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    expiresOn: date("expires_on", { mode: "string" }).notNull(),
    /** Las familias responden (con «Enterado» o lo que diga `responseKind`). */
    requiresAck: boolean("requires_ack").notNull().default(false),
    /** enterado | autorizacion (autorizo / no autorizo) | asistencia (asistiré / no podré). */
    responseKind: text("response_kind").$type<AnnouncementResponse>().notNull().default("enterado"),
    /** Solo para la familia de este alumno (un aviso personal o una cita). */
    studentId: uuid("student_id"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("announcements_tenant_key").on(t.schoolId, t.id),
    index("announcements_school_idx").on(t.schoolId, t.expiresOn),
    index("announcements_student_idx").on(t.studentId),
    foreignKey({
      name: "announcements_section_fk",
      columns: [t.schoolId, t.sectionId],
      foreignColumns: [sections.schoolId, sections.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "announcements_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
    check(
      "announcements_response_kind_check",
      sql`${t.responseKind} in ('enterado', 'autorizacion', 'asistencia')`,
    ),
  ],
);

/** Quién de las familias tocó «Enterado» en un aviso que lo pide. Una fila por cuenta de familia. */
export const announcementAcks = pgTable(
  "announcement_acks",
  {
    schoolId: schoolId(),
    announcementId: uuid("announcement_id").notNull(),
    userId: uuid("user_id").notNull(),
    ackedAt: timestamp("acked_at", { withTimezone: true }).notNull().defaultNow(),
    /** En una autorización o asistencia: sí (true) o no (false). Vacío en «Enterado». */
    answer: boolean("answer"),
    /** Lo que agregó la familia (por qué no autoriza, otra fecha para la cita). */
    note: text("note"),
  },
  (t) => [
    primaryKey({ name: "announcement_acks_pk", columns: [t.announcementId, t.userId] }),
    foreignKey({
      name: "announcement_acks_announcement_fk",
      columns: [t.schoolId, t.announcementId],
      foreignColumns: [announcements.schoolId, announcements.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Observación del maestro en la boleta de un alumno, por parcial. La ve la familia en la boleta. El
 * asistente con IA solo propone el borrador: aquí llega lo que el maestro revisó y guardó.
 */
export const reportObservations = pgTable(
  "report_observations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    periodId: uuid("period_id").notNull(),
    text: text("text").notNull(),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("report_observations_student_period_key").on(t.studentId, t.periodId),
    check("report_observations_text", sql`length(${t.text}) between 1 and 600`),
    foreignKey({
      name: "report_observations_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "report_observations_period_fk",
      columns: [t.schoolId, t.periodId],
      foreignColumns: [gradingPeriods.schoolId, gradingPeriods.id],
    }).onDelete("cascade"),
  ],
);

/** Fotos y archivos de un aviso (la circular en PDF, la foto del evento). Los ve quien ve el aviso. */
export const announcementFiles = pgTable(
  "announcement_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    announcementId: uuid("announcement_id").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index("announcement_files_announcement_idx").on(t.announcementId),
    foreignKey({
      name: "announcement_files_announcement_fk",
      columns: [t.schoolId, t.announcementId],
      foreignColumns: [announcements.schoolId, announcements.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Consultas de las familias al maestro de una materia o a la dirección: una pregunta que se responde una
 * vez, o el pedido de una cita (la respuesta lleva el día, la hora y dónde). El maestro puede pasarla a
 * la dirección. No se borran: quedan como registro del centro.
 */
export const familyInquiries = pgTable(
  "family_inquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    kind: text("kind").$type<InquiryKind>().notNull(),
    topic: text("topic").$type<InquiryTopic>().notNull(),
    body: text("body").notNull(),
    familyUserId: uuid("family_user_id").notNull(),
    familyName: text("family_name").notNull(),
    /** El maestro al que se le escribió (null si fue directo a la dirección). */
    staffUserId: uuid("staff_user_id"),
    staffName: text("staff_name"),
    /** Clase y materia de esa consulta (copia del nombre: la clase puede cambiar de maestro). */
    assignmentId: uuid("assignment_id"),
    subjectName: text("subject_name"),
    /** La tiene la dirección (y la coordinación): la familia le escribió a ella o el maestro la pasó. */
    withDirection: boolean("with_direction").notNull().default(false),
    forwardedAt: timestamp("forwarded_at", { withTimezone: true }),
    forwardedByName: text("forwarded_by_name"),
    forwardNote: text("forward_note"),
    status: text("status").$type<InquiryStatus>().notNull().default("pendiente"),
    answer: text("answer"),
    answeredByUserId: uuid("answered_by_user_id"),
    answeredByName: text("answered_by_name"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    meetingAt: timestamp("meeting_at", { withTimezone: true }),
    meetingPlace: text("meeting_place").$type<MeetingPlace>(),
    /** Cuándo vio la familia la respuesta (para el número del menú). */
    familySeenAt: timestamp("family_seen_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    cancelledByFamily: boolean("cancelled_by_family").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("family_inquiries_staff_idx").on(t.schoolId, t.staffUserId, t.status),
    index("family_inquiries_family_idx").on(t.schoolId, t.familyUserId, t.createdAt),
    index("family_inquiries_direction_idx").on(t.schoolId, t.withDirection, t.status),
    check("family_inquiries_kind", sql`${t.kind} in ('pregunta', 'cita')`),
    check("family_inquiries_topic", sql`${t.topic} in ('notas', 'tareas', 'asistencia', 'conducta', 'otro')`),
    check("family_inquiries_status", sql`${t.status} in ('pendiente', 'respondida', 'cancelada')`),
    check(
      "family_inquiries_place",
      sql`${t.meetingPlace} is null or ${t.meetingPlace} in ('centro', 'llamada', 'videollamada')`,
    ),
    check("family_inquiries_target", sql`${t.staffUserId} is not null or ${t.withDirection}`),
    foreignKey({
      name: "family_inquiries_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Horas de clase del centro (bloques): 1 = primera hora. */
export const scheduleBlocks = pgTable(
  "schedule_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    /** Las horas de esa jornada (null = las de las secciones sin jornada). */
    shiftId: uuid("shift_id"),
    number: integer("number").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
  },
  (t) => [
    uniqueIndex("schedule_blocks_number_unique").on(
      t.schoolId,
      sql`coalesce(${t.shiftId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      t.number,
    ),
    foreignKey({
      name: "schedule_blocks_shift_fk",
      columns: [t.schoolId, t.shiftId],
      foreignColumns: [shifts.schoolId, shifts.id],
    }).onDelete("cascade"),
  ],
);

/** Qué clase tiene cada sección en cada día (1 = lunes) y bloque. */
export const scheduleSlots = pgTable(
  "schedule_slots",
  {
    schoolId: schoolId(),
    sectionId: uuid("section_id").notNull(),
    weekday: integer("weekday").notNull(),
    block: integer("block").notNull(),
    assignmentId: uuid("assignment_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "schedule_slots_pk", columns: [t.sectionId, t.weekday, t.block] }),
    index("schedule_slots_assignment_idx").on(t.assignmentId),
    check("schedule_slots_weekday", sql`${t.weekday} between 1 and 7`),
    foreignKey({
      name: "schedule_slots_section_fk",
      columns: [t.schoolId, t.sectionId],
      foreignColumns: [sections.schoolId, sections.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "schedule_slots_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Traslado de un alumno a otro centro. Es el único dato que cruza de un centro a otro: el de origen
 * lo envía (con una copia de sus datos, responsables y notas) y el de destino lo recibe.
 */
export const studentTransfers = pgTable(
  "student_transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromSchoolId: uuid("from_school_id").notNull(),
    fromSchoolName: text("from_school_name").notNull(),
    fromStudentId: uuid("from_student_id").notNull(),
    /** null: el centro de destino no usa CONECTA (traslado «externo»). */
    toSchoolId: uuid("to_school_id"),
    toSchoolName: text("to_school_name").notNull(),
    toStudentId: uuid("to_student_id"),
    status: transferStatusEnum("status").notNull().default("pendiente"),
    date: date("date", { mode: "string" }).notNull(),
    notes: text("notes"),
    snapshot: jsonb("snapshot").$type<TransferSnapshot>().notNull(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdByName: text("created_by_name").notNull(),
    createdAt: createdAt(),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    /** Por qué el centro de destino no lo recibió. */
    rejectReason: text("reject_reason"),
  },
  (t) => [
    index("student_transfers_from_idx").on(t.fromSchoolId, t.status),
    index("student_transfers_to_idx").on(t.toSchoolId, t.status),
    // Un solo traslado pendiente por alumno.
    uniqueIndex("student_transfers_one_pending")
      .on(t.fromSchoolId, t.fromStudentId)
      .where(sql`${t.status} = 'pendiente'`),
    foreignKey({
      name: "student_transfers_from_student_fk",
      columns: [t.fromSchoolId, t.fromStudentId],
      foreignColumns: [students.schoolId, students.id],
    }),
  ],
);

/** Nota de recuperación de un alumno en una clase (cuando el promedio del año no alcanza). */
export const recoveryGrades = pgTable(
  "recovery_grades",
  {
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    studentId: uuid("student_id").notNull(),
    score: numeric("score", { precision: 5, scale: 2, mode: "number" }).notNull(),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "recovery_grades_pk", columns: [t.assignmentId, t.studentId] }),
    check("recovery_grades_score", sql`${t.score} >= 0 and ${t.score} <= 100`),
    foreignKey({
      name: "recovery_grades_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "recovery_grades_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }),
  ],
);

/** Bitácora de cambios. Solo inserción. */
// ───────────────────────────── Planificación semanal ─────────────────────────────

/** Plantilla de planificación del centro (si no tiene, se usa la del Currículo Nacional Básico). */
export const planTemplates = pgTable(
  "plan_templates",
  {
    schoolId: uuid("school_id").primaryKey(),
    fields: jsonb("fields").$type<PlanField[]>().notNull(),
    deadlineDaysBefore: integer("deadline_days_before").notNull(),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [check("plan_templates_deadline", sql`${t.deadlineDaysBefore} between 0 and 14`)],
);

/**
 * Planificación de una clase en una semana. Guarda una copia de los campos de la plantilla con la que
 * se creó: si el centro cambia la plantilla, las planificaciones ya hechas no se rompen.
 */
export const lessonPlans = pgTable(
  "lesson_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    status: planStatusEnum("status").notNull().default("borrador"),
    fields: jsonb("fields").$type<PlanField[]>().notNull(),
    content: jsonb("content").$type<PlanContent>().notNull().default({}),
    /** Sube con cada guardado: evita que dos ventanas se pisen sin darse cuenta. */
    version: integer("version").notNull().default(1),
    authorUserId: uuid("author_user_id").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewerUserId: uuid("reviewer_user_id"),
    reviewerName: text("reviewer_name"),
    reviewComment: text("review_comment"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("lesson_plans_tenant_key").on(t.schoolId, t.id),
    uniqueIndex("lesson_plans_assignment_week_key").on(t.assignmentId, t.weekStart),
    index("lesson_plans_school_week_idx").on(t.schoolId, t.weekStart),
    check("lesson_plans_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    foreignKey({
      name: "lesson_plans_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

/** Historial de cada planificación: quién la creó, guardó, envió, aprobó o devolvió. */
export const planEvents = pgTable(
  "plan_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    planId: uuid("plan_id").notNull(),
    action: planActionEnum("action").notNull(),
    actorUserId: uuid("actor_user_id").notNull(),
    actorName: text("actor_name").notNull(),
    comment: text("comment"),
    version: integer("version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("plan_events_plan_idx").on(t.planId, t.createdAt),
    foreignKey({
      name: "plan_events_plan_fk",
      columns: [t.schoolId, t.planId],
      foreignColumns: [lessonPlans.schoolId, lessonPlans.id],
    }).onDelete("cascade"),
  ],
);

// ───────────────────────────── Pagos de las familias ─────────────────────────────

/**
 * Un cobro del centro (matrícula, mensualidad de marzo, uniforme…) para todo el centro, un grado, una
 * sección o un alumno. Al crearlo se genera un cargo por cada alumno matriculado en ese alcance.
 */
export const feeItems = pgTable(
  "fee_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    schoolYearId: uuid("school_year_id").notNull(),
    name: text("name").notNull(),
    amountCents: integer("amount_cents").notNull(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    scope: text("scope").notNull(),
    targetId: uuid("target_id"),
    scopeLabel: text("scope_label").notNull(),
    /** ISV en la factura: «exento» (la enseñanza), «gravado15» o «gravado18» (el monto incluye el ISV). */
    taxKind: text("tax_kind").notNull().default("exento"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdByName: text("created_by_name").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("fee_items_tenant_key").on(t.schoolId, t.id),
    index("fee_items_school_idx").on(t.schoolId, t.createdAt),
    check("fee_items_scope", sql`${t.scope} in ('centro', 'grado', 'seccion', 'alumno')`),
    check("fee_items_tax_kind", sql`${t.taxKind} in ('exento', 'gravado15', 'gravado18')`),
    check("fee_items_amount", sql`${t.amountCents} > 0`),
  ],
);

/** Lo que debe un alumno por un cobro. Se paga completo, de una vez. */
export const studentCharges = pgTable(
  "student_charges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    feeItemId: uuid("fee_item_id").notNull(),
    studentId: uuid("student_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    status: text("status").notNull().default("pendiente"),
    paymentId: uuid("payment_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** Día en que salió el recordatorio automático «por vencer» (una sola vez por cargo). */
    reminderBeforeOn: date("reminder_before_on", { mode: "string" }),
    /** Día del último recordatorio automático «vencido» y cuántos van (máximo OVERDUE_REMINDER_MAX). */
    reminderOverdueOn: date("reminder_overdue_on", { mode: "string" }),
    overdueReminders: integer("overdue_reminders").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    unique("student_charges_unique").on(t.feeItemId, t.studentId),
    // La revisión de cada mañana solo mira los cargos pendientes, por fecha.
    index("student_charges_pending_due_idx").on(t.dueOn).where(sql`${t.status} = 'pendiente'`),
    index("student_charges_student_idx").on(t.studentId, t.status),
    check("student_charges_status", sql`${t.status} in ('pendiente', 'pagado', 'anulado')`),
    foreignKey({
      name: "student_charges_fee_fk",
      columns: [t.schoolId, t.feeItemId],
      foreignColumns: [feeItems.schoolId, feeItems.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Un pago: en la oficina (efectivo, depósito, transferencia) o en línea con tarjeta. El pago en línea
 * empieza «pendiente» y se confirma cuando Tilopay dice que se aprobó. El recibo se numera al confirmarse.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    receiptNumber: integer("receipt_number"),
    amountCents: integer("amount_cents").notNull(),
    method: text("method").notNull(),
    reference: text("reference"),
    status: text("status").notNull(),
    /** Número de orden enviado a la pasarela (único). */
    orderId: text("order_id").unique("payments_order_unique"),
    gatewayUuid: text("gateway_uuid"),
    byUserId: uuid("by_user_id").notNull(),
    byName: text("by_name").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    /** Depósito o transferencia: banco y fecha en que se hizo (la referencia va en `reference`). */
    bank: text("bank"),
    paidOn: date("paid_on", { mode: "string" }),
    /** Foto o PDF del comprobante, en el almacenamiento de archivos. */
    proofKey: text("proof_key"),
    proofName: text("proof_name"),
    proofType: text("proof_type"),
    proofSize: integer("proof_size"),
    /** Aviso de la familia: quién de la oficina lo confirmó o rechazó, y por qué se rechazó. */
    reviewedByUserId: uuid("reviewed_by_user_id"),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectReason: text("reject_reason"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("payments_receipt_unique").on(t.schoolId, t.receiptNumber),
    index("payments_school_idx").on(t.schoolId, t.createdAt),
    index("payments_student_idx").on(t.studentId),
    index("payments_status_idx").on(t.schoolId, t.status),
    check(
      "payments_status",
      sql`${t.status} in ('pendiente', 'reportado', 'confirmado', 'rechazado', 'fallido', 'anulado')`,
    ),
    check("payments_method", sql`${t.method} in ('efectivo', 'deposito', 'transferencia', 'tarjeta')`),
  ],
);

/** Qué cargos cubre cada pago (con el monto de ese momento, para el recibo). */
export const paymentItems = pgTable(
  "payment_items",
  {
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => studentCharges.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    amountCents: integer("amount_cents").notNull(),
  },
  (t) => [primaryKey({ columns: [t.paymentId, t.chargeId] })],
);

/**
 * La cuenta de Tilopay de cada centro (el dinero le llega directo al centro): API Key, API User y
 * API Password. La contraseña se guarda cifrada (AES-256-GCM con la llave de la instalación) y nunca
 * se devuelve. `mode` dice si la cuenta está en modo de prueba.
 */
export const paymentSettings = pgTable("payment_settings", {
  schoolId: uuid("school_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  mode: text("mode").notNull().default("sandbox"),
  /** API Key de Tilopay. */
  apiKey: text("api_key").notNull().default(""),
  /** API User de Tilopay. */
  apiUser: text("api_user").notNull().default(""),
  /** API Password de Tilopay, cifrada. */
  passwordEncrypted: text("password_encrypted"),
  /** Cuentas del centro para depósitos y transferencias, tal como las ven las familias. */
  bankInfo: text("bank_info").notNull().default(""),
  /** Recordatorios automáticos de pago al teléfono de las familias (sin fila: encendidos, 3 días antes). */
  remindersEnabled: boolean("reminders_enabled").notNull().default(true),
  reminderDaysBefore: integer("reminder_days_before").notNull().default(3),
  updatedByUserId: uuid("updated_by_user_id").notNull(),
  updatedAt: updatedAt(),
});

/**
 * Cada recordatorio de pago que salió para la familia de un alumno: los automáticos de cada mañana y
 * los que mandó la oficina con «Recordar». La oficina ve el último en la lista de saldos.
 */
export const paymentReminders = pgTable(
  "payment_reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    kind: text("kind").notNull(),
    /** true = lo mandó CONECTA solo; false = alguien de la oficina con «Recordar». */
    automatic: boolean("automatic").notNull(),
    byName: text("by_name"),
    /** Cuentas de familia a las que se les pidió avisar. */
    accounts: integer("accounts").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("payment_reminders_student_idx").on(t.schoolId, t.studentId, t.createdAt),
    check("payment_reminders_kind", sql`${t.kind} in ('pago_proximo', 'pago_vencido')`),
    foreignKey({
      name: "payment_reminders_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

// ───────────────────────────── Facturación con CAI (SAR) ─────────────────────────────

/** Los datos del centro como emisor de facturas (Régimen de Facturación del SAR). */
export const fiscalSettings = pgTable("fiscal_settings", {
  schoolId: uuid("school_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  /** Emitir la factura sola al confirmar cada pago. */
  autoIssue: boolean("auto_issue").notNull().default(true),
  rtn: text("rtn").notNull(),
  legalName: text("legal_name").notNull(),
  tradeName: text("trade_name"),
  address: text("address").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  updatedByUserId: uuid("updated_by_user_id").notNull(),
  updatedAt: updatedAt(),
});

/**
 * Un rango de numeración autorizado por la SAR (CAI) para el sistema del centro. Las facturas toman
 * `next_number` y lo suben de uno en uno; con varios rangos vigentes se termina primero el más viejo.
 */
export const fiscalRanges = pgTable(
  "fiscal_ranges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    docType: text("doc_type").notNull().default("01"),
    cai: text("cai").notNull(),
    establishment: text("establishment").notNull(),
    emissionPoint: text("emission_point").notNull(),
    rangeFrom: integer("range_from").notNull(),
    rangeTo: integer("range_to").notNull(),
    deadline: date("deadline", { mode: "string" }).notNull(),
    nextNumber: integer("next_number").notNull(),
    /** La dirección lo dio de baja (por ejemplo, se registró mal): ya no se usa. */
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdByName: text("created_by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("fiscal_ranges_tenant_key").on(t.schoolId, t.id),
    unique("fiscal_ranges_cai_unique").on(t.schoolId, t.cai),
    index("fiscal_ranges_school_idx").on(t.schoolId, t.createdAt),
    check("fiscal_ranges_bounds", sql`${t.rangeFrom} >= 1 and ${t.rangeTo} >= ${t.rangeFrom}`),
    check(
      "fiscal_ranges_next",
      sql`${t.nextNumber} >= ${t.rangeFrom} and ${t.nextNumber} <= ${t.rangeTo} + 1`,
    ),
  ],
);

/**
 * Una factura emitida. Guarda una copia de todo lo que se imprimió (emisor, CAI, rango, importes): si
 * después cambian los datos del centro, la factura sigue diciendo lo mismo. Anulada conserva su número.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    rangeId: uuid("range_id").notNull(),
    paymentId: uuid("payment_id"),
    studentId: uuid("student_id").notNull(),
    number: integer("number").notNull(),
    fullNumber: text("full_number").notNull(),
    cai: text("cai").notNull(),
    rangeFrom: text("range_from").notNull(),
    rangeTo: text("range_to").notNull(),
    deadline: date("deadline", { mode: "string" }).notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    issuer: jsonb("issuer")
      .$type<{
        rtn: string;
        legalName: string;
        tradeName: string | null;
        address: string;
        phone: string;
        email: string | null;
      }>()
      .notNull(),
    buyerName: text("buyer_name").notNull(),
    buyerRtn: text("buyer_rtn"),
    studentName: text("student_name").notNull(),
    lines: jsonb("lines")
      .$type<
        Array<{
          description: string;
          quantity: number;
          unitCents: number;
          discountCents: number;
          taxKind: "exento" | "gravado15" | "gravado18";
          totalCents: number;
        }>
      >()
      .notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    exemptCents: integer("exempt_cents").notNull().default(0),
    exoneratedCents: integer("exonerated_cents").notNull().default(0),
    taxed15Cents: integer("taxed15_cents").notNull().default(0),
    taxed18Cents: integer("taxed18_cents").notNull().default(0),
    isv15Cents: integer("isv15_cents").notNull().default(0),
    isv18Cents: integer("isv18_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    exemptOrder: text("exempt_order"),
    exoneratedRecord: text("exonerated_record"),
    sagRecord: text("sag_record"),
    status: text("status").notNull().default("emitida"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    voidedByName: text("voided_by_name"),
    byUserId: uuid("by_user_id"),
    byName: text("by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("invoices_number_unique").on(t.rangeId, t.number),
    index("invoices_school_idx").on(t.schoolId, t.issuedAt),
    index("invoices_payment_idx").on(t.paymentId),
    // Un pago tiene a lo sumo una factura vigente (las anuladas se quedan como historia).
    uniqueIndex("invoices_payment_active")
      .on(t.paymentId)
      .where(sql`${t.status} = 'emitida' and ${t.paymentId} is not null`),
    check("invoices_status", sql`${t.status} in ('emitida', 'anulada')`),
    foreignKey({
      name: "invoices_range_fk",
      columns: [t.schoolId, t.rangeId],
      foreignColumns: [fiscalRanges.schoolId, fiscalRanges.id],
    }),
  ],
);

/**
 * Solicitudes de la secretaría (crear un grado, una sección o una materia, o registrar el permiso de
 * un maestro). Se aplican solo cuando la dirección las confirma: entonces se crea lo pedido como si
 * lo hiciera la dirección, y queda en la bitácora quién lo pidió y quién lo confirmó.
 */
export const changeRequests = pgTable(
  "change_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    kind: text("kind").notNull(),
    /** Los datos del formulario, tal como se validaron al pedirlo. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    summary: text("summary").notNull(),
    status: text("status").notNull().default("pendiente"),
    requestedByUserId: uuid("requested_by_user_id").notNull(),
    requestedByName: text("requested_by_name").notNull(),
    decidedByUserId: uuid("decided_by_user_id"),
    decidedByName: text("decided_by_name"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    /** Lo que se creó al confirmarla (el grado, la licencia…). */
    resultId: uuid("result_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("change_requests_school_status_idx").on(t.schoolId, t.status, t.createdAt),
    check("change_requests_kind", sql`${t.kind} in ('grado', 'seccion', 'materia', 'licencia')`),
    check("change_requests_status", sql`${t.status} in ('pendiente', 'aprobada', 'rechazada')`),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id"),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    data: jsonb("data"),
    requestId: text("request_id"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_events_school_created_idx").on(t.schoolId, t.createdAt)],
);

// ───────────────────────────── Aula virtual ─────────────────────────────

/** Ajustes del aula de una clase (asignación docente): el enlace de la clase en línea. */
export const virtualClasses = pgTable(
  "virtual_classes",
  {
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    meetingUrl: text("meeting_url"),
    /** «Martes y jueves, 3:00 p. m.» */
    meetingNote: text("meeting_note"),
    /** El maestro abrió el chat de la clase (viene cerrado). */
    chatEnabled: boolean("chat_enabled").notNull().default(false),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "virtual_classes_pk", columns: [t.assignmentId] }),
    foreignKey({
      name: "virtual_classes_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Chat de toda la clase: el maestro y los alumnos de la sección. Un mensaje borrado (por su autor o
 * por quien modera) deja la fila sin el texto: «Mensaje borrado».
 */
export const classChatMessages = pgTable(
  "class_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    /** maestro o alumno */
    authorRole: text("author_role").notNull(),
    body: text("body"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedByUserId: uuid("deleted_by_user_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("class_chat_messages_class_idx").on(t.assignmentId, t.createdAt),
    check("class_chat_messages_role", sql`${t.authorRole} in ('maestro', 'alumno')`),
    foreignKey({
      name: "class_chat_messages_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);
export type ClassChatMessage = typeof classChatMessages.$inferSelect;

/** Temas (con su explicación, en el orden del maestro) y avisos de una clase. */
export const classPosts = pgTable(
  "class_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    kind: text("kind").$type<ClassPostKind>().notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    position: integer("position").notNull().default(0),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("class_posts_tenant_key").on(t.schoolId, t.id),
    index("class_posts_assignment_idx").on(t.assignmentId, t.kind, t.position),
    check("class_posts_kind", sql`${t.kind} in ('tema', 'aviso')`),
    foreignKey({
      name: "class_posts_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

/** Materiales de un tema: archivos (en S3 o la carpeta de la demo), enlaces y videos de YouTube. */
export const classMaterials = pgTable(
  "class_materials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    postId: uuid("post_id").notNull(),
    kind: text("kind").$type<ClassMaterialKind>().notNull(),
    title: text("title").notNull(),
    url: text("url"),
    fileName: text("file_name"),
    contentType: text("content_type"),
    sizeBytes: integer("size_bytes"),
    storageKey: text("storage_key").unique(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("class_materials_post_idx").on(t.postId, t.createdAt),
    check("class_materials_kind", sql`${t.kind} in ('archivo', 'enlace', 'video')`),
    check(
      "class_materials_content",
      sql`(${t.kind} in ('enlace', 'video') and ${t.url} is not null and ${t.storageKey} is null) or (${t.kind} = 'archivo' and ${t.storageKey} is not null and ${t.sizeBytes} > 0)`,
    ),
    foreignKey({
      name: "class_materials_post_fk",
      columns: [t.schoolId, t.postId],
      foreignColumns: [classPosts.schoolId, classPosts.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Tareas del aula virtual. Si llevan nota, tienen su actividad en la libreta (si el maestro la borra
 * desde el cuaderno, la tarea queda sin nota).
 */
export const classTasks = pgTable(
  "class_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    activityId: uuid("activity_id").references(() => activities.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    instructions: text("instructions").notNull().default(""),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    allowLate: boolean("allow_late").notNull().default(true),
    /** Desde cuándo la ven los alumnos y las familias. null: borrador (solo el maestro). */
    publishAt: timestamp("publish_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("class_tasks_tenant_key").on(t.schoolId, t.id),
    index("class_tasks_assignment_idx").on(t.assignmentId, t.dueAt),
    foreignKey({
      name: "class_tasks_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

/** La entrega de un alumno (o la nota que le puso el maestro aunque no haya entregado en línea). */
export const taskSubmissions = pgTable(
  "task_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    taskId: uuid("task_id").notNull(),
    studentId: uuid("student_id").notNull(),
    text: text("text").notNull().default(""),
    /** null: todavía no la entrega (puede tener archivos guardados). */
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedByUserId: uuid("submitted_by_user_id"),
    submittedByName: text("submitted_by_name"),
    late: boolean("late").notNull().default(false),
    points: numeric("points", { precision: 5, scale: 2, mode: "number" }),
    feedback: text("feedback"),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
    gradedByUserId: uuid("graded_by_user_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("task_submissions_tenant_key").on(t.schoolId, t.id),
    unique("task_submissions_one_per_student").on(t.taskId, t.studentId),
    foreignKey({
      name: "task_submissions_task_fk",
      columns: [t.schoolId, t.taskId],
      foreignColumns: [classTasks.schoolId, classTasks.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "task_submissions_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Archivos de una tarea: los que adjunta el maestro (sin entrega) y los que entrega cada alumno. */
export const taskFiles = pgTable(
  "task_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    taskId: uuid("task_id").notNull(),
    submissionId: uuid("submission_id"),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    uploadedByUserId: uuid("uploaded_by_user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("task_files_task_idx").on(t.taskId, t.submissionId),
    foreignKey({
      name: "task_files_task_fk",
      columns: [t.schoolId, t.taskId],
      foreignColumns: [classTasks.schoolId, classTasks.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "task_files_submission_fk",
      columns: [t.schoolId, t.submissionId],
      foreignColumns: [taskSubmissions.schoolId, taskSubmissions.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Foro de discusión de una clase: solo el maestro abre una discusión. Si vale puntos, tiene su
 * actividad en la libreta (como las tareas). Sin fecha límite, queda abierta hasta que el maestro la
 * cierre.
 */
export const classDiscussions = pgTable(
  "class_discussions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    activityId: uuid("activity_id").references(() => activities.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    /** Cada alumno ve las respuestas de sus compañeros hasta que publica la suya. */
    replyFirst: boolean("reply_first").notNull().default(false),
    /** Qué debe tener una buena participación (solo lo ve el maestro; la IA lo usa para sugerir notas). */
    gradingGuide: text("grading_guide").notNull().default(""),
    pinned: boolean("pinned").notNull().default(false),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("class_discussions_tenant_key").on(t.schoolId, t.id),
    index("class_discussions_assignment_idx").on(t.assignmentId, t.createdAt),
    foreignKey({
      name: "class_discussions_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);
export type ClassDiscussion = typeof classDiscussions.$inferSelect;

/**
 * Respuestas de una discusión: del maestro o de un alumno (con su ficha, para contar quién
 * participó). Una respuesta a otra lleva `parentId` (un solo nivel). Borrada, queda sin el texto.
 */
export const discussionReplies = pgTable(
  "discussion_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    discussionId: uuid("discussion_id").notNull(),
    parentId: uuid("parent_id"),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    /** maestro o alumno */
    authorRole: text("author_role").notNull(),
    studentId: uuid("student_id"),
    body: text("body"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedByUserId: uuid("deleted_by_user_id"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("discussion_replies_tenant_key").on(t.schoolId, t.id),
    index("discussion_replies_discussion_idx").on(t.discussionId, t.createdAt),
    check("discussion_replies_role", sql`${t.authorRole} in ('maestro', 'alumno')`),
    check("discussion_replies_student", sql`(${t.authorRole} = 'alumno') = (${t.studentId} is not null)`),
    foreignKey({
      name: "discussion_replies_discussion_fk",
      columns: [t.schoolId, t.discussionId],
      foreignColumns: [classDiscussions.schoolId, classDiscussions.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "discussion_replies_parent_fk",
      columns: [t.schoolId, t.parentId],
      foreignColumns: [t.schoolId, t.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "discussion_replies_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);
export type DiscussionReply = typeof discussionReplies.$inferSelect;

/**
 * El comentario del maestro sobre la participación de un alumno. La nota está en la libreta (la
 * actividad de la discusión), como en las tareas.
 */
export const discussionFeedback = pgTable(
  "discussion_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    discussionId: uuid("discussion_id").notNull(),
    studentId: uuid("student_id").notNull(),
    feedback: text("feedback"),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("discussion_feedback_one_per_student").on(t.discussionId, t.studentId),
    foreignKey({
      name: "discussion_feedback_discussion_fk",
      columns: [t.schoolId, t.discussionId],
      foreignColumns: [classDiscussions.schoolId, classDiscussions.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "discussion_feedback_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Exámenes en línea. Como las tareas, si llevan nota tienen su actividad en la libreta. */
export const classQuizzes = pgTable(
  "class_quizzes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    assignmentId: uuid("assignment_id").notNull(),
    activityId: uuid("activity_id").references(() => activities.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    instructions: text("instructions").notNull().default(""),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    timeLimitMinutes: integer("time_limit_minutes"),
    shuffle: boolean("shuffle").notNull().default(false),
    /** Mientras no se publica, el maestro arma las preguntas y los alumnos no lo ven. */
    published: boolean("published").notNull().default(false),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("class_quizzes_tenant_key").on(t.schoolId, t.id),
    index("class_quizzes_assignment_idx").on(t.assignmentId, t.opensAt),
    check("class_quizzes_window", sql`${t.closesAt} > ${t.opensAt}`),
    foreignKey({
      name: "class_quizzes_assignment_fk",
      columns: [t.schoolId, t.assignmentId],
      foreignColumns: [teachingAssignments.schoolId, teachingAssignments.id],
    }).onDelete("cascade"),
  ],
);

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    quizId: uuid("quiz_id").notNull(),
    position: integer("position").notNull(),
    kind: text("kind").$type<QuestionKind>().notNull(),
    prompt: text("prompt").notNull(),
    options: jsonb("options").$type<string[]>().notNull().default([]),
    /** Opción correcta (número), verdadero/falso, o null en las abiertas. */
    correct: jsonb("correct").$type<number | boolean | null>(),
    points: numeric("points", { precision: 5, scale: 2, mode: "number" }).notNull(),
    /** En las abiertas: la respuesta esperada (solo la ve el maestro; ayuda al asistente a calificar). */
    guide: text("guide").notNull().default(""),
  },
  (t) => [
    index("quiz_questions_quiz_idx").on(t.quizId, t.position),
    check("quiz_questions_kind", sql`${t.kind} in ('opcion', 'vf', 'abierta')`),
    foreignKey({
      name: "quiz_questions_quiz_fk",
      columns: [t.schoolId, t.quizId],
      foreignColumns: [classQuizzes.schoolId, classQuizzes.id],
    }).onDelete("cascade"),
  ],
);

/** El intento de un alumno: uno por examen. */
export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    quizId: uuid("quiz_id").notNull(),
    studentId: uuid("student_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    /** Hasta cuándo puede responder: el tiempo límite o el cierre, lo que llegue primero. */
    deadline: timestamp("deadline", { withTimezone: true }).notNull(),
    answers: jsonb("answers").$type<Record<string, number | boolean | string>>().notNull().default({}),
    /** Puntos que el maestro dio a cada respuesta abierta. */
    reviewed: jsonb("reviewed").$type<Record<string, number>>().notNull().default({}),
    /** Comentario del maestro en cada pregunta (en qué falló, qué le faltó). */
    comments: jsonb("comments").$type<Record<string, string>>().notNull().default({}),
    /** Comentario general del maestro sobre el examen. */
    feedback: text("feedback"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedByUserId: uuid("submitted_by_user_id"),
    submittedByName: text("submitted_by_name"),
    rawScore: numeric("raw_score", { precision: 6, scale: 2, mode: "number" }),
    score: numeric("score", { precision: 5, scale: 2, mode: "number" }),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("quiz_attempts_one_per_student").on(t.quizId, t.studentId),
    foreignKey({
      name: "quiz_attempts_quiz_fk",
      columns: [t.schoolId, t.quizId],
      foreignColumns: [classQuizzes.schoolId, classQuizzes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "quiz_attempts_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

export type SchoolYear = typeof schoolYears.$inferSelect;
export type Grade = typeof grades.$inferSelect;
export type Section = typeof sections.$inferSelect;
export type Subject = typeof subjects.$inferSelect;
export type TeachingAssignment = typeof teachingAssignments.$inferSelect;
export type Student = typeof students.$inferSelect;
export type Guardian = typeof guardians.$inferSelect;
export type StudentGuardian = typeof studentGuardians.$inferSelect;
export type Enrollment = typeof enrollments.$inferSelect;
export type TeacherLeave = typeof teacherLeaves.$inferSelect;
export type Substitution = typeof substitutions.$inferSelect;
export type GradingPeriod = typeof gradingPeriods.$inferSelect;
/**
 * Justificación de una ausencia que manda la familia (motivo y, si hay, la foto de la constancia).
 * El maestro de la sección o la oficina la acepta o no; al aceptarla, las faltas de esos días pasan a
 * «justificada». La sección es la de la matrícula al mandarla (para saber a quién le toca revisarla).
 */
export const absenceExcuses = pgTable(
  "absence_excuses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    sectionId: uuid("section_id"),
    fromDate: date("from_date", { mode: "string" }).notNull(),
    toDate: date("to_date", { mode: "string" }).notNull(),
    reason: text("reason").notNull(),
    status: text("status").$type<ExcuseStatus>().notNull().default("pendiente"),
    submittedByUserId: uuid("submitted_by_user_id").notNull(),
    submittedByName: text("submitted_by_name").notNull(),
    reviewedByUserId: uuid("reviewed_by_user_id"),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    /** La constancia (foto o PDF), si la familia la subió. */
    fileName: text("file_name"),
    fileContentType: text("file_content_type"),
    fileSize: integer("file_size"),
    fileKey: text("file_key"),
    createdAt: createdAt(),
  },
  (t) => [
    index("absence_excuses_student_idx").on(t.schoolId, t.studentId, t.fromDate),
    index("absence_excuses_pending_idx").on(t.schoolId, t.status, t.sectionId),
    check("absence_excuses_status", sql`${t.status} in ('pendiente', 'aceptada', 'rechazada')`),
    check("absence_excuses_dates", sql`${t.toDate} >= ${t.fromDate}`),
    foreignKey({
      name: "absence_excuses_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

// ───────────────────────────── Admisiones en línea ─────────────────────────────

/** Si el centro recibe solicitudes de familias nuevas en su página pública, y para qué. */
export const admissionSettings = pgTable("admission_settings", {
  schoolId: uuid("school_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  schoolYearId: uuid("school_year_id"),
  gradeIds: jsonb("grade_ids").$type<string[]>().notNull().default([]),
  intro: text("intro"),
  requirements: text("requirements"),
  updatedByUserId: uuid("updated_by_user_id").notNull(),
  updatedAt: updatedAt(),
});

/**
 * Una solicitud que llenó una familia nueva (sin cuenta). Guarda los datos tal como los escribió:
 * el alumno y su responsable se crean solo al matricular. El código (8 letras y números) es lo que
 * la familia usa, con la fecha de nacimiento, para ver cómo va.
 */
export const admissionApplications = pgTable(
  "admission_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    code: text("code").notNull(),
    schoolYearId: uuid("school_year_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    status: text("status").$type<AdmissionStatus>().notNull().default("recibida"),
    firstNames: text("first_names").notNull(),
    lastNames: text("last_names").notNull(),
    birthDate: date("birth_date", { mode: "string" }).notNull(),
    sex: sexEnum("sex").notNull(),
    nationalId: text("national_id"),
    previousSchool: text("previous_school"),
    medicalNotes: text("medical_notes"),
    notes: text("notes"),
    guardianName: text("guardian_name").notNull(),
    guardianNationalId: text("guardian_national_id"),
    guardianPhone: text("guardian_phone").notNull(),
    guardianEmail: text("guardian_email"),
    guardianRelationship: relationshipEnum("guardian_relationship").notNull(),
    /** Lo que la secretaría le dice a la familia (lo ve al consultar). */
    familyMessage: text("family_message"),
    /** Notas internas: la familia nunca las ve. */
    staffNotes: text("staff_notes"),
    decidedByUserId: uuid("decided_by_user_id"),
    decidedByName: text("decided_by_name"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** El alumno que se creó al matricular. */
    studentId: uuid("student_id"),
    /** Permiso para subir documentos (solo el hash; vence). */
    uploadTokenHash: text("upload_token_hash"),
    uploadTokenExpiresAt: timestamp("upload_token_expires_at", { withTimezone: true }),
    /** Consultas fallidas seguidas con este código (se bloquea un rato para que no adivinen la fecha). */
    failedLookups: integer("failed_lookups").notNull().default(0),
    lookupLockedUntil: timestamp("lookup_locked_until", { withTimezone: true }),
    /** Hash de la IP de quien envió (para frenar envíos en masa); nunca la IP en sí. */
    sourceHash: text("source_hash"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("admission_applications_tenant_key").on(t.schoolId, t.id),
    unique("admission_applications_code_unique").on(t.schoolId, t.code),
    index("admission_applications_status_idx").on(t.schoolId, t.status, t.createdAt),
    index("admission_applications_source_idx").on(t.schoolId, t.sourceHash, t.createdAt),
    check(
      "admission_applications_status",
      sql`${t.status} in ('recibida', 'en_revision', 'aceptada', 'en_espera', 'rechazada', 'matriculada')`,
    ),
    foreignKey({
      name: "admission_applications_grade_fk",
      columns: [t.schoolId, t.gradeId],
      foreignColumns: [grades.schoolId, grades.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "admission_applications_year_fk",
      columns: [t.schoolId, t.schoolYearId],
      foreignColumns: [schoolYears.schoolId, schoolYears.id],
    }).onDelete("restrict"),
  ],
);

export const admissionDocuments = pgTable(
  "admission_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    applicationId: uuid("application_id").notNull(),
    kind: text("kind").$type<AdmissionDocKind>().notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index("admission_documents_application_idx").on(t.applicationId),
    check("admission_documents_kind", sql`${t.kind} in ('partida', 'identidad', 'boleta', 'foto', 'otro')`),
    foreignKey({
      name: "admission_documents_application_fk",
      columns: [t.schoolId, t.applicationId],
      foreignColumns: [admissionApplications.schoolId, admissionApplications.id],
    }).onDelete("cascade"),
  ],
);

// ───────────────────────────── Enfermería y psicología ─────────────────────────────

/** Ficha de salud del alumno: lo que la enfermería necesita a mano (una por alumno). */
export const studentHealth = pgTable(
  "student_health",
  {
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    bloodType: text("blood_type"),
    allergies: text("allergies"),
    conditions: text("conditions"),
    medications: text("medications"),
    emergencyName: text("emergency_name"),
    emergencyPhone: text("emergency_phone"),
    insurance: text("insurance"),
    doctor: text("doctor"),
    notes: text("notes"),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedByName: text("updated_by_name").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "student_health_pk", columns: [t.schoolId, t.studentId] }),
    check(
      "student_health_blood_type",
      sql`${t.bloodType} is null or ${t.bloodType} in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')`,
    ),
    foreignKey({
      name: "student_health_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Cada vez que un alumno pasa por enfermería (o primeros auxilios en la oficina). */
export const nurseVisits = pgTable(
  "nurse_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    reason: text("reason").notNull(),
    care: text("care"),
    medication: text("medication"),
    temperature: numeric("temperature", { precision: 3, scale: 1, mode: "number" }),
    outcome: text("outcome").$type<NurseOutcome>().notNull(),
    familyNotified: boolean("family_notified").notNull().default(false),
    byUserId: uuid("by_user_id").notNull(),
    byName: text("by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("nurse_visits_school_idx").on(t.schoolId, t.occurredAt),
    index("nurse_visits_student_idx").on(t.studentId, t.occurredAt),
    check(
      "nurse_visits_outcome",
      sql`${t.outcome} in ('regreso_a_clase', 'descanso', 'enviado_a_casa', 'referido', 'emergencia')`,
    ),
    foreignKey({
      name: "nurse_visits_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Notas de psicología u orientación: confidenciales, solo las lee el personal de psicología. */
export const counselingNotes = pgTable(
  "counseling_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    sessionDate: date("session_date", { mode: "string" }).notNull(),
    kind: text("kind").$type<CounselingKind>().notNull(),
    summary: text("summary").notNull(),
    agreements: text("agreements"),
    followUpOn: date("follow_up_on", { mode: "string" }),
    byUserId: uuid("by_user_id").notNull(),
    byName: text("by_name").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("counseling_notes_student_idx").on(t.schoolId, t.studentId, t.sessionDate),
    check(
      "counseling_notes_kind",
      sql`${t.kind} in ('entrevista_alumno', 'reunion_familia', 'seguimiento', 'derivacion_externa', 'otro')`,
    ),
    foreignKey({
      name: "counseling_notes_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/** Un maestro (u otro del personal) pide que psicología atienda a un alumno. */
export const counselingReferrals = pgTable(
  "counseling_referrals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    studentId: uuid("student_id").notNull(),
    reason: text("reason").notNull(),
    byUserId: uuid("by_user_id").notNull(),
    byName: text("by_name").notNull(),
    status: text("status").$type<ReferralStatus>().notNull().default("pendiente"),
    /** Lo que ve quien derivó: corto, sin detalles confidenciales. */
    response: text("response"),
    attendedByUserId: uuid("attended_by_user_id"),
    attendedByName: text("attended_by_name"),
    attendedAt: timestamp("attended_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("counseling_referrals_status_idx").on(t.schoolId, t.status, t.createdAt),
    index("counseling_referrals_by_idx").on(t.schoolId, t.byUserId),
    check("counseling_referrals_status", sql`${t.status} in ('pendiente', 'en_atencion', 'cerrada')`),
    foreignKey({
      name: "counseling_referrals_student_fk",
      columns: [t.schoolId, t.studentId],
      foreignColumns: [students.schoolId, students.id],
    }).onDelete("cascade"),
  ],
);

/*
 * Cobro mensual de la plataforma (Jc-System) a cada colegio. Lo lleva solo el superadmin: el colegio
 * no ve su precio ni sus cobros. Sin fila en platform_prices = sin precio (no se le cobra).
 */
export const platformPrices = pgTable(
  "platform_prices",
  {
    schoolId: uuid("school_id").primaryKey(),
    priceCents: integer("price_cents").notNull(),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [check("platform_prices_positive", sql`${t.priceCents} > 0`)],
);

/**
 * El cobro de un mes a un colegio, con la matrícula activa y el precio del día en que se registró:
 * si después cambian, el cobro ya registrado no cambia. Uno por colegio y mes.
 */
export const platformCharges = pgTable(
  "platform_charges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    /** AAAA-MM */
    period: text("period").notNull(),
    students: integer("students").notNull(),
    priceCents: integer("price_cents").notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    status: text("status").$type<"pendiente" | "pagado">().notNull().default("pendiente"),
    paidOn: date("paid_on", { mode: "string" }),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("platform_charges_school_period").on(t.schoolId, t.period),
    index("platform_charges_period_idx").on(t.period),
    check("platform_charges_status", sql`${t.status} in ('pendiente', 'pagado')`),
    check("platform_charges_period_format", sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("platform_charges_paid_on", sql`(${t.status} = 'pagado') = (${t.paidOn} is not null)`),
  ],
);

/** A quién se le cobra en cada colegio (lo llena el equipo de Jc-System; el colegio no lo ve). */
export const platformSchoolContacts = pgTable("platform_school_contacts", {
  schoolId: uuid("school_id").primaryKey(),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  contactEmail: text("contact_email"),
  city: text("city"),
  updatedByUserId: uuid("updated_by_user_id").notNull(),
  updatedAt: updatedAt(),
});

/** Notas internas del equipo de Jc-System sobre un colegio (llamadas, acuerdos, pendientes). */
export const platformSchoolNotes = pgTable(
  "platform_school_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: schoolId(),
    body: text("body").notNull(),
    authorUserId: uuid("author_user_id").notNull(),
    authorName: text("author_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("platform_school_notes_school_idx").on(t.schoolId, t.createdAt)],
);

export type Activity = typeof activities.$inferSelect;
export type StudentFollowUp = typeof studentFollowUps.$inferSelect;
export type Announcement = typeof announcements.$inferSelect;
export type FamilyInquiry = typeof familyInquiries.$inferSelect;
export type AbsenceExcuse = typeof absenceExcuses.$inferSelect;
export type StudentTransfer = typeof studentTransfers.$inferSelect;
export type SchoolDayOff = typeof schoolDaysOff.$inferSelect;
export type SchoolDocument = typeof documents.$inferSelect;
export type LibraryItem = typeof libraryItems.$inferSelect;
export type ClassPost = typeof classPosts.$inferSelect;
export type ClassMaterial = typeof classMaterials.$inferSelect;
export type ClassTask = typeof classTasks.$inferSelect;
export type TaskSubmission = typeof taskSubmissions.$inferSelect;
export type TaskFile = typeof taskFiles.$inferSelect;
export type ClassQuiz = typeof classQuizzes.$inferSelect;
export type QuizQuestion = typeof quizQuestions.$inferSelect;
export type QuizAttempt = typeof quizAttempts.$inferSelect;
export type ChangeRequest = typeof changeRequests.$inferSelect;
export type FeeItem = typeof feeItems.$inferSelect;
export type StudentCharge = typeof studentCharges.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type FiscalRange = typeof fiscalRanges.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type AdmissionApplication = typeof admissionApplications.$inferSelect;
export type AdmissionDocument = typeof admissionDocuments.$inferSelect;
export type StudentHealth = typeof studentHealth.$inferSelect;
export type NurseVisit = typeof nurseVisits.$inferSelect;
export type CounselingNote = typeof counselingNotes.$inferSelect;
export type CounselingReferral = typeof counselingReferrals.$inferSelect;
export type PlatformCharge = typeof platformCharges.$inferSelect;
export type PlatformSchoolNote = typeof platformSchoolNotes.$inferSelect;
