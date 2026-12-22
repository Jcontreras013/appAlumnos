import { randomUUID } from "node:crypto";
import type {
  AssignmentDto,
  AuditEventDto,
  ClassDiscussionDetailDto,
  ClassDiscussionDto,
  ClassroomDto,
  DiscussionParticipantDto,
  DiscussionReplyDto,
  GradebookDto,
  GradingPeriodDto,
  PortalAccessDto,
  StudentAccessDto,
  StudentDetailDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let ana: TestUser;
let math1A: AssignmentDto;
let luis: StudentDetailDto;
let sofia: StudentDetailDto;
let luisUser: TestUser;
let sofiaUser: TestUser;
let pedroUser: TestUser; // otra sección
let mother: TestUser;
let periods: GradingPeriodDto[];
const schoolId = randomUUID();
const TODAY = "2026-11-09";

beforeAll(async () => {
  ctx = await setupAcademic({ today: TODAY });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  ana = await ctx.user("docente", schoolId, "Ana Maestra");
  const beto = await ctx.user("docente", schoolId, "Beto Maestro");
  const s = await ctx.seedStructure(director);
  math1A = (
    await ctx.call<AssignmentDto>(director, "POST", "/assignments", {
      sectionId: s.sectionA.id,
      subjectId: s.subject.id,
      teacherUserId: ana.id,
    })
  ).body;
  await ctx.call(director, "POST", "/assignments", {
    sectionId: s.sectionB.id,
    subjectId: s.subject.id,
    teacherUserId: beto.id,
  });
  const create = async (firstNames: string, sectionId: string, nationalId: string, mom?: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        nationalId,
        guardians: [guardian(mom ? { nationalId: mom } : {})],
        sectionId,
      })
    ).body;
  luis = await create("Luis", s.sectionA.id, "0801201105555", "0801198501234");
  sofia = await create("Sofía", s.sectionA.id, "0801201106666");
  const pedro = await create("Pedro", s.sectionB.id, "0801201107777");
  const account = async (st: StudentDetailDto, name: string) =>
    ctx.user(
      "estudiante",
      schoolId,
      name,
      (await ctx.call<StudentAccessDto>(secretary, "POST", `/students/${st.id}/student-access`, {})).body
        .userId,
    );
  luisUser = await account(luis, "Luis López");
  sofiaUser = await account(sofia, "Sofía López");
  pedroUser = await account(pedro, "Pedro López");
  const mom = (
    await ctx.call<PortalAccessDto>(
      secretary,
      "POST",
      `/guardians/${luis.guardians[0]?.id}/portal-access`,
      {},
    )
  ).body;
  mother = await ctx.user("padre", schoolId, "María López", mom.userId);
  periods = (await ctx.call<{ periods: GradingPeriodDto[] }>(director, "GET", "/periods")).body.periods;
});
afterAll(() => ctx.close());

const detail = (who: TestUser, id: string) =>
  ctx.call<ClassDiscussionDetailDto>(who, "GET", `/class-discussions/${id}`);
const replyTo = (who: TestUser, id: string, body: string, parentId?: string) =>
  ctx.call<DiscussionReplyDto>(who, "POST", `/class-discussions/${id}/replies`, { body, parentId });

