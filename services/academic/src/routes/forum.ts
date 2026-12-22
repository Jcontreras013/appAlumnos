import { randomUUID } from "node:crypto";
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
  type ClassDiscussionDetailDto,
  type ClassDiscussionDto,
  classDiscussionInputSchema,
  type DiscussionParticipantDto,
  type DiscussionReplyDto,
  discussionGradeInputSchema,
  discussionReplyInputSchema,
  discussionStatusSchema,
  hondurasInstant,
  MAX_NOTICE_TARGETS,
  personName,
} from "@escolar/shared";
import { and, count, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import {
  activities,
  type ClassDiscussion,
  classDiscussions,
  type DiscussionReply,
  discussionFeedback,
  discussionReplies,
  gradingPeriods,
  scores,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { type ClassAccess, classAccess } from "../lib/classroom";
import { rosterOf, saveActivity } from "../lib/evaluation";
import {
  discussionClosed,
  discussionDtos,
  discussionPoints,
  replyThreads,
  sortDiscussions,
} from "../lib/forum";
import { bearerOf } from "../lib/identity-client";
import { photoVersionOf } from "../lib/student-photos";

const idParams = z.object({ id: z.uuid() });
const gradeParams = z.object({ id: z.uuid(), studentId: z.uuid() });
/** Las familias no entran al foro: son conversaciones entre compañeros (como el chat de la clase). */
const READERS = ["admin", "coordinador", "secretaria", "docente", "estudiante"] as const;

/**
 * Quien da la clase (o la cubre hoy como sustituto). Abre discusiones y responde como maestro; la
 * dirección y la coordinación pueden moderar y calificar, pero no escriben en el foro.
 */
const teaches = (access: ClassAccess, auth: FastifyRequest["auth"]) =>
  access.canEdit && (auth.role === "docente" || access.assignment.teacherUserId === auth.userId);
const writes = (access: ClassAccess, auth: FastifyRequest["auth"]) =>
  access.viewer === "alumno" || teaches(access, auth);

/**
 * Foro de discusión de cada clase. El maestro abre una discusión con una pregunta; los alumnos de la
 * sección responden y se contestan entre ellos (un nivel). El maestro fija, cierra y borra respuestas.
 * Si la discusión vale puntos, queda como actividad del parcial y la nota de participación cae en la
 * libreta.
 */
export async function forumRoutes(app: FastifyInstance, { db, identity, today }: AcademicDeps) {
  const readers = { preHandler: [app.authenticate, requireRole(...READERS)] };

  async function forumAccess(request: FastifyRequest, assignmentId: string) {
    const access = await classAccess(db, request.auth, assignmentId, today());
    if (access.viewer === "familia") throw notFound("Clase no encontrada");
    return access;
  }

  async function discussionContext(request: FastifyRequest, id: string) {
    const [discussion] = await db
      .select()
      .from(classDiscussions)
      .where(and(eq(classDiscussions.schoolId, tenantOf(request)), eq(classDiscussions.id, id)));
    if (!discussion) throw notFound("Discusión no encontrada");
    return { discussion, access: await forumAccess(request, discussion.assignmentId) };
  }

  async function editableDiscussion(request: FastifyRequest, id: string) {
    const context = await discussionContext(request, id);
    if (!context.access.canEdit) throw notFound("Discusión no encontrada");
    return context;
  }

  /** El parcial tiene que ser del año de la clase. */
  async function periodOrThrow(schoolId: string, schoolYearId: string, periodId: string) {
    const [period] = await db
      .select({ id: gradingPeriods.id })
      .from(gradingPeriods)
      .where(
        and(
          eq(gradingPeriods.schoolId, schoolId),
          eq(gradingPeriods.id, periodId),
          eq(gradingPeriods.schoolYearId, schoolYearId),
        ),
      );
    if (!period) throw badRequest("Ese parcial no es de este año");
  }

  async function oneDto(discussion: ClassDiscussion, access: ClassAccess): Promise<ClassDiscussionDto> {
    const portal = access.viewer === "alumno";
    const [dto] = await discussionDtos(db, [discussion], {
      now: new Date(),
      rosterSize: portal
        ? undefined
        : (await rosterOf(db, discussion.schoolId, [access.assignment.sectionId])).length,
      studentId: portal ? access.studentIds[0] : undefined,
    });
    if (!dto) throw notFound("Discusión no encontrada");
    return dto;
  }

  // ── El maestro ──
  app.post("/classes/:id/discussions", readers, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const access = await forumAccess(request, id);
    if (!teaches(access, request.auth)) throw forbidden("Las discusiones las abre el maestro de la clase");
    const input = parseOrThrow(classDiscussionInputSchema, request.body);
    if (input.periodId) await periodOrThrow(schoolId, access.assignment.schoolYearId, input.periodId);
    const discussion = await db.transaction(async (tx) => {
      let activityId: string | null = null;
      if (input.points !== undefined && input.periodId) {
        activityId = randomUUID();
        await saveActivity(tx, {
          id: activityId,
          schoolId,
          assignmentId: id,
          periodId: input.periodId,
          name: input.title,
          maxPoints: input.points,
          date: input.dueDate ?? today(),
          userId: request.auth.userId,
        });
      }
      const [row] = await tx
        .insert(classDiscussions)
        .values({
          schoolId,
          assignmentId: id,
          activityId,
          title: input.title,
          body: input.body,
          dueAt: input.dueDate ? hondurasInstant(input.dueDate, input.dueTime) : null,
          replyFirst: input.replyFirst,
          createdByUserId: request.auth.userId,
          authorName: request.auth.name,
        })
        .returning();
      if (!row) throw new Error("No se guardó la discusión");
      return row;
    });
    // Aviso al teléfono de los alumnos de la sección (si falla, la discusión ya quedó abierta).
    const userIds = (await rosterOf(db, schoolId, [access.assignment.sectionId]))
      .map((r) => r.userId)
      .filter((u): u is string => u !== null);
    for (let i = 0; i < userIds.length; i += MAX_NOTICE_TARGETS) {
      const part = userIds.slice(i, i + MAX_NOTICE_TARGETS);
      void identity.notify(bearerOf(request), { kind: "foro_nuevo", userIds: part }).catch(() => undefined);
    }
    return reply.status(201).send(await oneDto(discussion, access));
  });

  app.put("/class-discussions/:id", readers, async (request): Promise<ClassDiscussionDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const { discussion, access } = await editableDiscussion(request, id);
    const input = parseOrThrow(classDiscussionInputSchema, request.body);
    if (input.periodId) await periodOrThrow(schoolId, access.assignment.schoolYearId, input.periodId);
    const updated = await db.transaction(async (tx) => {
      let activityId = discussion.activityId;
      if (input.points !== undefined && input.periodId) {
        activityId ??= randomUUID();
        await saveActivity(tx, {
          id: activityId,
          schoolId,
          assignmentId: discussion.assignmentId,
          periodId: input.periodId,
          name: input.title,
          maxPoints: input.points,
          date: input.dueDate ?? today(),
          userId: request.auth.userId,
        });
      } else if (activityId) {
        // Quitarle la nota borra su columna de la libreta, solo si todavía está vacía.
        const [graded] = await tx
          .select({ n: count() })
          .from(scores)
          .where(eq(scores.activityId, activityId));
        if ((graded?.n ?? 0) > 0) {
          throw conflict("La discusión ya tiene notas en la libreta: no se le puede quitar el valor");
        }
        await tx.delete(activities).where(eq(activities.id, activityId));
        activityId = null;
      }
      const [row] = await tx
        .update(classDiscussions)
        .set({
          activityId,
          title: input.title,
          body: input.body,
          dueAt: input.dueDate ? hondurasInstant(input.dueDate, input.dueTime) : null,
          replyFirst: input.replyFirst,
          updatedAt: new Date(),
        })
        .where(eq(classDiscussions.id, id))
        .returning();
      if (!row) throw notFound("Discusión no encontrada");
      return row;
    });
    return oneDto(updated, access);
  });

  /** Borrar una discusión borra sus respuestas y su columna de la libreta (con sus notas). */
  app.delete("/class-discussions/:id", readers, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const { discussion } = await editableDiscussion(request, id);
    await db.transaction(async (tx) => {
      await tx.delete(classDiscussions).where(eq(classDiscussions.id, id));
      if (discussion.activityId) await tx.delete(activities).where(eq(activities.id, discussion.activityId));
      await audit(tx, request, {
        action: "class_discussion.deleted",
        entityType: "class_discussion",
        entityId: id,
        data: { title: discussion.title, assignmentId: discussion.assignmentId },
      });
    });
    return reply.status(204).send();
  });

  /**
   * Fijar arriba o cerrar. Reabrir una discusión cuya fecha límite ya pasó le quita la fecha (si no,
   * seguiría cerrada).
   */
  app.put("/class-discussions/:id/estado", readers, async (request): Promise<ClassDiscussionDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const { discussion, access } = await editableDiscussion(request, id);
    const input = parseOrThrow(discussionStatusSchema, request.body);
    const now = new Date();
    const changes: Partial<ClassDiscussion> = { updatedAt: now };
    if (input.pinned !== undefined) changes.pinned = input.pinned;
    if (input.closed === true && !discussion.closedAt) changes.closedAt = now;
    if (input.closed === false) {
      changes.closedAt = null;
      if (discussion.dueAt && discussion.dueAt < now) changes.dueAt = null;
    }
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(classDiscussions)
        .set(changes)
        .where(eq(classDiscussions.id, id))
        .returning();
      if (input.closed !== undefined && input.closed !== discussionClosed(discussion, now)) {
        await audit(tx, request, {
          action: input.closed ? "class_discussion.closed" : "class_discussion.reopened",
          entityType: "class_discussion",
          entityId: id,
        });
      }
      return row;
    });
    if (!updated) throw notFound("Discusión no encontrada");
    return oneDto(updated, access);
  });

  app.put(
    "/class-discussions/:id/grades/:studentId",
    readers,
    async (request): Promise<DiscussionParticipantDto> => {
      const schoolId = tenantOf(request);
      const { id, studentId } = parseOrThrow(gradeParams, request.params);
      const { discussion, access } = await editableDiscussion(request, id);
      if (!discussion.activityId) throw conflict("Esta discusión no lleva nota");
      const input = parseOrThrow(discussionGradeInputSchema, request.body);
      const roster = await rosterOf(db, schoolId, [access.assignment.sectionId]);
      const student = roster.find((r) => r.studentId === studentId);
      if (!student) throw badRequest("Ese alumno no está en la sección");
      const [activity] = await db.select().from(activities).where(eq(activities.id, discussion.activityId));
      if (!activity) throw conflict("Esta discusión no lleva nota");
      if (input.points !== null && input.points > activity.maxPoints) {
        throw badRequest(`La nota máxima de esta discusión es ${activity.maxPoints}`, {
          fields: [{ path: "points", message: `Máximo ${activity.maxPoints}` }],
        });
      }
      const now = new Date();
      const userId = request.auth.userId;
      await db.transaction(async (tx) => {
        await tx
          .insert(scores)
          .values({
            schoolId,
            activityId: activity.id,
            studentId,
            points: input.points,
            updatedByUserId: userId,
          })
          .onConflictDoUpdate({
            target: [scores.activityId, scores.studentId],
            set: { points: input.points, updatedByUserId: userId, updatedAt: now },
          });
        const feedback = input.feedback ?? null;
        await tx
          .insert(discussionFeedback)
          .values({ schoolId, discussionId: id, studentId, feedback, updatedByUserId: userId })
          .onConflictDoUpdate({
            target: [discussionFeedback.discussionId, discussionFeedback.studentId],
            set: { feedback, updatedByUserId: userId, updatedAt: now },
          });
      });
      const replies = await repliesOf(id);
      const [participant] = participantsOf([student], replies, () => input.points, [
        { studentId, feedback: input.feedback ?? null },
      ]);
      if (!participant) throw notFound("Alumno no encontrado");
      return participant;
    },
  );

  // ── Ver una discusión ──
  async function repliesOf(discussionId: string) {
    return db.select().from(discussionReplies).where(eq(discussionReplies.discussionId, discussionId));
  }

  app.get("/class-discussions/:id", readers, async (request): Promise<ClassDiscussionDetailDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const { discussion, access } = await discussionContext(request, id);
    const me = request.auth.userId;
    const now = new Date();
    const rows = await repliesOf(id);
    const closed = discussionClosed(discussion, now);
    const base = {
      discussion: await oneDto(discussion, access),
      subjectName: access.assignment.subjectName,
      sectionLabel: access.assignment.sectionLabel,
      viewer: access.viewer,
      canEdit: access.canEdit,
      canReply: !closed && writes(access, request.auth),
      canModerate: access.canEdit,
    };
    if (access.viewer !== "alumno") {
      const roster = await rosterOf(db, discussion.schoolId, [access.assignment.sectionId]);
      const [points, feedbacks] = await Promise.all([
        discussionPoints(db, [discussion]),
        db.select().from(discussionFeedback).where(eq(discussionFeedback.discussionId, id)),
      ]);
      return {
        ...base,
        replies: replyThreads(rows, me),
        hiddenCount: 0,
        participants: participantsOf(roster, rows, (studentId) => points(id, studentId), feedbacks),
        myFeedback: null,
      };
    }
    // «Responde primero»: hasta que el alumno escriba, solo ve lo suyo.
    const locked = discussion.replyFirst && !rows.some((r) => r.authorUserId === me);
    const studentId = access.studentIds[0];
    const [feedback] = studentId
      ? await db
          .select({ feedback: discussionFeedback.feedback })
          .from(discussionFeedback)
          .where(and(eq(discussionFeedback.discussionId, id), eq(discussionFeedback.studentId, studentId)))
      : [];
    return {
      ...base,
      replies: replyThreads(rows, me, (r) => !locked || r.authorUserId === me),
      hiddenCount: locked ? rows.filter((r) => !r.deletedAt && r.authorUserId !== me).length : 0,
      participants: null,
      myFeedback: feedback?.feedback ?? null,
    };
  });

  // ── Responder ──
  app.post(
    "/class-discussions/:id/replies",
    { ...readers, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const { id } = parseOrThrow(idParams, request.params);
      const { discussion, access } = await discussionContext(request, id);
      if (!writes(access, request.auth)) {
        throw forbidden("En el foro escriben el maestro y los alumnos de la clase");
      }
      if (discussionClosed(discussion, new Date())) throw conflict("La discusión está cerrada");
      const input = parseOrThrow(discussionReplyInputSchema, request.body);
      const me = request.auth.userId;
      let parentId: string | null = null;
      if (input.parentId) {
        const [parent] = await db
          .select()
          .from(discussionReplies)
          .where(and(eq(discussionReplies.discussionId, id), eq(discussionReplies.id, input.parentId)));
        if (!parent) throw badRequest("Esa respuesta no es de esta discusión");
        if (parent.deletedAt) throw conflict("Esa respuesta se borró");
        if (discussion.replyFirst && access.viewer === "alumno" && parent.authorUserId !== me) {
          const answered = await db
            .select({ n: count() })
            .from(discussionReplies)
            .where(and(eq(discussionReplies.discussionId, id), eq(discussionReplies.authorUserId, me)));
          if (!answered[0]?.n) throw conflict("Primero publica tu respuesta");
        }
        // Un solo nivel: contestarle a una respuesta de segundo nivel queda en el mismo hilo.
        parentId = parent.parentId ?? parent.id;
      }
      const student = access.viewer === "alumno";
      const [row] = await db
        .insert(discussionReplies)
        .values({
          schoolId: discussion.schoolId,
          discussionId: id,
          parentId,
          authorUserId: me,
          authorName: request.auth.name,
          authorRole: student ? "alumno" : "maestro",
          studentId: student ? (access.studentIds[0] ?? null) : null,
          body: input.body,
        })
        .returning();
      if (!row) throw new Error("No se guardó la respuesta");
      const [dto] = replyThreads([{ ...row, parentId: null }], me);
      const created: DiscussionReplyDto | undefined = dto && { ...dto, parentId: row.parentId };
      return reply.status(201).send(created);
    },
  );

  /** Borrar una respuesta: su autor, o quien modera. Queda «Respuesta borrada». */
  app.delete("/discussion-replies/:id", readers, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .select()
      .from(discussionReplies)
      .where(and(eq(discussionReplies.schoolId, tenantOf(request)), eq(discussionReplies.id, id)));
    if (!row) throw notFound("Respuesta no encontrada");
    const { access } = await discussionContext(request, row.discussionId);
    const own = row.authorUserId === request.auth.userId;
    if (!own && !access.canEdit) throw forbidden("Solo puedes borrar tus respuestas");
    if (!row.deletedAt) {
      await db.transaction(async (tx) => {
        await tx
          .update(discussionReplies)
          .set({ body: null, deletedAt: new Date(), deletedByUserId: request.auth.userId })
          .where(eq(discussionReplies.id, id));
        // Lo que borra quien modera queda en la bitácora (sin el texto).
        if (!own) {
          await audit(tx, request, {
            action: "class_discussion.reply_deleted",
            entityType: "class_discussion",
            entityId: row.discussionId,
            data: { author: row.authorName },
          });
        }
      });
    }
    return reply.status(204).send();
  });
}

