"use server";

import {
  classDiscussionInputSchema,
  classLinkInputSchema,
  classPostInputSchema,
  classQuizInputSchema,
  classSettingsInputSchema,
  classTaskInputSchema,
  type DiscussionAiGradesDto,
  discussionGradeInputSchema,
  discussionGradesInputSchema,
  discussionReplyInputSchema,
  type QuizAiQuestionDto,
  type QuizAiSuggestionDto,
  type QuizAttemptDto,
  quizAiQuestionsInputSchema,
  quizQuestionInputSchema,
  type StudentAchievementDto,
  type TaskSubmissionDto,
  taskGradeInputSchema,
  taskSubmissionInputSchema,
} from "@escolar/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import type { FormState } from "@/lib/form-state";
import { formValues, fromServiceError, fromZodError } from "@/lib/forms";

/** Publican en el aula: quien da la clase (o la cubre), la dirección y la coordinación. */
const editor = () => requireRole("docente", "admin", "coordinador");
const classId = (formData: FormData) => z.uuid().parse(formData.get("assignmentId"));
const refresh = (assignmentId: string) => revalidatePath(`/panel/aula/${assignmentId}`);

export async function saveClassSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const values = formValues(formData, ["meetingUrl", "meetingNote"]);
  const parsed = classSettingsInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.saveClassSettings(accessToken, assignmentId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  return { ok: true, message: parsed.data.meetingUrl ? "Enlace guardado." : "Se quitó el enlace." };
}

/** Publicar un tema o un aviso nuevo, o corregir uno (si viene postId). */
export async function saveClassPostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const postId = String(formData.get("postId") ?? "");
  const values = formValues(formData, ["kind", "title", "body"]);
  const parsed = classPostInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    if (postId) await academic.updateClassPost(accessToken, z.uuid().parse(postId), parsed.data);
    else await academic.createClassPost(accessToken, assignmentId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  return { ok: true, message: postId ? "Cambios guardados." : "Publicado." };
}

export async function deleteClassPostAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  await academic.deleteClassPost(accessToken, z.uuid().parse(formData.get("postId")));
  refresh(assignmentId);
}

/** Subir o bajar un tema en la lista. */
export async function moveTopicAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const ids = z.array(z.uuid()).parse(String(formData.get("order") ?? "").split(","));
  await academic.orderClassTopics(accessToken, assignmentId, ids);
  refresh(assignmentId);
}

export async function addClassLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const postId = z.uuid().parse(formData.get("postId"));
  const values = formValues(formData, ["title", "url"]);
  const parsed = classLinkInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.addClassLink(accessToken, postId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  return { ok: true };
}

export async function deleteClassMaterialAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  await academic.deleteClassMaterial(accessToken, z.uuid().parse(formData.get("materialId")));
  refresh(assignmentId);
}

// ───────────────────────────── Tareas ─────────────────────────────

const TASK_FIELDS = [
  "title",
  "instructions",
  "dueDate",
  "dueTime",
  "points",
  "periodId",
  "publish",
  "publishDate",
  "publishTime",
] as const;

/** Publicar una tarea nueva o corregir una (si viene taskId). */
export async function saveTaskAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const taskId = String(formData.get("taskId") ?? "");
  const values = formValues(formData, TASK_FIELDS);
  const allowLate = formData.get("allowLate") === "on";
  const parsed = classTaskInputSchema.safeParse({ ...values, allowLate });
  if (!parsed.success)
    return { ...fromZodError(parsed.error), values: { ...values, allowLate: allowLate ? "on" : "" } };
  let created: string | null = null;
  try {
    if (taskId) await academic.updateClassTask(accessToken, z.uuid().parse(taskId), parsed.data);
    else created = (await academic.createClassTask(accessToken, assignmentId, parsed.data)).id;
  } catch (err) {
    return { ...fromServiceError(err), values: { ...values, allowLate: allowLate ? "on" : "" } };
  }
  refresh(assignmentId);
  if (created) redirect(`/panel/aula/${assignmentId}/tareas/${created}`);
  revalidatePath(`/panel/aula/${assignmentId}/tareas/${taskId}`);
  return { ok: true, message: "Cambios guardados." };
}