describe("foro de discusión", () => {
  let debate: ClassDiscussionDto;
  let luisReply: DiscussionReplyDto;
  let sofiaReply: DiscussionReplyDto;

  it("la maestra abre una discusión de 10 puntos: va a la libreta y avisa a los alumnos", async () => {
    const iv = periods[3] as GradingPeriodDto;
    const before = ctx.notices.length;
    const res = await ctx.call<ClassDiscussionDto>(ana, "POST", `/classes/${math1A.id}/discussions`, {
      title: "¿Para qué sirven las fracciones?",
      body: "Escribe un ejemplo de tu casa donde uses fracciones.",
      dueDate: "2030-01-15",
      dueTime: "18:00",
      replyFirst: true,
      points: 10,
      periodId: iv.id,
    });
    expect(res.status).toBe(201);
    debate = res.body;
    expect(debate).toMatchObject({
      authorName: "Ana Maestra",
      replyFirst: true,
      closed: false,
      points: 10,
      periodName: iv.name,
      dueTime: "18:00",
      replyCount: 0,
      stats: { total: 2, participated: 0, graded: 0 },
    });
    const book = await ctx.call<GradebookDto>(ana, "GET", `/gradebook/${math1A.id}?periodId=${iv.id}`);
    expect(book.body.activities.map((a) => [a.name, a.maxPoints])).toEqual([
      ["¿Para qué sirven las fracciones?", 10],
    ]);
    expect(ctx.notices.slice(before)).toEqual([
      { kind: "foro_nuevo", userIds: expect.arrayContaining([luisUser.id, sofiaUser.id]) },
    ]);
    expect(ctx.notices.at(-1)?.userIds).toHaveLength(2);
  });

  it("solo el maestro abre discusiones; las familias y otras secciones no ven el foro", async () => {
    const input = { title: "Mi tema", body: "¿Qué opinan?" };
    expect((await ctx.call(luisUser, "POST", `/classes/${math1A.id}/discussions`, input)).status).toBe(403);
    expect((await ctx.call(director, "POST", `/classes/${math1A.id}/discussions`, input)).status).toBe(403);
    expect((await detail(mother, debate.id)).status).toBe(403);
    expect((await detail(pedroUser, debate.id)).status).toBe(404);
    const room = await ctx.call<ClassroomDto>(mother, "GET", `/classes/${math1A.id}`);
    expect(room.body.discussions).toEqual([]);
    // La secretaría lo puede leer, pero no escribe.
    expect((await detail(secretary, debate.id)).body).toMatchObject({ canReply: false, canModerate: false });
    expect((await replyTo(secretary, debate.id, "Hola")).status).toBe(403);
  });

  it("«responde primero»: Sofía no ve lo de Luis hasta que publica su respuesta", async () => {
    luisReply = (await replyTo(luisUser, debate.id, "Cuando partimos la pizza en 8 pedazos.")).body;
    expect(luisReply).toMatchObject({ authorRole: "alumno", authorName: "Luis López", mine: true });

    const locked = await detail(sofiaUser, debate.id);
    expect(locked.body).toMatchObject({ canReply: true, hiddenCount: 1, replies: [] });
    expect(locked.body.discussion.status).toBe("pendiente");
    // No le puede contestar a Luis sin haber respondido.
    expect((await replyTo(sofiaUser, debate.id, "Yo también", luisReply.id)).status).toBe(409);

    sofiaReply = (await replyTo(sofiaUser, debate.id, "Al medir la harina para un pastel: ½ taza.")).body;
    const open = await detail(sofiaUser, debate.id);
    expect(open.body.hiddenCount).toBe(0);
    expect(open.body.replies.map((r) => r.body)).toEqual([
      "Cuando partimos la pizza en 8 pedazos.",
      "Al medir la harina para un pastel: ½ taza.",
    ]);
    expect(open.body.discussion.status).toBe("participo");
  });

  it("las respuestas a una respuesta quedan en un solo nivel", async () => {
    const answer = await replyTo(sofiaUser, debate.id, "¡Buen ejemplo, Luis!", luisReply.id);
    expect(answer.status).toBe(201);
    expect(answer.body.parentId).toBe(luisReply.id);
    // Contestarle a la respuesta de Sofía la deja en el mismo hilo (bajo la de Luis).
    const teacher = await replyTo(ana, debate.id, "Exacto: cada pedazo es 1/8.", answer.body.id);
    expect(teacher.body).toMatchObject({ parentId: luisReply.id, authorRole: "maestro" });

    const view = await detail(ana, debate.id);
    expect(view.body.replies).toHaveLength(2);
    expect(view.body.replies[0]?.replies.map((r) => r.authorName)).toEqual(["Sofía López", "Ana Maestra"]);
    expect(view.body.discussion).toMatchObject({
      replyCount: 4,
      stats: { total: 2, participated: 2, graded: 0 },
    });
    expect(view.body.participants?.map((p) => [p.studentName, p.replies])).toEqual([
      ["Luis López", 1],
      ["Sofía López", 2],
    ]);
  });

  it("borrar: el alumno solo lo suyo; la maestra modera y queda en la bitácora", async () => {
    expect((await ctx.call(sofiaUser, "DELETE", `/discussion-replies/${luisReply.id}`)).status).toBe(403);
    expect((await ctx.call(ana, "DELETE", `/discussion-replies/${sofiaReply.id}`)).status).toBe(204);
    const view = await detail(sofiaUser, debate.id);
    expect(view.body.replies[1]).toMatchObject({ id: sofiaReply.id, body: null });
    // Sofía sigue contando como participante por su respuesta a Luis.
    expect(view.body.discussion.status).toBe("participo");
    const [last] = (await ctx.call<AuditEventDto[]>(director, "GET", "/audit?limite=1")).body;
    expect(last).toMatchObject({ action: "class_discussion.reply_deleted" });
    expect(JSON.stringify(last)).not.toContain("harina");
    // No se le puede contestar a una respuesta borrada.
    expect((await replyTo(luisUser, debate.id, "?", sofiaReply.id)).status).toBe(409);
  });

  it("la maestra califica la participación: la nota cae en la libreta y el alumno ve su comentario", async () => {
    const graded = await ctx.call<DiscussionParticipantDto>(
      ana,
      "PUT",
      `/class-discussions/${debate.id}/grades/${luis.id}`,
      { points: 9, feedback: "Muy buen ejemplo." },
    );
    expect(graded.body).toMatchObject({ points: 9, feedback: "Muy buen ejemplo.", replies: 1 });
    const tooHigh = await ctx.call(ana, "PUT", `/class-discussions/${debate.id}/grades/${sofia.id}`, {
      points: 11,
    });
    expect(tooHigh.status).toBe(400);
    expect(
      (await ctx.call(luisUser, "PUT", `/class-discussions/${debate.id}/grades/${luis.id}`, { points: 10 }))
        .status,
    ).toBe(404);

    const iv = periods[3] as GradingPeriodDto;
    const book = await ctx.call<GradebookDto>(ana, "GET", `/gradebook/${math1A.id}?periodId=${iv.id}`);
    const activityId = book.body.activities[0]?.id as string;
    expect(book.body.students.find((s) => s.studentId === luis.id)?.scores[activityId]).toBe(9);

    const mine = await detail(luisUser, debate.id);
    expect(mine.body).toMatchObject({ myFeedback: "Muy buen ejemplo.", participants: null });
    expect(mine.body.discussion).toMatchObject({ status: "calificada", myPoints: 9 });
    // Con notas en la libreta, ya no se le puede quitar el valor.
    const noPoints = await ctx.call(ana, "PUT", `/class-discussions/${debate.id}`, {
      title: debate.title,
      body: debate.body,
    });
    expect(noPoints.status).toBe(409);
  });

  it("cerrar y reabrir; la fijada sale primero", async () => {
    const other = (
      await ctx.call<ClassDiscussionDto>(ana, "POST", `/classes/${math1A.id}/discussions`, {
        title: "Dudas del examen",
        body: "Pregunten aquí lo que no quedó claro.",
      })
    ).body;
    expect(other).toMatchObject({ points: null, dueAt: null, replyFirst: false });
    let room = await ctx.call<ClassroomDto>(luisUser, "GET", `/classes/${math1A.id}`);
    expect(room.body.discussions.map((d) => d.title)).toEqual(["Dudas del examen", debate.title]);

    await ctx.call(ana, "PUT", `/class-discussions/${debate.id}/estado`, { pinned: true });
    room = await ctx.call<ClassroomDto>(luisUser, "GET", `/classes/${math1A.id}`);
    expect(room.body.discussions.map((d) => d.title)).toEqual([debate.title, "Dudas del examen"]);

    const closed = await ctx.call<ClassDiscussionDto>(ana, "PUT", `/class-discussions/${other.id}/estado`, {
      closed: true,
    });
    expect(closed.body).toMatchObject({ closed: true, closedByTeacher: true });
    expect((await replyTo(luisUser, other.id, "Una duda")).status).toBe(409);
    expect((await detail(luisUser, other.id)).body).toMatchObject({ canReply: false });
    expect(
      (await ctx.call(luisUser, "PUT", `/class-discussions/${other.id}/estado`, { closed: false })).status,
    ).toBe(404);
    // Sin nota, no hay qué calificar.
    expect(
      (await ctx.call(ana, "PUT", `/class-discussions/${other.id}/grades/${luis.id}`, { points: 5 })).status,
    ).toBe(409);

    await ctx.call(ana, "PUT", `/class-discussions/${other.id}/estado`, { closed: false });
    expect((await replyTo(luisUser, other.id, "Una duda")).status).toBe(201);
  });

  it("pasada la fecha límite se cierra sola; reabrirla le quita la fecha", async () => {
    const late = (
      await ctx.call<ClassDiscussionDto>(ana, "POST", `/classes/${math1A.id}/discussions`, {
        title: "Reflexión de la semana",
        body: "¿Qué aprendiste?",
        dueDate: "2020-01-10",
      })
    ).body;
    expect(late).toMatchObject({ closed: true, closedByTeacher: false, dueTime: "23:59" });
    expect((await detail(sofiaUser, late.id)).body.discussion.status).toBe("no_participo");
    expect((await replyTo(sofiaUser, late.id, "Tarde")).status).toBe(409);

    const reopened = await ctx.call<ClassDiscussionDto>(ana, "PUT", `/class-discussions/${late.id}/estado`, {
      closed: false,
    });
    expect(reopened.body).toMatchObject({ closed: false, dueAt: null });
    expect((await replyTo(sofiaUser, late.id, "Aprendí fracciones")).status).toBe(201);
  });

  it("borrar la discusión borra sus respuestas y su columna de la libreta", async () => {
    expect((await ctx.call(luisUser, "DELETE", `/class-discussions/${debate.id}`)).status).toBe(404);
    expect((await ctx.call(ana, "DELETE", `/class-discussions/${debate.id}`)).status).toBe(204);
    expect((await detail(ana, debate.id)).status).toBe(404);
    const iv = periods[3] as GradingPeriodDto;
    const book = await ctx.call<GradebookDto>(ana, "GET", `/gradebook/${math1A.id}?periodId=${iv.id}`);
    expect(book.body.activities).toEqual([]);
  });
});
