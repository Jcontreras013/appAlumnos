import { type AccessClaims, forbidden } from "@escolar/service-kit";
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { enrollments, evaluationSettings } from "../db/schema";
import { findCurrentYear, listAssignments } from "./queries";

/**
 * Lo que la dirección delega a los maestros, cada uno en las secciones donde da clase (año vigente):
 * - la matrícula: registrar y matricular a los alumnos;
 * - la entrega de credenciales: crear las cuentas que faltan del portal de familias y del aula
 *   virtual, solo con los datos de la ficha.
 * Retiros, traslados, importación, restablecer contraseñas y quitar accesos siguen siendo de la
 * secretaría y la dirección.
 */
export interface TeacherDelegation {
  teachersEnroll: boolean;
  teachersGiveAccess: boolean;
}

export async function delegationOf(db: DbOrTx, schoolId: string): Promise<TeacherDelegation> {
  const [row] = await db
    .select({
      teachersEnroll: evaluationSettings.teachersEnroll,
      teachersGiveAccess: evaluationSettings.teachersGiveAccess,
    })
    .from(evaluationSettings)
    .where(eq(evaluationSettings.schoolId, schoolId));
  return {
    teachersEnroll: row?.teachersEnroll ?? false,
    teachersGiveAccess: row?.teachersGiveAccess ?? false,
  };
}

/** Secciones del año vigente donde la persona da alguna clase. */
export async function teacherSectionIds(db: DbOrTx, schoolId: string, userId: string): Promise<string[]> {
  const year = await findCurrentYear(db, schoolId);
  if (!year) return [];
  const own = await listAssignments(db, schoolId, { schoolYearId: year.id, teacherUserId: userId });
  return [...new Set(own.map((a) => a.sectionId))];
}

export type EnrollScope =
  | { kind: "office" }
  | {
      kind: "teacher";
      sectionIds: string[];
      /** Puede matricular (y ver a los alumnos sin matrícula para volver a matricularlos). */
      enroll: boolean;
      /** Puede entregar credenciales en sus secciones. */
      giveAccess: boolean;
    };

/**
 * Qué alumnos puede tocar quien pide: la secretaría y la dirección, todos; un maestro, solo en sus
 * secciones y según lo que la dirección le delegó. `need`:
 * - "enroll": matricular o cambiar datos (hace falta la matrícula por maestros);
 * - "read": ver la lista y las fichas (basta con cualquiera de los dos permisos);
 * - "access": entregar credenciales (hace falta la entrega por maestros).
 */
export async function enrollScope(
  db: DbOrTx,
  auth: AccessClaims,
  schoolId: string,
  need: "enroll" | "read" | "access" = "enroll",
): Promise<EnrollScope> {
  if (auth.role !== "docente") return { kind: "office" };
  const { teachersEnroll, teachersGiveAccess } = await delegationOf(db, schoolId);
  if (need === "enroll" && !teachersEnroll) {
    throw forbidden("La dirección no ha activado la matrícula por maestros");
  }
  if (need === "access" && !teachersGiveAccess) {
    throw forbidden("La dirección no ha activado la entrega de credenciales por maestros");
  }
  if (need === "read" && !teachersEnroll && !teachersGiveAccess) {
    throw forbidden("La dirección no ha activado la matrícula ni la entrega de credenciales por maestros");
  }
  return {
    kind: "teacher",
    sectionIds: await teacherSectionIds(db, schoolId, auth.userId),
    enroll: teachersEnroll,
    giveAccess: teachersGiveAccess,
  };
}

/** La sección es una de las del maestro (para matricular o registrar ahí). */
export function assertTeacherSection(scope: EnrollScope, sectionId: string | undefined | null) {
  if (scope.kind === "office") return;
  if (!sectionId) throw forbidden("Elige una de tus secciones para matricular al alumno");
  if (!scope.sectionIds.includes(sectionId)) {
    throw forbidden("Solo puedes matricular en las secciones donde das clase");
  }
}

/** Para entregar credenciales de toda una sección: tiene que ser una de las del maestro. */
export function assertAccessSection(scope: EnrollScope, sectionId: string) {
  if (scope.kind === "office") return;
  if (!scope.sectionIds.includes(sectionId)) {
    throw forbidden("Solo puedes entregar credenciales en las secciones donde das clase");
  }
}

/** Secciones del año vigente donde el alumno tiene matrícula activa. */
async function activeSectionOf(db: DbOrTx, schoolId: string, studentId: string) {
  const year = await findCurrentYear(db, schoolId);
  if (!year) return undefined;
  const [current] = await db
    .select({ sectionId: enrollments.sectionId, status: enrollments.status })
    .from(enrollments)
    .where(and(eq(enrollments.studentId, studentId), eq(enrollments.schoolYearId, year.id)));
  return current;
}

/**
 * Un maestro ve la ficha de un alumno de sus secciones, o (si puede matricular) de uno que todavía no
 * tiene matrícula este año, para volver a matricularlo. Con `edit`, solo los de sus secciones.
 */
export async function assertTeacherStudent(
  db: DbOrTx,
  scope: EnrollScope,
  schoolId: string,
  studentId: string,
  { edit = false } = {},
) {
  if (scope.kind === "office") return;
  const current = await activeSectionOf(db, schoolId, studentId);
  const mine = current?.status === "activa" && scope.sectionIds.includes(current.sectionId);
  const unenrolled = current?.status !== "activa";
  if (mine || (!edit && scope.enroll && unenrolled)) return;
  throw forbidden(
    edit ? "Solo puedes cambiar los datos de alumnos de tus secciones" : "Ese alumno no es de tus secciones",
  );
}

/** Para entregar credenciales a un alumno (o a sus encargados): matriculado en una sección del maestro. */
export async function assertAccessStudent(
  db: DbOrTx,
  scope: EnrollScope,
  schoolId: string,
  studentId: string,
) {
  if (scope.kind === "office") return;
  const current = await activeSectionOf(db, schoolId, studentId);
  if (current?.status === "activa" && scope.sectionIds.includes(current.sectionId)) return;
  throw forbidden("Solo puedes entregar credenciales a los alumnos de tus secciones");
}
