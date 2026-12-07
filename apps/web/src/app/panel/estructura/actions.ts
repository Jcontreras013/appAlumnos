"use server";

import {
  assignmentInputSchema,
  assignmentTeacherSchema,
  gradeInputSchema,
  periodsInputSchema,
  schoolYearInputSchema,
  sectionInputSchema,
  sectionUpdateSchema,
  shiftBrandInputSchema,
  shiftInputSchema,
  subjectInputSchema,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requestFromDirection } from "@/lib/change-requests";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { fromServiceError, runFormAction } from "@/lib/forms";

const writer = () => requireRole("admin", "coordinador");
/** Grados, secciones y materias: la secretaría también, pero como solicitud que confirma la dirección. */
const creator = () => requireRole("admin", "coordinador", "secretaria");
const done = (message: string) => {
  revalidatePath("/panel/estructura");
  return message;
};
const idOf = (formData: FormData) => z.uuid().parse(formData.get("id"));

/** Eliminar o cambiar algo que el servicio puede rechazar con una explicación (por ejemplo, tiene alumnos). */
async function attempt(run: () => Promise<string>): Promise<FormState> {
  try {
    return { ok: true, message: await run() };
  } catch (err) {
    return fromServiceError(err);
  }
}

export async function createYearAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  return runFormAction(formData, {
    schema: schoolYearInputSchema,
    fields: ["name", "startsOn", "endsOn"],
    submit: async (input) => {
      const year = await academic.createYear(accessToken, input);
      return done(`Año lectivo ${year.name} creado${year.isCurrent ? " y marcado como vigente" : ""}.`);
    },
  });
}

export async function setCurrentYearAction(formData: FormData) {
  const { accessToken } = await writer();
  await academic.setCurrentYear(accessToken, z.uuid().parse(formData.get("id")));
  revalidatePath("/panel/estructura");
}

export async function createGradeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken, user } = await creator();
  return runFormAction(formData, {
    schema: gradeInputSchema,
    fields: ["name", "sortOrder"],
    submit: async (input) =>
      user.role === "secretaria"
        ? done(await requestFromDirection(accessToken, "grado", input))
        : done(`Grado "${(await academic.createGrade(accessToken, input)).name}" creado.`),
  });
}

export async function createSectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken, user } = await creator();
  return runFormAction(formData, {
    schema: sectionInputSchema,
    fields: ["schoolYearId", "gradeId", "name", "capacity", "shiftId"],
    submit: async (input) =>
      user.role === "secretaria"
        ? done(await requestFromDirection(accessToken, "seccion", input))
        : done(`Sección ${(await academic.createSection(accessToken, input)).label} creada.`),
  });
}

export async function createSubjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken, user } = await creator();
  return runFormAction(formData, {
    schema: subjectInputSchema,
    fields: ["name", "language"],
    submit: async (input) =>
      user.role === "secretaria"
        ? done(await requestFromDirection(accessToken, "materia", input))
        : done(`Materia "${(await academic.createSubject(accessToken, input)).name}" creada.`),
  });
}

export async function createAssignmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  return runFormAction(formData, {
    schema: assignmentInputSchema,
    fields: ["sectionId", "subjectId", "teacherUserId"],
    submit: async (input) => {
      const a = await academic.createAssignment(accessToken, input);
      return done(`${a.teacherName} dará ${a.subjectName} en ${a.sectionLabel}.`);
    },
  });
}

export async function deleteAssignmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return attempt(async () => {
    await academic.deleteAssignment(accessToken, id);
    return done("Clase quitada.");
  });
}

export async function changeTeacherAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return runFormAction(formData, {
    schema: assignmentTeacherSchema,
    fields: ["teacherUserId"],
    submit: async ({ teacherUserId }) => {
      const a = await academic.changeAssignmentTeacher(accessToken, id, teacherUserId);
      return done(`${a.subjectName} en ${a.sectionLabel} ahora la da ${a.teacherName}.`);
    },
  });
}

// ── Corregir grados, secciones y materias ──

export async function updateGradeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return runFormAction(formData, {
    schema: gradeInputSchema,
    fields: ["name", "sortOrder"],
    submit: async (input) =>
      done(`Grado "${(await academic.updateGrade(accessToken, id, input)).name}" guardado.`),
  });
}

