import { randomUUID } from "node:crypto";
import type {
  AssignmentDto,
  ClassQuizDto,
  ClassTaskDto,
  StudentAccessDto,
  StudentDetailDto,
  StudentProgressDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { streaks } from "../src/lib/student-progress";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

let ctx: AcademicTestContext;
let director: TestUser;
let ana: TestUser;
let math: AssignmentDto;
let luisUser: TestUser;
let sofiaUser: TestUser;
const schoolId = randomUUID();
const tasks: Record<string, ClassTaskDto> = {};
let quiz: ClassQuizDto;

const newTask = async (key: string, title: string, dueDate: string, extra: Record<string, unknown> = {}) => {
  const res = await ctx.call<ClassTaskDto>(ana, "POST", `/classes/${math.id}/tasks`, {
    title,
    dueDate,
    dueTime: "18:00",
    allowLate: true,
    ...extra,
  });
  expect(res.status).toBe(201);
  tasks[key] = res.body;
};
const turnIn = (who: TestUser, key: string) =>
  ctx.call(who, "PUT", `/class-tasks/${tasks[key]?.id}/submission`, { text: "Mi tarea", turnIn: true });
const progress = async (who: TestUser) =>
  (await ctx.call<StudentProgressDto>(who, "GET", "/student/me/progress")).body;

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-11-09" });
  director = await ctx.user("admin", schoolId, "Directora");
  const secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  ana = await ctx.user("docente", schoolId, "Ana Maestra");
  const s = await ctx.seedStructure(director);
  math = (
    await ctx.call<AssignmentDto>(director, "POST", "/assignments", {
      sectionId: s.sectionA.id,
      subjectId: s.subject.id,
      teacherUserId: ana.id,
    })
  ).body;
  const account = async (firstNames: string, nationalId: string) => {
    const st = (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        nationalId,
        guardians: [guardian()],
        sectionId: s.sectionA.id,
      })
    ).body;
    const access = await ctx.call<StudentAccessDto>(
      secretary,
      "POST",
      `/students/${st.id}/student-access`,
      {},
    );
    return ctx.user("estudiante", schoolId, `${firstNames} López`, access.body.userId);
  };
  luisUser = await account("Luis", "0801201105555");
  sofiaUser = await account("Sofía", "0801201106666");

  await newTask("vieja", "Tarea de enero", "2020-01-10");
  await newTask("lunes", "Problemas con decimales", "2030-01-15");
  await newTask("martes", "Mapa conceptual", "2030-01-20");
  await newTask("jueves", "Lectura del capítulo 3", "2030-01-25");
  await newTask("borrador", "Todavía sin publicar", "2030-01-12", { publish: "borrador" });
  quiz = (
    await ctx.call<ClassQuizDto>(ana, "POST", `/classes/${math.id}/quizzes`, {
      title: "Examen corto de decimales",
      opensDate: "2020-01-01",
      opensTime: "00:00",
      closesDate: "2030-02-01",
      closesTime: "23:59",
    })
  ).body;
  await ctx.call(ana, "POST", `/class-quizzes/${quiz.id}/questions`, {
    kind: "vf",
    prompt: "¿0.5 es la mitad?",
    correct: true,
    points: 1,
  });
  await ctx.call(ana, "POST", `/class-quizzes/${quiz.id}/publish`, { published: true });
});
afterAll(() => ctx.close());

describe("la racha de tareas a tiempo", () => {
  it("cuenta desde la más reciente hacia atrás y guarda la mejor", () => {
    expect(streaks([])).toEqual({ current: 0, best: 0 });
    expect(streaks(["a-tiempo", "a-tiempo", "fallo", "a-tiempo"])).toEqual({ current: 1, best: 2 });
    expect(streaks(["fallo", "a-tiempo", "a-tiempo", "a-tiempo"])).toEqual({ current: 3, best: 3 });
  });
});

describe("el avance del alumno", () => {
  it("sin entregar nada: lo próximo empieza por la vencida que aún recibe, y la racha está en cero", async () => {
    const p = await progress(sofiaUser);
    expect(p.upcoming.map((u) => [u.kind, u.title])).toEqual([
      ["tarea", "Tarea de enero"],
      ["tarea", "Problemas con decimales"],
      ["tarea", "Mapa conceptual"],
      ["tarea", "Lectura del capítulo 3"],
      ["examen", "Examen corto de decimales"],
    ]);
    expect(p.upcoming[0]).toMatchObject({ subjectName: "Matemáticas", started: false, opensAt: null });
    expect(p).toMatchObject({ onTimeStreak: 0, bestStreak: 0, achievements: [] });
  });

  it("la entregada tarde rompe la racha; las de a tiempo la suben y salen de lo próximo", async () => {
    expect((await turnIn(luisUser, "vieja")).status).toBe(200);
    expect((await turnIn(luisUser, "lunes")).status).toBe(200);
    expect((await turnIn(luisUser, "martes")).status).toBe(200);
    const p = await progress(luisUser);
    expect(p.upcoming.map((u) => u.title)).toEqual(["Lectura del capítulo 3", "Examen corto de decimales"]);
    expect(p).toMatchObject({ onTimeStreak: 2, bestStreak: 2 });
    expect(p.achievements.map((a) => a.key)).not.toContain("puntual");
  });

  it("con tres seguidas a tiempo gana el logro «Puntual»", async () => {
    await turnIn(luisUser, "jueves");
    const p = await progress(luisUser);
    expect(p).toMatchObject({ onTimeStreak: 3, bestStreak: 3 });
    expect(p.achievements.find((a) => a.key === "puntual")).toMatchObject({ count: 3 });
    expect(p.upcoming.map((u) => u.kind)).toEqual(["examen"]);
  });

  it("el examen empezado se marca; entregado sale de lo próximo", async () => {
    expect((await ctx.call(luisUser, "POST", `/class-quizzes/${quiz.id}/start`)).status).toBeLessThan(300);
    expect((await progress(luisUser)).upcoming[0]).toMatchObject({ kind: "examen", started: true });
    const questions = await ctx.call<{ questions: Array<{ id: string }> }>(
      luisUser,
      "GET",
      `/class-quizzes/${quiz.id}`,
    );
    const answers = Object.fromEntries((questions.body.questions ?? []).map((q) => [q.id, true]));
    const done = await ctx.call(luisUser, "PUT", `/class-quizzes/${quiz.id}/answers`, {
      answers,
      finish: true,
    });
    expect(done.status).toBe(200);
    expect((await progress(luisUser)).upcoming).toEqual([]);
  });

  it("solo para el alumno", async () => {
    expect((await ctx.call(ana, "GET", "/student/me/progress")).status).toBe(403);
  });
});
