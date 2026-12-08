import { parseOrThrow, requireRole, tenantOf } from "@escolar/service-kit";
import { type GlobalSearchDto, searchWords } from "@escolar/shared";
import { and, asc, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  documents,
  enrollments,
  grades,
  guardians,
  sections,
  studentGuardians,
  students,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { findCurrentYear, sectionLabel } from "../lib/queries";
import { teacherSectionIds } from "../lib/teacher-enrollment";

const query = z.object({ q: z.string().trim().max(80).default("") });

/** Sin tildes y en minúsculas, igual que `searchText` de shared (sin pedir la extensión unaccent). */
const fold = (value: SQL) =>
  sql`translate(lower(${value}), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc')`;

/** Todas las palabras aparecen en el texto (en cualquier orden). */
const allWords = (value: SQL, words: string[]) =>
  and(...words.map((w) => sql`${fold(value)} like ${`%${w}%`}`));

const LIMIT = 8;

/**
 * Búsqueda global del panel (lupa o Ctrl+K): alumnos por nombre o identidad, familias por nombre o
 * teléfono, y documentos por título. El maestro solo encuentra a los alumnos de sus secciones y no ve
 * los datos de las familias.
 */
export async function searchRoutes(app: FastifyInstance, { db }: AcademicDeps) {
  const staff = {
    preHandler: [app.authenticate, requireRole("admin", "secretaria", "coordinador", "docente")],
  };

  app.get("/search", staff, async (request): Promise<GlobalSearchDto> => {
    const schoolId = tenantOf(request);
    const { q } = parseOrThrow(query, request.query);
    const words = searchWords(q);
    const empty: GlobalSearchDto = { students: [], guardians: [], documents: [] };
    if (words.length === 0) return empty;
    const teacher = request.auth.role === "docente";
    const digits = q.replace(/\D/g, "");
    const year = await findCurrentYear(db, schoolId);
    const mySections = teacher ? await teacherSectionIds(db, schoolId, request.auth.userId) : [];

    const studentName = sql`${students.firstNames} || ' ' || ${students.lastNames}`;
    const guardianMatch = or(
      allWords(sql`${guardians.fullName}`, words),
      digits.length >= 4
        ? sql`regexp_replace(coalesce(${guardians.phone}, ''), '\\D', '', 'g') like ${`%${digits}%`}`
        : undefined,
    );

    const studentRows = await db
      .select({
        id: students.id,
        firstNames: students.firstNames,
        lastNames: students.lastNames,
        nationalId: students.nationalId,
        sectionId: enrollments.sectionId,
        status: enrollments.status,
        gradeName: grades.name,
        sectionName: sections.name,
      })
      .from(students)
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.studentId, students.id),
          year ? eq(enrollments.schoolYearId, year.id) : sql`false`,
        ),
      )
      .leftJoin(sections, eq(sections.id, enrollments.sectionId))
      .leftJoin(grades, eq(grades.id, sections.gradeId))
      .where(
        and(
          eq(students.schoolId, schoolId),
          or(
            allWords(studentName, words),
            digits.length >= 4
              ? sql`replace(coalesce(${students.nationalId}, ''), '-', '') like ${`${digits}%`}`
              : undefined,
          ),
          teacher
            ? mySections.length
              ? and(eq(enrollments.status, "activa"), inArray(enrollments.sectionId, mySections))
              : sql`false`
            : undefined,
        ),
      )
      .orderBy(desc(sql`${enrollments.status} = 'activa'`), asc(students.lastNames), asc(students.firstNames))
      .limit(LIMIT);

    const result: GlobalSearchDto = {
      students: studentRows.map((r) => ({
        id: r.id,
        name: `${r.firstNames} ${r.lastNames}`,
        nationalId: r.nationalId,
        sectionId: r.status === "activa" ? r.sectionId : null,
        sectionLabel:
          r.gradeName && r.sectionName && r.status === "activa"
            ? sectionLabel(r.gradeName, r.sectionName)
            : null,
      })),
      guardians: [],
      documents: [],
    };

    if (!teacher) {
      const guardianRows = await db
        .select({ id: guardians.id, fullName: guardians.fullName, phone: guardians.phone })
        .from(guardians)
        .where(and(eq(guardians.schoolId, schoolId), guardianMatch))
        .orderBy(asc(guardians.fullName))
        .limit(LIMIT);
      if (guardianRows.length) {
        const links = await db
          .select({
            guardianId: studentGuardians.guardianId,
            id: students.id,
            firstNames: students.firstNames,
            lastNames: students.lastNames,
          })
          .from(studentGuardians)
          .innerJoin(students, eq(students.id, studentGuardians.studentId))
          .where(
            and(
              eq(studentGuardians.schoolId, schoolId),
              inArray(
                studentGuardians.guardianId,
                guardianRows.map((g) => g.id),
              ),
            ),
          )
          .orderBy(asc(students.lastNames));
        result.guardians = guardianRows.map((g) => ({
          ...g,
          students: links
            .filter((l) => l.guardianId === g.id)
            .slice(0, 4)
            .map((l) => ({ id: l.id, name: `${l.firstNames} ${l.lastNames}` })),
        }));
      }
    }

    // Los documentos que la persona puede abrir: los suyos y los compartidos con el personal.
    const docRows = await db
      .select({ id: documents.id, title: documents.title })
      .from(documents)
      .where(
        and(
          eq(documents.schoolId, schoolId),
          or(eq(documents.authorUserId, request.auth.userId), eq(documents.visibility, "personal")),
          allWords(sql`${documents.title}`, words),
        ),
      )
      .orderBy(desc(documents.updatedAt))
      .limit(5);
    result.documents = docRows;
    return result;
  });
}