export async function deleteTaskAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  await academic.deleteClassTask(accessToken, z.uuid().parse(formData.get("taskId")));
  refresh(assignmentId);
  redirect(`/panel/aula/${assignmentId}`);
}

export interface GradeState extends FormState {
  savedAt?: number;
}

/** Calificar la entrega de un alumno (o ponerle nota aunque haya entregado en papel). */
export async function gradeTaskAction(_prev: GradeState, formData: FormData): Promise<GradeState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const taskId = z.uuid().parse(formData.get("taskId"));
  const studentId = z.uuid().parse(formData.get("studentId"));
  const values = formValues(formData, ["points", "feedback"]);
  const parsed = taskGradeInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.gradeTask(accessToken, taskId, studentId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  revalidatePath(`/panel/aula/${assignmentId}/tareas/${taskId}`);
  return { ok: true, message: "Guardada.", savedAt: Date.now() };
}

/** Lo que vuelve al entregar: el estado del formulario y, al entregar de verdad, lo del festejo. */
export type SubmissionState = FormState & {
  turnedIn?: {
    submittedAt: string | null;
    late: boolean;
    /** La racha de tareas a tiempo después de esta (solo con la cuenta del alumno). */
    streak: number | null;
    best: number | null;
    /** El logro «Puntual» si esta entrega lo completó. */
    badge: StudentAchievementDto | null;
    /** Para que el festejo salga cada vez que entrega, aunque sea la misma tarea. */
    at: number;
  };
};

/** El alumno (o su familia): guardar sin entregar, entregar o anular la entrega para corregirla. */
export async function saveSubmissionAction(
  _prev: SubmissionState,
  formData: FormData,
): Promise<SubmissionState> {
  const { accessToken, user } = await requireRole("estudiante", "padre");
  const assignmentId = classId(formData);
  const taskId = z.uuid().parse(formData.get("taskId"));
  const alumno = String(formData.get("alumno") ?? "") || undefined;
  const intent = String(formData.get("intent") ?? "guardar");
  const values = formValues(formData, ["text"]);
  const parsed = taskSubmissionInputSchema.safeParse({ text: values.text, turnIn: intent === "entregar" });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  let saved: TaskSubmissionDto;
  try {
    saved = await academic.saveSubmission(accessToken, taskId, parsed.data, alumno);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  revalidatePath(`/panel/aula/${assignmentId}/tareas/${taskId}`);
  if (intent === "entregar") {
    // La racha es del alumno con su cuenta: a la familia que entrega por él solo se le festeja la entrega.
    const progress =
      user.role === "estudiante" ? await academic.studentProgress(accessToken).catch(() => null) : null;
    const streak = progress?.onTimeStreak ?? null;
    return {
      ok: true,
      message: "¡Entregada! Tu maestro ya la puede ver.",
      turnedIn: {
        submittedAt: saved.submittedAt,
        late: saved.late,
        streak,
        best: progress?.bestStreak ?? null,
        // «Puntual» se gana al llegar a 3 seguidas: esta entrega es la que lo completó.
        badge: streak === 3 ? (progress?.achievements.find((a) => a.key === "puntual") ?? null) : null,
        at: Date.now(),
      },
    };
  }
  return {
    ok: true,
    message:
      intent === "anular"
        ? "Anulaste la entrega: corrígela y vuelve a entregarla."
        : "Guardada (todavía no la entregas).",
  };
}

/** Quitar un archivo: el maestro, los de la tarea; el alumno, los de su entrega sin entregar. */
export async function deleteTaskFileAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("docente", "admin", "coordinador", "estudiante", "padre");
  const assignmentId = classId(formData);
  const taskId = z.uuid().parse(formData.get("taskId"));
  await academic.deleteTaskFile(accessToken, z.uuid().parse(formData.get("fileId")));
  revalidatePath(`/panel/aula/${assignmentId}/tareas/${taskId}`);
}

// ───────────────────────────── Exámenes ─────────────────────────────

