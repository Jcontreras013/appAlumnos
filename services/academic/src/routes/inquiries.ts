import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  parseOrThrow,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  addDays,
  hondurasInstant,
  INQUIRY_TO_DIRECTION,
  type InquiryCountDto,
  type InquiryDto,
  type InquiryTargetsDto,
  inquiryAnswerSchema,
  inquiryCancelSchema,
  inquiryForwardSchema,
  inquiryInputSchema,
  MAX_MEETING_DAYS_AHEAD,
  MAX_OPEN_INQUIRIES,
  type NoticeRequest,
} from "@escolar/shared";
import { and, asc, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  enrollments,
  type FamilyInquiry,
  familyInquiries,
  grades,
  sections,
  students,
  subjects,
  teachingAssignments,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { childrenOf } from "../lib/family";
import { bearerOf } from "../lib/identity-client";
import { findCurrentYear, sectionLabel } from "../lib/queries";
import { hondurasParts } from "../lib/tasks";

const idParams = z.object({ id: z.uuid() });
const listQuery = z.object({ estado: z.enum(["pendientes", "todas"]).default("todas") });
const DIRECTION = "Dirección del centro";

/**
 * Consultas de las familias: preguntas que se responden una vez y pedidos de cita. La familia escribe al
 * maestro de una materia de su hijo o a la dirección; el maestro responde o la pasa a la dirección; la
 * dirección y la coordinación ven todas (son el registro del centro) y responden las que tienen.
 */
export async function inquiryRoutes(app: FastifyInstance, { db, today, identity }: AcademicDeps) {
  /** Aviso al teléfono (identity respeta el horario de atención). Nunca detiene la respuesta. */
  const notify = (request: FastifyRequest, notice: NoticeRequest) =>
    void identity.notify(bearerOf(request), notice).catch(() => undefined);
  const family = { preHandler: [app.authenticate, requireRole("padre")] };
  const staff = { preHandler: [app.authenticate, requireRole("admin", "coordinador", "docente")] };
  const isDirection = (request: FastifyRequest) => ["admin", "coordinador"].includes(request.auth.role);

  /** Hijo de la familia con su sección de este año (404 si no es suyo). */
  async function childOf(request: FastifyRequest, studentId: string) {
    const schoolId = tenantOf(request);
    const kids = await childrenOf(db, schoolId, request.auth.userId);
    if (!kids.includes(studentId)) throw notFound("Alumno no encontrado");
    const year = await findCurrentYear(db, schoolId);
    const [enrollment] = year
      ? await db
          .select({ sectionId: enrollments.sectionId })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.schoolId, schoolId),
              eq(enrollments.schoolYearId, year.id),
              eq(enrollments.studentId, studentId),
              eq(enrollments.status, "activa"),
            ),
          )
      : [];
    return { schoolId, sectionId: enrollment?.sectionId ?? null };
  }

  /** Las clases de una sección: id, materia y maestro. */
  async function classesOf(schoolId: string, sectionId: string) {
    return db
      .select({
        id: teachingAssignments.id,
        teacherUserId: teachingAssignments.teacherUserId,
        teacherName: teachingAssignments.teacherName,
        subjectName: subjects.name,
      })
      .from(teachingAssignments)
      .innerJoin(subjects, eq(subjects.id, teachingAssignments.subjectId))
      .where(and(eq(teachingAssignments.schoolId, schoolId), eq(teachingAssignments.sectionId, sectionId)))
      .orderBy(asc(subjects.name));
  }

  /** Si la cita todavía no pasa (el día se compara con «hoy» inyectado; la hora, con el reloj). */
  function isUpcoming(at: Date | null): boolean {
    if (at === null) return false;
    const day = hondurasParts(at).date;
    return day > today() || (day === today() && at.getTime() > Date.now());
  }

  function permissions(request: FastifyRequest, q: FamilyInquiry) {
    const pending = q.status === "pendiente";
    if (request.auth.role === "padre") {
      const upcoming = isUpcoming(q.meetingAt);
      return {
        canAnswer: false,
        canForward: false,
        canCancel:
          q.familyUserId === request.auth.userId && (pending || (q.status === "respondida" && upcoming)),
      };
    }
    const mineAsTeacher = q.staffUserId === request.auth.userId && !q.withDirection;
    return {
      // La dirección y la coordinación pueden responder cualquiera (por ejemplo, si el maestro está de licencia).
      canAnswer: pending && (mineAsTeacher || isDirection(request)),
      canForward: pending && mineAsTeacher,
      canCancel: false,
    };
  }

  async function toDtos(request: FastifyRequest, rows: FamilyInquiry[]): Promise<InquiryDto[]> {
    if (rows.length === 0) return [];
    const schoolId = tenantOf(request);
    const studentIds = [...new Set(rows.map((r) => r.studentId))];
    const year = await findCurrentYear(db, schoolId);
    const people = await db
      .select({ id: students.id, first: students.firstNames, last: students.lastNames })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), inArray(students.id, studentIds)));
    const names = new Map(people.map((p) => [p.id, `${p.first} ${p.last}`]));
    const labels = new Map<string, string>();
    if (year) {
      const rowsSections = await db
        .select({ studentId: enrollments.studentId, section: sections.name, grade: grades.name })
        .from(enrollments)
        .innerJoin(sections, eq(sections.id, enrollments.sectionId))
        .innerJoin(grades, eq(grades.id, sections.gradeId))
        .where(
          and(
            eq(enrollments.schoolId, schoolId),
            eq(enrollments.schoolYearId, year.id),
            inArray(enrollments.studentId, studentIds),
          ),
        );
      for (const r of rowsSections) labels.set(r.studentId, sectionLabel(r.grade, r.section));
    }
    return rows.map((q) => ({
      id: q.id,
      kind: q.kind,
      topic: q.topic,
      body: q.body,
      status: q.status,
      createdAt: q.createdAt.toISOString(),
      studentId: q.studentId,
      studentName: names.get(q.studentId) ?? "Alumno",
      sectionLabel: labels.get(q.studentId) ?? null,
      familyName: q.familyName,
      toName: q.staffName ?? DIRECTION,
      subjectName: q.subjectName,
      withDirection: q.withDirection,
      forwardedByName: q.forwardedByName,
      forwardNote: request.auth.role === "padre" ? null : q.forwardNote,
      answer: q.answer,
      answeredByName: q.answeredByName,
      answeredAt: q.answeredAt?.toISOString() ?? null,
      meetingAt: q.meetingAt?.toISOString() ?? null,
      meetingPlace: q.meetingPlace,
      cancelReason: q.cancelReason,
      cancelledByFamily: q.cancelledByFamily,
      isNew: request.auth.role === "padre" && q.status === "respondida" && q.familySeenAt === null,
      ...permissions(request, q),
    }));
  }

  async function load(request: FastifyRequest, id: string) {
    const schoolId = tenantOf(request);
    const [row] = await db
      .select()
      .from(familyInquiries)
      .where(and(eq(familyInquiries.schoolId, schoolId), eq(familyInquiries.id, id), visibleTo(request)));
    if (!row) throw notFound("Consulta no encontrada");
    return row;
  }

  /** Lo que ve cada quien: la familia, las suyas; el maestro, las que le escribieron; la dirección, todas. */
  function visibleTo(request: FastifyRequest): SQL | undefined {
    if (request.auth.role === "padre") return eq(familyInquiries.familyUserId, request.auth.userId);
    if (isDirection(request)) return undefined;
    return eq(familyInquiries.staffUserId, request.auth.userId);
  }

  // ───────────────────────────── Familias ─────────────────────────────

  /** A quién le puede escribir la familia por cada hijo: los maestros de sus materias (y la dirección). */
  app.get("/family/inquiries/targets", family, async (request): Promise<InquiryTargetsDto[]> => {
    const schoolId = tenantOf(request);
    const kids = await childrenOf(db, schoolId, request.auth.userId);
    const result: InquiryTargetsDto[] = [];
    for (const studentId of kids) {
      const { sectionId } = await childOf(request, studentId);
      const [student] = await db
        .select({ first: students.firstNames, last: students.lastNames })
        .from(students)
        .where(eq(students.id, studentId));
      let label: string | null = null;
      let teachers: InquiryTargetsDto["teachers"] = [];
      if (sectionId) {
        const [s] = await db
          .select({ section: sections.name, grade: grades.name })
          .from(sections)
          .innerJoin(grades, eq(grades.id, sections.gradeId))
          .where(eq(sections.id, sectionId));
        label = s ? sectionLabel(s.grade, s.section) : null;
        // Un renglón por maestro: en primaria una maestra da casi todas las materias de su grado.
        const byTeacher = new Map<string, Awaited<ReturnType<typeof classesOf>>>();
        for (const c of await classesOf(schoolId, sectionId)) {
          byTeacher.set(c.teacherUserId, [...(byTeacher.get(c.teacherUserId) ?? []), c]);
        }
        teachers = [...byTeacher.values()]
          .map((list) => {
            const first = list[0] as (typeof list)[number];
            return {
              value: first.id,
              label:
                list.length === 1
                  ? `${first.subjectName} · ${first.teacherName}`
                  : `${first.teacherName} · ${list.length} materias`,
            };
          })
          .sort((a, b) => a.label.localeCompare(b.label, "es"));
      }
      result.push({
        studentId,
        studentName: student ? `${student.first} ${student.last}` : "Alumno",
        sectionLabel: label,
        teachers,
      });
    }
    return result;
  });

  app.get("/family/inquiries", family, async (request): Promise<InquiryDto[]> => {
    const schoolId = tenantOf(request);
    const rows = await db
      .select()
      .from(familyInquiries)
      .where(
        and(eq(familyInquiries.schoolId, schoolId), eq(familyInquiries.familyUserId, request.auth.userId)),
      )
      .orderBy(desc(familyInquiries.createdAt))
      .limit(200);
    return toDtos(request, rows);
  });

  /** Respuestas que la familia todavía no ha visto (el número del menú). */
  app.get("/family/inquiries/unseen", family, async (request): Promise<InquiryCountDto> => {
    const schoolId = tenantOf(request);
    const [row] = await db
      .select({ n: count() })
      .from(familyInquiries)
      .where(
        and(
          eq(familyInquiries.schoolId, schoolId),
          eq(familyInquiries.familyUserId, request.auth.userId),
          eq(familyInquiries.status, "respondida"),
          isNull(familyInquiries.familySeenAt),
        ),
      );
    return { count: row?.n ?? 0 };
  });

  /** La familia abrió sus consultas: las respuestas quedan vistas. */
  app.post("/family/inquiries/seen", family, async (request, reply) => {
    const schoolId = tenantOf(request);
    await db
      .update(familyInquiries)
      .set({ familySeenAt: new Date() })
      .where(
        and(
          eq(familyInquiries.schoolId, schoolId),
          eq(familyInquiries.familyUserId, request.auth.userId),
          eq(familyInquiries.status, "respondida"),
          isNull(familyInquiries.familySeenAt),
        ),
      );
    return reply.status(204).send();
  });

  app.post("/family/inquiries", family, async (request, reply) => {
    const input = parseOrThrow(inquiryInputSchema, request.body);
    const { schoolId, sectionId } = await childOf(request, input.studentId);
    let target: {
      staffUserId: string | null;
      staffName: string | null;
      assignmentId: string | null;
      subjectName: string | null;
    };
    if (input.to === INQUIRY_TO_DIRECTION) {
      target = { staffUserId: null, staffName: null, assignmentId: null, subjectName: null };
    } else {
      const classes = sectionId ? await classesOf(schoolId, sectionId) : [];
      const klass = classes.find((c) => c.id === input.to);
      if (!klass) {
        throw badRequest("Ese maestro no le da clases a tu hijo", {
          fields: [{ path: "to", message: "Elige uno de sus maestros" }],
        });
      }
      target = {
        staffUserId: klass.teacherUserId,
        staffName: klass.teacherName,
        assignmentId: klass.id,
        // Si le da varias materias al grado, la consulta es para ella, no para una materia.
        subjectName:
          classes.filter((c) => c.teacherUserId === klass.teacherUserId).length > 1
            ? null
            : klass.subjectName,
      };
    }
    const [open] = await db
      .select({ n: count() })
      .from(familyInquiries)
      .where(
        and(
          eq(familyInquiries.schoolId, schoolId),
          eq(familyInquiries.familyUserId, request.auth.userId),
          eq(familyInquiries.status, "pendiente"),
          target.staffUserId
            ? eq(familyInquiries.staffUserId, target.staffUserId)
            : and(isNull(familyInquiries.staffUserId), eq(familyInquiries.withDirection, true)),
        ),
      );
    if ((open?.n ?? 0) >= MAX_OPEN_INQUIRIES) {
      throw conflict(
        `Ya tienes ${MAX_OPEN_INQUIRIES} consultas sin responder con ${target.staffName ?? "la dirección"}. Espera su respuesta antes de escribir otra.`,
      );
    }
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(familyInquiries)
        .values({
          schoolId,
          studentId: input.studentId,
          kind: input.kind,
          topic: input.topic,
          body: input.body,
          familyUserId: request.auth.userId,
          familyName: request.auth.name,
          ...target,
          withDirection: target.staffUserId === null,
        })
        .returning();
      if (!row) throw new Error("No se guardó la consulta");
      await audit(tx, request, {
        action: "inquiry.created",
        entityType: "family_inquiry",
        entityId: row.id,
        data: { kind: row.kind, topic: row.topic, to: row.staffName ?? DIRECTION },
      });
      return row;
    });
    notify(
      request,
      created.staffUserId
        ? { kind: "consulta_nueva", userIds: [created.staffUserId] }
        : { kind: "consulta_nueva", direction: true },
    );
    const [dto] = (await toDtos(request, [created])) as [InquiryDto];
    return reply.status(201).send(dto);
  });

  /** La familia retira una consulta sin responder o cancela una cita que ya tenía. */
  app.post("/family/inquiries/:id/cancel", family, async (request) => {
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(inquiryCancelSchema, request.body ?? {});
    const row = await load(request, id);
    if (!permissions(request, row).canCancel) throw conflict("Esta consulta ya no se puede cancelar");
    const updated = await db.transaction(async (tx) => {
      const result = await tx
        .update(familyInquiries)
        .set({
          status: "cancelada",
          cancelledAt: new Date(),
          cancelReason: input.reason ?? null,
          cancelledByFamily: true,
        })
        .where(eq(familyInquiries.id, id))
        .returning();
      await audit(tx, request, {
        action: "inquiry.cancelled",
        entityType: "family_inquiry",
        entityId: id,
        data: { kind: row.kind, hadMeeting: row.meetingAt !== null },
      });
      return result;
    });
    // Si ya tenía cita, quien la dio se entera; si nadie había respondido, solo sale de su lista.
    const host = row.meetingAt ? (row.answeredByUserId ?? row.staffUserId) : null;
    if (host) notify(request, { kind: "cita_cancelada", userIds: [host] });
    return (await toDtos(request, updated))[0];
  });

  // ───────────────────────────── Personal ─────────────────────────────

  /**
   * El maestro: las que le escribieron a él (las que pasó a la dirección siguen a la vista). La dirección y
   * la coordinación: todas; con «pendientes», las que esperan respuesta de la dirección.
   */
  app.get("/inquiries", staff, async (request): Promise<InquiryDto[]> => {
    const schoolId = tenantOf(request);
    const { estado } = parseOrThrow(listQuery, request.query);
    const pendingFor = isDirection(request)
      ? and(eq(familyInquiries.status, "pendiente"), eq(familyInquiries.withDirection, true))
      : and(eq(familyInquiries.status, "pendiente"), eq(familyInquiries.withDirection, false));
    const rows = await db
      .select()
      .from(familyInquiries)
      .where(
        and(
          eq(familyInquiries.schoolId, schoolId),
          visibleTo(request),
          estado === "pendientes" ? pendingFor : undefined,
        ),
      )
      .orderBy(desc(familyInquiries.createdAt))
      .limit(300);
    return toDtos(request, rows);
  });

  /** Cuántas esperan su respuesta (el número del menú). */
  app.get("/inquiries/count", staff, async (request): Promise<InquiryCountDto> => {
    const schoolId = tenantOf(request);
    const [row] = await db
      .select({ n: count() })
      .from(familyInquiries)
      .where(
        and(
          eq(familyInquiries.schoolId, schoolId),
          eq(familyInquiries.status, "pendiente"),
          isDirection(request)
            ? eq(familyInquiries.withDirection, true)
            : and(
                eq(familyInquiries.staffUserId, request.auth.userId),
                eq(familyInquiries.withDirection, false),
              ),
        ),
      );
    return { count: row?.n ?? 0 };
  });

  app.post("/inquiries/:id/answer", staff, async (request) => {
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(inquiryAnswerSchema, request.body);
    const row = await load(request, id);
    if (!permissions(request, row).canAnswer) {
      throw row.status === "pendiente"
        ? forbidden("Esta consulta la responde la dirección")
        : conflict("Esta consulta ya fue respondida o cancelada");
    }
    let meetingAt: Date | null = null;
    if (input.meetingDate && input.meetingTime) {
      if (input.meetingDate < today() || input.meetingDate > addDays(today(), MAX_MEETING_DAYS_AHEAD)) {
        throw badRequest("Elige un día de aquí a dos meses", {
          fields: [{ path: "meetingDate", message: "Desde hoy y hasta dentro de dos meses" }],
        });
      }
      meetingAt = hondurasInstant(input.meetingDate, input.meetingTime);
      if (!isUpcoming(meetingAt)) {
        throw badRequest("Esa hora ya pasó", {
          fields: [{ path: "meetingTime", message: "Esa hora ya pasó" }],
        });
      }
    }
    const updated = await db.transaction(async (tx) => {
      const result = await tx
        .update(familyInquiries)
        .set({
          status: "respondida",
          answer: input.answer,
          answeredByUserId: request.auth.userId,
          answeredByName: request.auth.name,
          answeredAt: new Date(),
          meetingAt,
          meetingPlace: meetingAt ? (input.meetingPlace ?? null) : null,
        })
        .where(and(eq(familyInquiries.id, id), eq(familyInquiries.status, "pendiente")))
        .returning();
      if (result.length === 0) throw conflict("Otra persona acaba de responder esta consulta");
      await audit(tx, request, {
        action: "inquiry.answered",
        entityType: "family_inquiry",
        entityId: id,
        data: { kind: row.kind, meeting: meetingAt?.toISOString() ?? null },
      });
      return result;
    });
    notify(request, { kind: "consulta_respondida", userIds: [row.familyUserId] });
    return (await toDtos(request, updated))[0];
  });

  /** El maestro pasa la consulta a la dirección (por ejemplo, si se complica o no le corresponde). */
  app.post("/inquiries/:id/forward", staff, async (request) => {
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(inquiryForwardSchema, request.body ?? {});
    const row = await load(request, id);
    if (!permissions(request, row).canForward) throw conflict("Esta consulta ya no se puede pasar");
    const updated = await db.transaction(async (tx) => {
      const result = await tx
        .update(familyInquiries)
        .set({
          withDirection: true,
          forwardedAt: new Date(),
          forwardedByName: request.auth.name,
          forwardNote: input.note ?? null,
        })
        .where(eq(familyInquiries.id, id))
        .returning();
      await audit(tx, request, {
        action: "inquiry.forwarded",
        entityType: "family_inquiry",
        entityId: id,
        data: { kind: row.kind },
      });
      return result;
    });
    notify(request, { kind: "consulta_nueva", direction: true });
    return (await toDtos(request, updated))[0];
  });
}
