import { notFound, parseOrThrow, requireRole } from "@escolar/service-kit";
import {
  addDays,
  monthOf,
  type PlatformSchoolContactDto,
  type PlatformSchoolDetailDto,
  type PlatformSchoolNoteDto,
  type PlatformSchoolSignalsDto,
  platformSchoolContactInputSchema,
  platformSchoolNoteInputSchema,
  type ScopedSchoolDto,
} from "@escolar/shared";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  activities,
  attendanceRecords,
  classTasks,
  enrollments,
  type PlatformSchoolNote,
  platformCharges,
  platformPrices,
  platformSchoolContacts,
  platformSchoolNotes,
  schoolDaysOff,
  schoolYears,
  sections,
  teachingAssignments,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { bearerOf } from "../lib/identity-client";
import { chargeDto } from "./platform-billing";

const idParams = z.object({ id: z.uuid() });
const noteParams = z.object({ id: z.uuid(), noteId: z.uuid() });

function noteDto(n: PlatformSchoolNote): PlatformSchoolNoteDto {
  return { id: n.id, body: n.body, authorName: n.authorName, createdAt: n.createdAt.toISOString() };
}

/** Señales vacías: un colegio sin año lectivo vigente ni datos todavía. */
export function emptySignals(schoolId: string): PlatformSchoolSignalsDto {
  return {
    schoolId,
    schoolYear: null,
    inClassPeriod: false,
    activeStudents: 0,
    sections: 0,
    teachers: 0,
    sectionsWithAttendance7d: 0,
    attendanceDays14d: 0,
    lastAttendanceOn: null,
    activities30d: 0,
    lastActivityOn: null,
    tasks30d: 0,
  };
}

/**
 * La ficha de cada colegio para el equipo de Jc-System: cuánto usa CONECTA (asistencia, notas, aula
 * virtual), a quién se le cobra, sus cobros y las notas internas del equipo. Solo el superadmin.
 */