const QUIZ_FIELDS = [
  "title",
  "instructions",
  "opensDate",
  "opensTime",
  "closesDate",
  "closesTime",
  "timeLimitMinutes",
  "points",
  "periodId",
] as const;
const quizPath = (assignmentId: string, quizId: string) =>
  `/panel/aula/${assignmentId}/examenes/${quizId}` as const;

/** Crear un examen (queda en borrador para agregarle preguntas) o corregir sus datos. */
export async function saveQuizAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const quizId = String(formData.get("quizId") ?? "");
  const values = formValues(formData, QUIZ_FIELDS);
  const shuffle = formData.get("shuffle") === "on";
  const parsed = classQuizInputSchema.safeParse({ ...values, shuffle });
  const keep = { ...values, shuffle: shuffle ? "on" : "" };
  if (!parsed.success) return { ...fromZodError(parsed.error), values: keep };
  let created: string | null = null;
  try {
    if (quizId) await academic.updateQuiz(accessToken, z.uuid().parse(quizId), parsed.data);
    else created = (await academic.createQuiz(accessToken, assignmentId, parsed.data)).id;
  } catch (err) {
    return { ...fromServiceError(err), values: keep };
  }
  refresh(assignmentId);
  if (created) redirect(quizPath(assignmentId, created));
  revalidatePath(quizPath(assignmentId, quizId));
  return { ok: true, message: "Cambios guardados." };
}

export async function deleteQuizAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  await academic.deleteQuiz(accessToken, z.uuid().parse(formData.get("quizId")));
  refresh(assignmentId);
  redirect(`/panel/aula/${assignmentId}`);
}

export async function publishQuizAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const quizId = z.uuid().parse(formData.get("quizId"));
  const published = formData.get("published") === "1";
  try {
    await academic.publishQuiz(accessToken, quizId, published);
  } catch (err) {
    return fromServiceError(err);
  }
  refresh(assignmentId);
  revalidatePath(quizPath(assignmentId, quizId));
  return { ok: true, message: published ? "Publicado: los alumnos ya lo ven." : "Volvió a borrador." };
}

/** Agregar o corregir una pregunta. Las opciones llegan como option0…option7 y la correcta como `correct`. */
export async function saveQuestionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const quizId = z.uuid().parse(formData.get("quizId"));
  const questionId = String(formData.get("questionId") ?? "");
  const values = formValues(formData, [
    "kind",
    "prompt",
    "points",
    "correct",
    "guide",
    ...Array.from({ length: 8 }, (_, i) => `option${i}`),
  ]);
  const kind = values.kind;
  const correctRaw = values.correct ?? "";
  const correct =
    kind === "vf"
      ? correctRaw === "true"
        ? true
        : correctRaw === "false"
          ? false
          : null
      : kind === "opcion" && correctRaw !== ""
        ? Number(correctRaw)
        : null;
  // Las opciones vacías se quitan; la correcta se vuelve a contar entre las que quedan.
  const raw = Array.from({ length: 8 }, (_, i) => (values[`option${i}`] ?? "").trim());
  const options = raw.filter((o) => o.length > 0);
  const correctIndex =
    kind === "opcion" && typeof correct === "number" && raw[correct]
      ? raw.slice(0, correct).filter((o) => o.length > 0).length
      : correct;
  const parsed = quizQuestionInputSchema.safeParse({
    kind,
    prompt: values.prompt,
    points: values.points,
    guide: values.guide,
    options,
    correct:
      kind === "opcion" ? (typeof correct === "number" && raw[correct] ? correctIndex : null) : correct,
  });
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    if (questionId) await academic.updateQuizQuestion(accessToken, z.uuid().parse(questionId), parsed.data);
    else await academic.addQuizQuestion(accessToken, quizId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  revalidatePath(quizPath(assignmentId, quizId));
  refresh(assignmentId);
  return { ok: true, message: questionId ? "Pregunta guardada." : "Pregunta agregada." };
}

export interface AiQuestionsState extends FormState {
  /** Las preguntas que propuso el asistente (todavía no están en el examen). */
  questions?: QuizAiQuestionDto[];
  /** Cambia con cada pedido, para volver a marcar todas las nuevas. */
  stamp?: number;
  remainingToday?: number;
}