/** Un renglón por alumno: cuántas veces participó, su nota y el comentario del maestro. */
function participantsOf(
  roster: Awaited<ReturnType<typeof rosterOf>>,
  rows: DiscussionReply[],
  points: (studentId: string) => number | null,
  feedbacks: Array<{ studentId: string; feedback: string | null }>,
): DiscussionParticipantDto[] {
  return roster.map((r) => {
    const mine = rows.filter((x) => x.studentId === r.studentId && !x.deletedAt);
    const last = mine.reduce<Date | null>((acc, x) => (!acc || x.createdAt > acc ? x.createdAt : acc), null);
    return {
      studentId: r.studentId,
      studentName: personName(r),
      photoVersion: photoVersionOf(r),
      replies: mine.length,
      lastAt: last?.toISOString() ?? null,
      points: points(r.studentId),
      feedback: feedbacks.find((f) => f.studentId === r.studentId)?.feedback ?? null,
    };
  });
}

/** Las discusiones de una clase para su página (las familias no ven el foro). */
export async function classDiscussionsFor(
  db: DbOrTx,
  schoolId: string,
  access: ClassAccess,
): Promise<ClassDiscussionDto[]> {
  if (access.viewer === "familia") return [];
  const portal = access.viewer === "alumno";
  const rows = await db
    .select()
    .from(classDiscussions)
    .where(eq(classDiscussions.assignmentId, access.assignment.id));
  return discussionDtos(db, sortDiscussions(rows), {
    now: new Date(),
    rosterSize: portal ? undefined : (await rosterOf(db, schoolId, [access.assignment.sectionId])).length,
    studentId: portal ? access.studentIds[0] : undefined,
  });
}
