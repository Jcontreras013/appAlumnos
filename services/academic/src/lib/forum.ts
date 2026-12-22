import type { ClassDiscussionDto, DiscussionReplyDto, DiscussionStatus } from "@escolar/shared";
import { and, count, eq, inArray, isNotNull, isNull, max } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import {
  activities,
  type ClassDiscussion,
  type DiscussionReply,
  discussionReplies,
  gradingPeriods,
  scores,
} from "../db/schema";
import { hondurasParts } from "./tasks";

/** Ya no se puede responder: la cerró el maestro o pasó la fecha límite. */
export const discussionClosed = (d: Pick<ClassDiscussion, "closedAt" | "dueAt">, now: Date) =>
  d.closedAt !== null || (d.dueAt !== null && now > d.dueAt);

/** Cómo va un alumno en una discusión. */
export function discussionStatusOf(
  closed: boolean,
  participated: boolean,
  points: number | null,
): DiscussionStatus {
  if (points !== null) return "calificada";
  if (participated) return "participo";
  return closed ? "no_participo" : "pendiente";
}

/** Primero las fijadas; después, de la más nueva a la más vieja. */
export function sortDiscussions(rows: ClassDiscussion[]): ClassDiscussion[] {
  return [...rows].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

/** La nota de la libreta de cada alumno en las discusiones que valen puntos. */
export async function discussionPoints(
  db: DbOrTx,
  discussions: Pick<ClassDiscussion, "id" | "activityId">[],
): Promise<(discussionId: string, studentId: string) => number | null> {
  const activityIds = discussions.map((d) => d.activityId).filter((a): a is string => a !== null);
  const rows = activityIds.length
    ? await db
        .select({ activityId: scores.activityId, studentId: scores.studentId, points: scores.points })
        .from(scores)
        .where(inArray(scores.activityId, activityIds))
    : [];
  return (discussionId, studentId) => {
    const activityId = discussions.find((d) => d.id === discussionId)?.activityId;
    if (!activityId) return null;
    return rows.find((r) => r.activityId === activityId && r.studentId === studentId)?.points ?? null;
  };
}

/**
 * Las discusiones listas para mostrar. Para quien da la clase (staff), cuántos participaron, cuántos
 * tienen nota y los criterios para calificar; para el alumno (studentId), cómo va y su nota.
 */
export async function discussionDtos(
  db: DbOrTx,
  discussions: ClassDiscussion[],
  options: { now: Date; rosterSize?: number; studentId?: string; staff: boolean },
): Promise<ClassDiscussionDto[]> {
  if (!discussions.length) return [];
  const ids = discussions.map((d) => d.id);
  const activityIds = discussions.map((d) => d.activityId).filter((a): a is string => a !== null);
  const [totals, participants, activityRows, points] = await Promise.all([
    db
      .select({
        discussionId: discussionReplies.discussionId,
        n: count(),
        last: max(discussionReplies.createdAt),
      })
      .from(discussionReplies)
      .where(and(inArray(discussionReplies.discussionId, ids), isNull(discussionReplies.deletedAt)))
      .groupBy(discussionReplies.discussionId),
    db
      .selectDistinct({
        discussionId: discussionReplies.discussionId,
        studentId: discussionReplies.studentId,
      })
      .from(discussionReplies)
      .where(
        and(
          inArray(discussionReplies.discussionId, ids),
          isNull(discussionReplies.deletedAt),
          options.studentId
            ? eq(discussionReplies.studentId, options.studentId)
            : isNotNull(discussionReplies.studentId),
        ),
      ),
    activityIds.length
      ? db
          .select({
            id: activities.id,
            maxPoints: activities.maxPoints,
            periodId: activities.periodId,
            periodName: gradingPeriods.name,
          })
          .from(activities)
          .innerJoin(gradingPeriods, eq(gradingPeriods.id, activities.periodId))
          .where(inArray(activities.id, activityIds))
      : [],
    activityIds.length
      ? db
          .select({ activityId: scores.activityId, studentId: scores.studentId, points: scores.points })
          .from(scores)
          .where(and(inArray(scores.activityId, activityIds), isNotNull(scores.points)))
      : [],
  ]);
  return discussions.map((d) => {
    const activity = activityRows.find((a) => a.id === d.activityId);
    const total = totals.find((t) => t.discussionId === d.id);
    const due = d.dueAt ? hondurasParts(d.dueAt) : null;
    const closed = discussionClosed(d, options.now);
    const graded = points.filter((p) => activity && p.activityId === activity.id);
    const participatedIds = participants.filter((p) => p.discussionId === d.id).map((p) => p.studentId);
    const myPoints = options.studentId
      ? (graded.find((p) => p.studentId === options.studentId)?.points ?? null)
      : null;
    return {
      id: d.id,
      assignmentId: d.assignmentId,
      title: d.title,
      body: d.body,
      authorName: d.authorName,
      dueAt: d.dueAt?.toISOString() ?? null,
      dueDate: due?.date ?? null,
      dueTime: due?.time ?? null,
      replyFirst: d.replyFirst,
      gradingGuide: options.staff ? d.gradingGuide : null,
      pinned: d.pinned,
      closed,
      closedByTeacher: d.closedAt !== null,
      points: activity?.maxPoints ?? null,
      periodId: activity?.periodId ?? null,
      periodName: activity?.periodName ?? null,
      replyCount: total?.n ?? 0,
      lastReplyAt: total?.last ? new Date(total.last).toISOString() : null,
      createdAt: d.createdAt.toISOString(),
      stats:
        options.rosterSize === undefined
          ? null
          : { total: options.rosterSize, participated: participatedIds.length, graded: graded.length },
      status: options.studentId
        ? discussionStatusOf(closed, participatedIds.includes(options.studentId), myPoints)
        : null,
      myPoints,
    };
  });
}

/**
 * Las respuestas en hilo: las del primer nivel, cada una con las que le contestan. `visible` decide
 * cuáles se muestran («responde primero» esconde las de los compañeros).
 */
export function replyThreads(
  rows: DiscussionReply[],
  me: string,
  visible: (reply: DiscussionReply) => boolean = () => true,
  /** Quien da la clase ve de qué alumno es cada respuesta (para calificar); el alumno no. */
  staff = false,
): DiscussionReplyDto[] {
  const toDto = (r: DiscussionReply): DiscussionReplyDto => ({
    id: r.id,
    parentId: r.parentId,
    studentId: staff ? r.studentId : null,
    authorName: r.authorName,
    authorRole: r.authorRole as DiscussionReplyDto["authorRole"],
    mine: r.authorUserId === me,
    body: r.deletedAt ? null : r.body,
    createdAt: r.createdAt.toISOString(),
    replies: [],
  });
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const top = sorted.filter((r) => r.parentId === null && visible(r)).map(toDto);
  const byId = new Map(top.map((t) => [t.id, t]));
  for (const r of sorted) {
    if (r.parentId === null || !visible(r)) continue;
    byId.get(r.parentId)?.replies.push(toDto(r));
  }
  return top;
}