/** Pide preguntas al asistente. No guarda nada: el maestro elige cuáles agregar. */
export async function aiQuestionsAction(
  quizId: string,
  _prev: AiQuestionsState,
  formData: FormData,
): Promise<AiQuestionsState> {
  const { accessToken } = await editor();
  const values = formValues(formData, [
    "topic",
    "notes",
    "opcion",
    "vf",
    "abierta",
    "closedPoints",
    "openPoints",
  ]);
  const parsed = quizAiQuestionsInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    const { questions, remainingToday } = await academic.aiQuizQuestions(
      accessToken,
      z.uuid().parse(quizId),
      parsed.data,
    );
    return { ok: true, questions, remainingToday, stamp: Date.now(), values };
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
}

/** Agrega al examen las preguntas propuestas que el maestro eligió. */
export async function addAiQuestionsAction(
  assignmentId: string,
  quizId: string,
  questions: QuizAiQuestionDto[],
): Promise<FormState> {
  const { accessToken } = await editor();
  const parsed = z.array(quizQuestionInputSchema).safeParse(questions);
  if (!parsed.success) return { error: "Alguna pregunta quedó incompleta. Pide otras o agrégalas a mano." };
  try {
    await academic.addQuizQuestions(accessToken, z.uuid().parse(quizId), parsed.data);
  } catch (err) {
    return fromServiceError(err);
  }
  revalidatePath(quizPath(z.uuid().parse(assignmentId), quizId));
  refresh(assignmentId);
  const n = questions.length;
  return { ok: true, message: n === 1 ? "Pregunta agregada." : `${n} preguntas agregadas.` };
}

/** Sugerencias del asistente para las respuestas abiertas de un alumno (no guarda nada). */
export async function aiReviewAction(
  quizId: string,
  studentId: string,
): Promise<{ ok: boolean; error?: string; suggestions?: QuizAiSuggestionDto[]; remainingToday?: number }> {
  const { accessToken } = await editor();
  try {
    const result = await academic.aiReviewQuiz(
      accessToken,
      z.uuid().parse(quizId),
      z.uuid().parse(studentId),
    );
    return { ok: true, ...result };
  } catch (err) {
    return { ok: false, error: fromServiceError(err).error };
  }
}

export async function deleteQuestionAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const quizId = z.uuid().parse(formData.get("quizId"));
  await academic.deleteQuizQuestion(accessToken, z.uuid().parse(formData.get("questionId")));
  revalidatePath(quizPath(assignmentId, quizId));
}

/** Puntos de las respuestas abiertas de un alumno (campos q-<id de la pregunta>). */
export async function reviewQuizAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const quizId = z.uuid().parse(formData.get("quizId"));
  const studentId = z.uuid().parse(formData.get("studentId"));
  const points: Record<string, number> = {};
  const comments: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") continue;
    if (key.startsWith("c-")) {
      comments[key.slice(2)] = value.trim();
      continue;
    }
    if (!key.startsWith("q-") || value.trim() === "") continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return { error: "Escribe puntos válidos" };
    points[key.slice(2)] = n;
  }
  const feedback = String(formData.get("feedback") ?? "").trim();
  try {
    await academic.reviewQuiz(accessToken, quizId, studentId, { points, comments, feedback });
  } catch (err) {
    return fromServiceError(err);
  }
  revalidatePath(quizPath(assignmentId, quizId));
  refresh(assignmentId);
  return { ok: true, message: "Revisión guardada." };
}

export async function startQuizAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("estudiante", "padre");
  const assignmentId = classId(formData);
  const quizId = z.uuid().parse(formData.get("quizId"));
  const alumno = String(formData.get("alumno") ?? "") || undefined;
  await academic.startQuiz(accessToken, quizId, alumno);
  revalidatePath(quizPath(assignmentId, quizId));
  const target = quizPath(assignmentId, quizId);
  redirect(alumno ? (`${target}?alumno=${alumno}` as typeof target) : target);
}