export async function deleteGradeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return attempt(async () => {
    await academic.deleteGrade(accessToken, id);
    return done("Grado eliminado.");
  });
}

export async function updateSectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return runFormAction(formData, {
    schema: sectionUpdateSchema,
    fields: ["name", "capacity", "shiftId"],
    submit: async (input) =>
      done(`Sección ${(await academic.updateSection(accessToken, id, input)).label} guardada.`),
  });
}

export async function deleteSectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return attempt(async () => {
    await academic.deleteSection(accessToken, id);
    return done("Sección eliminada.");
  });
}

export async function updateSubjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return runFormAction(formData, {
    schema: subjectInputSchema,
    fields: ["name", "language"],
    submit: async (input) =>
      done(`Materia "${(await academic.updateSubject(accessToken, id, input)).name}" guardada.`),
  });
}

export async function deleteSubjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const id = idOf(formData);
  return attempt(async () => {
    await academic.deleteSubject(accessToken, id);
    return done("Materia eliminada.");
  });
}

export async function updatePeriodsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  const column = (key: string) => formData.getAll(key).map(String);
  const names = column("name");
  const input = {
    periods: names.map((name, i) => ({
      name,
      startsOn: column("startsOn")[i] ?? "",
      endsOn: column("endsOn")[i] ?? "",
      closesOn: column("closesOn")[i] ?? "",
    })),
  };
  const parsed = periodsInputSchema.safeParse(input);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Revisa las fechas de los parciales" };
  try {
    const saved = await academic.updatePeriods(accessToken, parsed.data);
    return { ok: true, message: done(`Parciales guardados (${saved.length}).`) };
  } catch (err) {
    return fromServiceError(err);
  }
}

export async function setPassingGradeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await writer();
  return runFormAction(formData, {
    schema: z.object({
      passingGrade: z.coerce
        .number({ error: "Escribe la nota mínima" })
        .int({ error: "Usa un número entero" })
        .min(1, { error: "De 1 a 100" })
        .max(100, { error: "De 1 a 100" }),
    }),
    fields: ["passingGrade"],
    submit: async ({ passingGrade }) => {
      await academic.setPassingGrade(accessToken, passingGrade);
      return done(`Nota mínima de aprobación: ${passingGrade}.`);
    },
  });
}

// ── Jornadas (solo la dirección) ──

/** Nombre y días marcados (casillas «classDays», una por día: 1 = lunes … 7 = domingo). */
function shiftFrom(formData: FormData) {
  const values = { name: String(formData.get("name") ?? "") };
  const parsed = shiftInputSchema.safeParse({
    ...values,
    classDays: formData.getAll("classDays").map(Number),
  });
  return { values, parsed };
}

export async function createShiftAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const { values, parsed } = shiftFrom(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa la jornada", values };
  return attempt(async () =>
    done(`Jornada «${(await academic.createShift(accessToken, parsed.data)).name}» creada.`),
  );
}

export async function updateShiftAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const id = idOf(formData);
  const { values, parsed } = shiftFrom(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa la jornada", values };
  return attempt(async () =>
    done(`Jornada «${(await academic.updateShift(accessToken, id, parsed.data)).name}» guardada.`),
  );
}

/** El color de la jornada («» = el del colegio). Su logo se sube aparte (la dirección, en la misma página). */
export async function setShiftBrandAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const id = idOf(formData);
  const raw = String(formData.get("color") ?? "");
  const parsed = shiftBrandInputSchema.safeParse({ color: raw === "" ? null : raw });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Elige un color de la lista" };
  return attempt(async () => {
    const shift = await academic.setShiftBrand(accessToken, id, parsed.data.color);
    return done(`Color de la jornada «${shift.name}» guardado.`);
  });
}

export async function removeShiftLogoAction(formData: FormData) {
  const { accessToken } = await requireRole("admin");
  await academic.removeShiftLogo(accessToken, idOf(formData));
  revalidatePath("/panel/estructura");
}

export async function deleteShiftAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await requireRole("admin");
  const id = idOf(formData);
  return attempt(async () => {
    await academic.deleteShift(accessToken, id);
    return done("Jornada eliminada.");
  });
}
