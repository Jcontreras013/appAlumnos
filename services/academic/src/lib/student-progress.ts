import type {
  FamilyChildDto,
  StudentAchievementDto,
  StudentProgressDto,
  StudentUpcomingDto,
} from "@escolar/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { classQuizzes, classTasks, quizAttempts, taskSubmissions } from "../db/schema";
import { taskVisibility } from "./tasks";

/** Cuántas cosas de «Lo próximo» se devuelven (la primera va en grande en el inicio). */
const UPCOMING_LIMIT = 5;
/** Desde cuántas tareas seguidas a tiempo cuenta el logro «Puntual». */
const STREAK_GOAL = 3;
/** Cuántos puntos tiene que subir una materia de un parcial al siguiente para el logro. */
const RISE_GOAL = 5;

/** Una tarea ya resuelta en la racha: a tiempo, tarde o sin entregar (las que siguen abiertas no cuentan). */
type Outcome = "a-tiempo" | "fallo";

/**
 * Las rachas a partir de las tareas en orden de entrega (de la más antigua a la más reciente): la actual
 * (desde la más reciente hacia atrás) y la mejor del año.
 */
export function streaks(outcomes: Outcome[]): { current: number; best: number } {
  let best = 0;
  let run = 0;
  for (const o of outcomes) {
    run = o === "a-tiempo" ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best };
}

/**
 * Lo que el alumno ve en su inicio además de sus notas: lo próximo que vence (tareas sin entregar y
 * exámenes sin presentar), cuántas tareas seguidas entregó a tiempo y los logros que ya ganó. Todo sale
 * de lo que ya está guardado: no hay nada que el maestro tenga que marcar.
 */
export async function studentProgress(
  db: DbOrTx,
  schoolId: string,
  studentId: string,
  child: FamilyChildDto,
  now: Date,
): Promise<StudentProgressDto> {
  const subjectOf = new Map(child.subjects.map((s) => [s.assignmentId, s.subjectName]));
  const assignmentIds = [...subjectOf.keys()];
  const [tasks, quizzes] = assignmentIds.length
    ? await Promise.all([
        db
          .select({ task: classTasks, submission: taskSubmissions })
          .from(classTasks)
          .leftJoin(
            taskSubmissions,
            and(eq(taskSubmissions.taskId, classTasks.id), eq(taskSubmissions.studentId, studentId)),
          )
          .where(and(eq(classTasks.schoolId, schoolId), inArray(classTasks.assignmentId, assignmentIds))),
        db
          .select({ quiz: classQuizzes, attempt: quizAttempts })
          .from(classQuizzes)
          .leftJoin(
            quizAttempts,
            and(eq(quizAttempts.quizId, classQuizzes.id), eq(quizAttempts.studentId, studentId)),
          )
          .where(
            and(
              eq(classQuizzes.schoolId, schoolId),
              eq(classQuizzes.published, true),
              inArray(classQuizzes.assignmentId, assignmentIds),
            ),
          ),
      ])
    : [[], []];

  // Los borradores y las programadas todavía no existen para el alumno.
  const visible = tasks.filter((t) => taskVisibility(t.task, now) === "publicada");

  const upcoming: StudentUpcomingDto[] = [];
  for (const { task, submission } of visible) {
    if (submission?.submittedAt || submission?.gradedAt) continue;
    // Vencida: solo si todavía la recibe tarde no se le pierde de vista (y va primero, por la fecha).
    if (task.dueAt < now && !task.allowLate) continue;
    upcoming.push({
      kind: "tarea",
      id: task.id,
      assignmentId: task.assignmentId,
      subjectName: subjectOf.get(task.assignmentId) ?? "",
      title: task.title,
      dueAt: task.dueAt.toISOString(),
      opensAt: null,
      // Guardada sin entregar (con texto o archivos).
      started: Boolean(submission),
    });
  }
  for (const { quiz, attempt } of quizzes) {
    if (attempt?.submittedAt || quiz.closesAt < now) continue;
    upcoming.push({
      kind: "examen",
      id: quiz.id,
      assignmentId: quiz.assignmentId,
      subjectName: subjectOf.get(quiz.assignmentId) ?? "",
      title: quiz.title,
      dueAt: quiz.closesAt.toISOString(),
      opensAt: quiz.opensAt > now ? quiz.opensAt.toISOString() : null,
      started: Boolean(attempt),
    });
  }
  // Un examen que no ha abierto se ordena por cuándo abre: es lo que tiene que esperar.
  const when = (u: StudentUpcomingDto) => Date.parse(u.opensAt ?? u.dueAt);
  upcoming.sort((a, b) => when(a) - when(b));

  // La racha: cada tarea que ya venció o que ya entregó, en orden de entrega. La que se calificó sin
  // entrega en línea (en papel) no la rompe ni la suma.
  const outcomes: Outcome[] = visible
    .filter(({ task, submission }) => submission?.submittedAt || task.dueAt < now)
    .filter(({ submission }) => submission?.submittedAt || !submission?.gradedAt)
    .sort((a, b) => a.task.dueAt.getTime() - b.task.dueAt.getTime())
    .map(({ submission }) => (submission?.submittedAt && !submission.late ? "a-tiempo" : "fallo"));
  const { current, best } = streaks(outcomes);

  return {
    upcoming: upcoming.slice(0, UPCOMING_LIMIT),
    onTimeStreak: current,
    bestStreak: best,
    achievements: achievementsOf(child, current),
  };
}

/** Los logros que ya ganó, en el orden en que se muestran. */
export function achievementsOf(child: FamilyChildDto, streak: number): StudentAchievementDto[] {
  const earned: StudentAchievementDto[] = [];
  if (streak >= STREAK_GOAL) earned.push({ key: "puntual", count: streak, subject: null, period: null });

  const a = child.attendance;
  if (a.recordedDays30d >= 5 && a.absences30d === 0 && a.tardies30d === 0)
    earned.push({ key: "asistencia", count: null, subject: null, period: null });

  const index = child.period ? child.periods.findIndex((p) => p.id === child.period?.id) : -1;
  const current = index >= 0 ? child.periods[index] : undefined;
  const previous = index > 0 ? child.periods[index - 1] : undefined;
  if (current && previous) {
    let rise: { subject: string; points: number } | null = null;
    for (const s of child.subjects) {
      const before = s.grades[previous.id]?.grade;
      const now = s.grades[current.id]?.grade ?? s.grades[current.id]?.projected;
      if (before == null || now == null) continue;
      const points = Math.round(now - before);
      if (points >= RISE_GOAL && (!rise || points > rise.points)) rise = { subject: s.subjectName, points };
    }
    if (rise)
      earned.push({ key: "subiste", count: rise.points, subject: rise.subject, period: previous.name });
  }

  if (current) {
    const marks = child.subjects
      .map((s) => s.grades[current.id]?.grade ?? s.grades[current.id]?.projected)
      .filter((g): g is number => g != null);
    if (marks.length >= 3 && marks.every((g) => g >= child.passingGrade))
      earned.push({ key: "aprobado", count: null, subject: null, period: current.name });
  }
  return earned;
}