/** Guardar respuestas mientras resuelve (y entregar con finish). Lo llama el examen en pantalla. */
export async function saveQuizAnswersAction(input: {
  assignmentId: string;
  quizId: string;
  alumno: string | null;
  answers: Record<string, number | boolean | string>;
  finish: boolean;
}): Promise<{ ok: boolean; error?: string; attempt?: QuizAttemptDto }> {
  const { accessToken } = await requireRole("estudiante", "padre");
  const assignmentId = z.uuid().parse(input.assignmentId);
  const quizId = z.uuid().parse(input.quizId);
  try {
    const attempt = await academic.saveQuizAnswers(
      accessToken,
      quizId,
      { answers: input.answers, finish: input.finish },
      input.alumno ?? undefined,
    );
    if (input.finish) {
      revalidatePath(quizPath(assignmentId, quizId));
      refresh(assignmentId);
    }
    return { ok: true, attempt };
  } catch (err) {
    return { ok: false, error: fromServiceError(err).error };
  }
}

// ── Chat de la clase ──
const chatter = () => requireRole("docente", "admin", "coordinador", "secretaria", "estudiante");

/** Mandar un mensaje al chat de la clase. */
export async function sendClassChatAction(assignmentId: string, body: string): Promise<FormState> {
  const { accessToken } = await chatter();
  try {
    await academic.sendClassChat(accessToken, z.uuid().parse(assignmentId), body);
    return { ok: true };
  } catch (err) {
    return fromServiceError(err);
  }
}

/** Borrar un mensaje (el propio, o cualquiera si modera). */
export async function deleteClassChatAction(messageId: string): Promise<FormState> {
  const { accessToken } = await chatter();
  try {
    await academic.deleteClassChat(accessToken, z.uuid().parse(messageId));
    return { ok: true };
  } catch (err) {
    return fromServiceError(err);
  }
}

/** Abrir o cerrar el chat de la clase. */
export async function setClassChatAction(assignmentId: string, enabled: boolean): Promise<FormState> {
  const { accessToken } = await chatter();
  try {
    await academic.setClassChat(accessToken, z.uuid().parse(assignmentId), enabled);
  } catch (err) {
    return fromServiceError(err);
  }
  refresh(assignmentId);
  return { ok: true };
}

// ───────────────────────────── Foro de discusión ─────────────────────────────

const forumPath = (assignmentId: string, discussionId: string) =>
  `/panel/aula/${assignmentId}/foro/${discussionId}` as const;
const DISCUSSION_FIELDS = [
  "title",
  "body",
  "dueDate",
  "dueTime",
  "points",
  "periodId",
  "gradingGuide",
] as const;

/** Abrir una discusión nueva (el maestro) o corregirla (si viene discussionId). */
export async function saveDiscussionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const discussionId = String(formData.get("discussionId") ?? "");
  const values = formValues(formData, DISCUSSION_FIELDS);
  const replyFirst = formData.get("replyFirst") === "on";
  const keep = { ...values, replyFirst: replyFirst ? "on" : "" };
  const parsed = classDiscussionInputSchema.safeParse({ ...values, replyFirst });
  if (!parsed.success) return { ...fromZodError(parsed.error), values: keep };
  let created: string | null = null;
  try {
    if (discussionId) await academic.updateDiscussion(accessToken, z.uuid().parse(discussionId), parsed.data);
    else created = (await academic.createDiscussion(accessToken, assignmentId, parsed.data)).id;
  } catch (err) {
    return { ...fromServiceError(err), values: keep };
  }
  refresh(assignmentId);
  if (created) redirect(forumPath(assignmentId, created));
  revalidatePath(forumPath(assignmentId, discussionId));
  return { ok: true, message: "Cambios guardados." };
}

export async function deleteDiscussionAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  await academic.deleteDiscussion(accessToken, z.uuid().parse(formData.get("discussionId")));
  refresh(assignmentId);
  redirect(`/panel/aula/${assignmentId}`);
}