export async function platformSchoolRoutes(app: FastifyInstance, { db, identity, today }: AcademicDeps) {
  const platform = { preHandler: [app.authenticate, requireRole("superadmin")] };

  async function schoolOf(request: FastifyRequest, id: string): Promise<ScopedSchoolDto> {
    const school = (await identity.getScopeSchools(bearerOf(request))).find((s) => s.id === id);
    if (!school) throw notFound("Colegio no encontrado");
    return school;
  }

  /**
   * Las señales de uso de todos los colegios (o de uno): todo sale de agregados por colegio sobre
   * índices que ya existen (asistencia por colegio y fecha), así que no pesa aunque haya muchos.
   */
  async function signals(schoolId?: string): Promise<Map<string, PlatformSchoolSignalsDto>> {
    const day = today();
    const only = (column: AnyPgColumn) => (schoolId ? eq(column, schoolId) : undefined);

    const years = await db
      .select({
        schoolId: schoolYears.schoolId,
        id: schoolYears.id,
        name: schoolYears.name,
        startsOn: schoolYears.startsOn,
        endsOn: schoolYears.endsOn,
      })
      .from(schoolYears)
      .where(and(eq(schoolYears.isCurrent, true), only(schoolYears.schoolId)));

    const [students, sectionCounts, teacherCounts, daysOff, attendance, grades, tasks] = await Promise.all([
      db
        .select({ schoolId: enrollments.schoolId, n: sql<number>`count(*)`.mapWith(Number) })
        .from(enrollments)
        .innerJoin(schoolYears, eq(schoolYears.id, enrollments.schoolYearId))
        .where(
          and(eq(schoolYears.isCurrent, true), eq(enrollments.status, "activa"), only(enrollments.schoolId)),
        )
        .groupBy(enrollments.schoolId),
      db
        .select({ schoolId: sections.schoolId, n: sql<number>`count(*)`.mapWith(Number) })
        .from(sections)
        .innerJoin(schoolYears, eq(schoolYears.id, sections.schoolYearId))
        .where(and(eq(schoolYears.isCurrent, true), only(sections.schoolId)))
        .groupBy(sections.schoolId),
      db
        .select({
          schoolId: teachingAssignments.schoolId,
          n: sql<number>`count(distinct ${teachingAssignments.teacherUserId})`.mapWith(Number),
        })
        .from(teachingAssignments)
        .innerJoin(sections, eq(sections.id, teachingAssignments.sectionId))
        .innerJoin(schoolYears, eq(schoolYears.id, sections.schoolYearId))
        .where(and(eq(schoolYears.isCurrent, true), only(teachingAssignments.schoolId)))
        .groupBy(teachingAssignments.schoolId),
      db
        .selectDistinct({ schoolId: schoolDaysOff.schoolId })
        .from(schoolDaysOff)
        .where(
          and(lte(schoolDaysOff.startsOn, day), gte(schoolDaysOff.endsOn, day), only(schoolDaysOff.schoolId)),
        ),
      db
        .select({
          schoolId: attendanceRecords.schoolId,
          sections7d:
            sql<number>`count(distinct ${attendanceRecords.sectionId}) filter (where ${attendanceRecords.date} >= ${addDays(day, -6)})`.mapWith(
              Number,
            ),
          days14d: sql<number>`count(distinct ${attendanceRecords.date})`.mapWith(Number),
          last: sql<string | null>`max(${attendanceRecords.date})`,
        })
        .from(attendanceRecords)
        .where(
          and(
            gte(attendanceRecords.date, addDays(day, -13)),
            lte(attendanceRecords.date, day),
            only(attendanceRecords.schoolId),
          ),
        )
        .groupBy(attendanceRecords.schoolId),
      db
        .select({
          schoolId: activities.schoolId,
          n30d: sql<number>`count(*) filter (where ${activities.createdAt} >= now() - interval '30 days')`.mapWith(
            Number,
          ),
          last: sql<string | null>`max(${activities.date}) filter (where ${activities.date} <= ${day})`,
        })
        .from(activities)
        .where(only(activities.schoolId))
        .groupBy(activities.schoolId),
      db
        .select({ schoolId: classTasks.schoolId, n: sql<number>`count(*)`.mapWith(Number) })
        .from(classTasks)
        .where(and(sql`${classTasks.createdAt} >= now() - interval '30 days'`, only(classTasks.schoolId)))
        .groupBy(classTasks.schoolId),
    ]);

    // La última asistencia puede ser de hace más de 14 días: se busca aparte, solo para quien no tiene reciente.
    const missing = years.map((y) => y.schoolId).filter((id) => !attendance.some((a) => a.schoolId === id));
    const older =
      missing.length > 0
        ? await db
            .select({
              schoolId: attendanceRecords.schoolId,
              last: sql<string | null>`max(${attendanceRecords.date})`,
            })
            .from(attendanceRecords)
            .where(and(lte(attendanceRecords.date, day), only(attendanceRecords.schoolId)))
            .groupBy(attendanceRecords.schoolId)
        : [];

    const offToday = new Set(daysOff.map((d) => d.schoolId));
    const count = (rows: Array<{ schoolId: string; n: number }>, id: string) =>
      rows.find((r) => r.schoolId === id)?.n ?? 0;
    const ids = new Set([...years.map((y) => y.schoolId), ...attendance.map((a) => a.schoolId)]);
    const out = new Map<string, PlatformSchoolSignalsDto>();
    for (const id of ids) {
      const year = years.find((y) => y.schoolId === id) ?? null;
      const att = attendance.find((a) => a.schoolId === id);
      const grade = grades.find((g) => g.schoolId === id);
      out.set(id, {
        schoolId: id,
        schoolYear: year && { name: year.name, startsOn: year.startsOn, endsOn: year.endsOn },
        inClassPeriod: !!year && year.startsOn <= day && day <= year.endsOn && !offToday.has(id),
        activeStudents: count(students, id),
        sections: count(sectionCounts, id),
        teachers: count(teacherCounts, id),
        sectionsWithAttendance7d: att?.sections7d ?? 0,
        attendanceDays14d: att?.days14d ?? 0,
        lastAttendanceOn: att?.last ?? older.find((o) => o.schoolId === id)?.last ?? null,
        activities30d: grade?.n30d ?? 0,
        lastActivityOn: grade?.last ?? null,
        tasks30d: count(tasks, id),
      });
    }
    return out;
  }

  async function contactOf(schoolId: string): Promise<PlatformSchoolContactDto | null> {
    const [row] = await db
      .select()
      .from(platformSchoolContacts)
      .where(eq(platformSchoolContacts.schoolId, schoolId));
    if (!row) return null;
    return {
      contactName: row.contactName,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      city: row.city,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  app.get(
    "/platform/schools/signals",
    platform,
    async (): Promise<PlatformSchoolSignalsDto[]> => [...(await signals()).values()],
  );

  app.get("/platform/schools/:id", platform, async (request): Promise<PlatformSchoolDetailDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const school = await schoolOf(request, id);
    const [sig, contact, notes, [price], charges] = await Promise.all([
      signals(id),
      contactOf(id),
      db
        .select()
        .from(platformSchoolNotes)
        .where(eq(platformSchoolNotes.schoolId, id))
        .orderBy(desc(platformSchoolNotes.createdAt))
        .limit(100),
      db.select().from(platformPrices).where(eq(platformPrices.schoolId, id)),
      db
        .select()
        .from(platformCharges)
        .where(eq(platformCharges.schoolId, id))
        .orderBy(desc(platformCharges.period)),
    ]);
    const current = monthOf(today());
    const pending = charges.filter((c) => c.status === "pendiente");
    return {
      school,
      signals: sig.get(id) ?? emptySignals(id),
      contact,
      notes: notes.map(noteDto),
      billing: {
        priceCents: price?.priceCents ?? null,
        charges: charges.map(chargeDto),
        paidCents: charges.filter((c) => c.status === "pagado").reduce((sum, c) => sum + c.totalCents, 0),
        pendingCents: pending.reduce((sum, c) => sum + c.totalCents, 0),
        pendingMonths: pending.length,
        overdueMonths: pending.filter((c) => c.period < current).length,
      },
    };
  });

  app.put("/platform/schools/:id/contact", platform, async (request): Promise<PlatformSchoolContactDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(platformSchoolContactInputSchema, request.body);
    await schoolOf(request, id);
    const values = { ...input, updatedByUserId: request.auth.userId, updatedAt: new Date() };
    await db
      .insert(platformSchoolContacts)
      .values({ schoolId: id, ...values })
      .onConflictDoUpdate({ target: platformSchoolContacts.schoolId, set: values });
    return (await contactOf(id)) as PlatformSchoolContactDto;
  });

  app.post(
    "/platform/schools/:id/notes",
    platform,
    async (request, reply): Promise<PlatformSchoolNoteDto> => {
      const { id } = parseOrThrow(idParams, request.params);
      const input = parseOrThrow(platformSchoolNoteInputSchema, request.body);
      await schoolOf(request, id);
      const [row] = await db
        .insert(platformSchoolNotes)
        .values({
          schoolId: id,
          body: input.body,
          authorUserId: request.auth.userId,
          authorName: request.auth.name,
        })
        .returning();
      reply.code(201);
      return noteDto(row as PlatformSchoolNote);
    },
  );

  app.delete("/platform/schools/:id/notes/:noteId", platform, async (request, reply) => {
    const { id, noteId } = parseOrThrow(noteParams, request.params);
    const deleted = await db
      .delete(platformSchoolNotes)
      .where(and(eq(platformSchoolNotes.schoolId, id), eq(platformSchoolNotes.id, noteId)))
      .returning({ id: platformSchoolNotes.id });
    if (deleted.length === 0) throw notFound("Nota no encontrada");
    reply.code(204);
  });
}