/** Fijar arriba / quitar de arriba, cerrar / reabrir. */
export async function setDiscussionStatusAction(formData: FormData): Promise<void> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const discussionId = z.uuid().parse(formData.get("discussionId"));
  const flag = (name: string) => {
    const value = formData.get(name);
    return value === null ? undefined : value === "true";
  };
  await academic.setDiscussionStatus(accessToken, discussionId, {
    pinned: flag("pinned"),
    closed: flag("closed"),
  });
  refresh(assignmentId);
  revalidatePath(forumPath(assignmentId, discussionId));
}

export interface ReplyState extends FormState {
  /** Cambia con cada respuesta publicada: el formulario se limpia. */
  sentAt?: number;
}

/** Responder la discusión o a una respuesta (el maestro o un alumno de la sección). */
export async function replyDiscussionAction(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const { accessToken } = await requireRole("docente", "admin", "coordinador", "estudiante");
  const assignmentId = classId(formData);
  const discussionId = z.uuid().parse(formData.get("discussionId"));
  const values = formValues(formData, ["body", "parentId"]);
  const parsed = discussionReplyInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.replyDiscussion(accessToken, discussionId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  revalidatePath(forumPath(assignmentId, discussionId));
  return { ok: true, sentAt: Date.now() };
}

/** Borrar una respuesta: la propia, o cualquiera si modera. */
export async function deleteDiscussionReplyAction(formData: FormData): Promise<void> {
  const { accessToken } = await requireRole("docente", "admin", "coordinador", "estudiante");
  const assignmentId = classId(formData);
  const discussionId = z.uuid().parse(formData.get("discussionId"));
  await academic.deleteDiscussionReply(accessToken, z.uuid().parse(formData.get("replyId")));
  refresh(assignmentId);
  revalidatePath(forumPath(assignmentId, discussionId));
}

/** Calificar la participación de un alumno: la nota va a la libreta. */
export async function gradeDiscussionAction(_prev: GradeState, formData: FormData): Promise<GradeState> {
  const { accessToken } = await editor();
  const assignmentId = classId(formData);
  const discussionId = z.uuid().parse(formData.get("discussionId"));
  const studentId = z.uuid().parse(formData.get("studentId"));
  const values = formValues(formData, ["points", "feedback"]);
  const parsed = discussionGradeInputSchema.safeParse(values);
  if (!parsed.success) return { ...fromZodError(parsed.error), values };
  try {
    await academic.gradeDiscussion(accessToken, discussionId, studentId, parsed.data);
  } catch (err) {
    return { ...fromServiceError(err), values };
  }
  refresh(assignmentId);
  revalidatePath(forumPath(assignmentId, discussionId));
  return { ok: true, message: "Guardada.", savedAt: Date.now() };
}

/** Notas y comentarios que sugiere la IA para los que participaron y no tienen nota (no guarda nada). */
export async function suggestDiscussionGradesAction(
  discussionId: string,
): Promise<{ ok: true; result: DiscussionAiGradesDto } | { ok: false; error: string }> {
  const { accessToken } = await editor();
  try {
    return { ok: true, result: await academic.discussionAiGrades(accessToken, z.uuid().parse(discussionId)) };
  } catch (err) {
    return { ok: false, error: fromServiceError(err).error ?? "La IA no respondió. Intenta de nuevo." };
  }
}

/** Guarda de una vez las notas que el maestro revisó (las que sugirió la IA, cambiadas o no). */
export async function saveDiscussionGradesAction(
  assignmentId: string,
  discussionId: string,
  grades: Array<{ studentId: string; points: number; feedback: string }>,
): Promise<{ ok: true; saved: number } | { ok: false; error: string }> {
  const { accessToken } = await editor();
  const parsed = discussionGradesInputSchema.safeParse({
    grades: grades.map((g) => ({ ...g, feedback: g.feedback.trim() || undefined })),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revisa las notas" };
  const classIdValue = z.uuid().parse(assignmentId);
  const id = z.uuid().parse(discussionId);
  try {
    const { saved } = await academic.saveDiscussionGrades(accessToken, id, parsed.data);
    refresh(classIdValue);
    revalidatePath(forumPath(classIdValue, id));
    return { ok: true, saved };
  } catch (err) {
    return { ok: false, error: fromServiceError(err).error ?? "No se pudieron guardar. Intenta de nuevo." };
  }
}
