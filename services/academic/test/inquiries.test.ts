import { randomUUID } from "node:crypto";
import type {
  AnnouncementAcksDto,
  AnnouncementDto,
  AssignmentDto,
  InquiryDto,
  InquiryTargetsDto,
  PortalAccessDto,
  StudentDetailDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** Familias y maestros: avisos con «Enterado», consultas que se responden una vez y pedidos de cita. */

const TODAY = "2026-11-09";
let ctx: AcademicTestContext;
let director: TestUser;
let coordinator: TestUser;
let secretary: TestUser;
let ana: TestUser; // maestra de Matemáticas en Primer grado A
let beto: TestUser; // maestro en Primer grado B
let mom: TestUser; // mamá de Luis (Primer grado A)
let dad: TestUser; // papá de Sofía (Primer grado B)
let structure: Awaited<ReturnType<AcademicTestContext["seedStructure"]>>;
let math1A: AssignmentDto;
let luis: StudentDetailDto;
let sofia: StudentDetailDto;
const schoolId = randomUUID();

async function family(student: StudentDetailDto, name: string) {
  const access = await ctx.call<PortalAccessDto>(
    secretary,
    "POST",
    `/guardians/${student.guardians[0]?.id}/portal-access`,
    {},
  );
  return ctx.user("padre", schoolId, name, access.body.userId);
}

beforeAll(async () => {
  ctx = await setupAcademic({ today: TODAY });
  director = await ctx.user("admin", schoolId, "Directora Reyes");
  coordinator = await ctx.user("coordinador", schoolId, "Coordinador Mejía");
  secretary = await ctx.user("secretaria", schoolId, "Secretaria Paz");
  ana = await ctx.user("docente", schoolId, "Ana Martínez");
  beto = await ctx.user("docente", schoolId, "Beto Castillo");
  structure = await ctx.seedStructure(director);
  math1A = (
    await ctx.call<AssignmentDto>(director, "POST", "/assignments", {
      sectionId: structure.sectionA.id,
      subjectId: structure.subject.id,
      teacherUserId: ana.id,
    })
  ).body;
  await ctx.call(director, "POST", "/assignments", {
    sectionId: structure.sectionB.id,
    subjectId: structure.subject.id,
    teacherUserId: beto.id,
  });
  const create = async (firstNames: string, sectionId: string, nationalId: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "Gómez",
        guardians: [guardian({ nationalId })],
        sectionId,
      })
    ).body;
  luis = await create("Luis", structure.sectionA.id, "0801198000001");
  sofia = await create("Sofía", structure.sectionB.id, "0801198000002");
  mom = await family(luis, "Mamá de Luis");
  dad = await family(sofia, "Papá de Sofía");
});
afterAll(() => ctx.close());

const ask = (who: TestUser, body: object) =>
  ctx.call<InquiryDto & { error?: { message: string } }>(who, "POST", "/family/inquiries", body);

describe("avisos con «Enterado»", () => {
  let notice: AnnouncementDto;

  it("el maestro avisa a las familias de su sección, y solo de las suyas", async () => {
    const res = await ctx.call<AnnouncementDto>(ana, "POST", "/announcements", {
      title: "Traer cartulina",
      body: "Mañana trabajamos el mural.",
      audience: "familias",
      sectionId: structure.sectionA.id,
      requiresAck: "on",
    });
    expect(res.status).toBe(201);
    notice = res.body;
    expect(notice).toMatchObject({ requiresAck: true, canDelete: true, ackStats: { acked: 0, expected: 1 } });
    // Al teléfono de las familias de esa sección (y de nadie más).
    expect(ctx.notices.at(-1)).toEqual({ kind: "aviso", userIds: [mom.id] });

    const other = await ctx.call(ana, "POST", "/announcements", {
      title: "Otra sección",
      body: "No es mía.",
      audience: "familias",
      sectionId: structure.sectionB.id,
    });
    expect(other.status).toBe(403);
    const staff = await ctx.call(ana, "POST", "/announcements", {
      title: "Al personal",
      body: "No puedo.",
      audience: "personal",
    });
    expect(staff.status).toBe(403);
  });

  it("la familia lo ve, confirma una vez y el maestro ve quién falta", async () => {
    const seen = (await ctx.call<AnnouncementDto[]>(mom, "GET", "/family/announcements")).body;
    expect(seen.find((a) => a.id === notice.id)).toMatchObject({ acked: false, ackStats: null });
    expect((await ctx.call<{ count: number }>(mom, "GET", "/family/announcements/pending")).body.count).toBe(
      1,
    );
    expect((await ctx.call<AnnouncementDto[]>(dad, "GET", "/family/announcements")).body).toEqual([]);

    const before = (await ctx.call<AnnouncementAcksDto>(ana, "GET", `/announcements/${notice.id}/acks`)).body;
    expect(before.pending).toEqual([{ name: expect.any(String), students: ["Luis Gómez"] }]);

    expect((await ctx.call(mom, "POST", `/family/announcements/${notice.id}/ack`)).status).toBe(204);
    expect((await ctx.call(mom, "POST", `/family/announcements/${notice.id}/ack`)).status).toBe(204);
    expect((await ctx.call(dad, "POST", `/family/announcements/${notice.id}/ack`)).status).toBe(404);

    const after = (await ctx.call<AnnouncementAcksDto>(ana, "GET", `/announcements/${notice.id}/acks`)).body;
    expect(after.acked).toHaveLength(1);
    expect(after.pending).toEqual([]);
    const mine = (await ctx.call<AnnouncementDto[]>(ana, "GET", "/announcements")).body;
    expect(mine.find((a) => a.id === notice.id)?.ackStats).toEqual({ acked: 1, expected: 1, yes: 0, no: 0 });
    expect((await ctx.call<{ count: number }>(mom, "GET", "/family/announcements/pending")).body.count).toBe(
      0,
    );

    // Otro maestro no ve el detalle; la dirección sí.
    expect((await ctx.call(beto, "GET", `/announcements/${notice.id}/acks`)).status).toBe(404);
    expect((await ctx.call(director, "GET", `/announcements/${notice.id}/acks`)).status).toBe(200);
  });

  it("«Enterado» no se pide en avisos solo para el personal", async () => {
    const res = await ctx.call(director, "POST", "/announcements", {
      title: "Consejo",
      body: "Lunes 2 pm.",
      audience: "personal",
      requiresAck: true,
    });
    expect(res.status).toBe(400);
  });
});

describe("consultas de las familias", () => {
  let question: InquiryDto;

  it("la familia ve a los maestros de su hijo y pregunta", async () => {
    const targets = (await ctx.call<InquiryTargetsDto[]>(mom, "GET", "/family/inquiries/targets")).body;
    expect(targets).toEqual([
      {
        studentId: luis.id,
        studentName: "Luis Gómez",
        sectionLabel: expect.any(String),
        teachers: [{ value: math1A.id, label: "Matemáticas · Ana Martínez" }],
      },
    ]);
    const res = await ask(mom, {
      studentId: luis.id,
      to: math1A.id,
      kind: "pregunta",
      topic: "notas",
      body: "¿Cómo puede Luis mejorar en fracciones?",
    });
    expect(res.status).toBe(201);
    question = res.body;
    expect(question).toMatchObject({
      status: "pendiente",
      toName: "Ana Martínez",
      subjectName: "Matemáticas",
      familyName: "Mamá de Luis",
      canCancel: true,
    });
    expect(ctx.notices.at(-1)).toEqual({ kind: "consulta_nueva", userIds: [ana.id] });
  });

  it("no se puede escribir a quien no le da clases al hijo ni por el hijo de otro", async () => {
    const beto1B = (await ctx.call<AssignmentDto[]>(director, "GET", "/assignments")).body.find(
      (a) => a.teacherUserId === beto.id,
    ) as AssignmentDto;
    expect(
      (
        await ask(mom, {
          studentId: luis.id,
          to: beto1B.id,
          kind: "pregunta",
          topic: "otro",
          body: "Hola maestro",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await ask(dad, {
          studentId: luis.id,
          to: math1A.id,
          kind: "pregunta",
          topic: "otro",
          body: "Hola maestra",
        })
      ).status,
    ).toBe(404);
  });

  it("cada quien ve lo suyo y el número del menú cuenta lo pendiente", async () => {
    expect((await ctx.call<InquiryDto[]>(ana, "GET", "/inquiries")).body.map((q) => q.id)).toEqual([
      question.id,
    ]);
    expect((await ctx.call<InquiryDto[]>(beto, "GET", "/inquiries")).body).toEqual([]);
    expect((await ctx.call<InquiryDto[]>(dad, "GET", "/family/inquiries")).body).toEqual([]);
    expect((await ctx.call<{ count: number }>(ana, "GET", "/inquiries/count")).body.count).toBe(1);
    // La dirección ve todas, pero su número solo cuenta las que le tocan.
    expect((await ctx.call<InquiryDto[]>(director, "GET", "/inquiries")).body).toHaveLength(1);
    expect((await ctx.call<{ count: number }>(director, "GET", "/inquiries/count")).body.count).toBe(0);
    expect((await ctx.call(secretary, "GET", "/inquiries")).status).toBe(403);
    expect((await ctx.call(mom, "GET", "/inquiries")).status).toBe(403);
  });

  it("el maestro responde una vez; la familia ve la respuesta nueva", async () => {
    expect(
      (await ctx.call(beto, "POST", `/inquiries/${question.id}/answer`, { answer: "Hola" })).status,
    ).toBe(404);
    const res = await ctx.call<InquiryDto>(ana, "POST", `/inquiries/${question.id}/answer`, {
      answer: "Que practique 15 minutos diarios con la guía.",
    });
    expect(res.status).toBe(200);
    expect(ctx.notices.at(-1)).toEqual({ kind: "consulta_respondida", userIds: [mom.id] });
    expect(res.body).toMatchObject({
      status: "respondida",
      answeredByName: "Ana Martínez",
      canAnswer: false,
    });
    expect(
      (await ctx.call(ana, "POST", `/inquiries/${question.id}/answer`, { answer: "Otra vez" })).status,
    ).toBe(409);

    expect((await ctx.call<{ count: number }>(mom, "GET", "/family/inquiries/unseen")).body.count).toBe(1);
    const list = (await ctx.call<InquiryDto[]>(mom, "GET", "/family/inquiries")).body;
    expect(list[0]).toMatchObject({ isNew: true, answer: "Que practique 15 minutos diarios con la guía." });
    expect((await ctx.call(mom, "POST", "/family/inquiries/seen")).status).toBe(204);
    expect((await ctx.call<{ count: number }>(mom, "GET", "/family/inquiries/unseen")).body.count).toBe(0);
    // Ya respondida (y sin cita): no se cancela.
    expect((await ctx.call(mom, "POST", `/family/inquiries/${question.id}/cancel`, {})).status).toBe(409);
  });

  it("pedido de cita: el maestro pone día, hora y lugar; la familia puede cancelarla", async () => {
    const cita = (
      await ask(mom, {
        studentId: luis.id,
        to: math1A.id,
        kind: "cita",
        topic: "conducta",
        body: "Quisiera hablar sobre su comportamiento.",
      })
    ).body;
    const missingPlace = await ctx.call(ana, "POST", `/inquiries/${cita.id}/answer`, {
      answer: "Con gusto.",
      meetingDate: "2026-11-12",
      meetingTime: "14:00",
    });
    expect(missingPlace.status).toBe(400);
    const tooFar = await ctx.call(ana, "POST", `/inquiries/${cita.id}/answer`, {
      answer: "Con gusto.",
      meetingDate: "2027-03-01",
      meetingTime: "14:00",
      meetingPlace: "centro",
    });
    expect(tooFar.status).toBe(400);
    const res = await ctx.call<InquiryDto>(ana, "POST", `/inquiries/${cita.id}/answer`, {
      answer: "La espero en el aula 3.",
      meetingDate: "2026-11-12",
      meetingTime: "14:00",
      meetingPlace: "centro",
    });
    expect(res.status).toBe(200);
    expect(res.body.meetingAt).toBe("2026-11-12T20:00:00.000Z");
    expect(res.body.meetingPlace).toBe("centro");

    const cancelled = await ctx.call<InquiryDto>(mom, "POST", `/family/inquiries/${cita.id}/cancel`, {
      reason: "Me surgió un viaje.",
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({
      status: "cancelada",
      cancelledByFamily: true,
      cancelReason: "Me surgió un viaje.",
    });
    // La maestra que dio la cita se entera.
    expect(ctx.notices.at(-1)).toEqual({ kind: "cita_cancelada", userIds: [ana.id] });
  });

  it("el maestro la pasa a la dirección; la dirección (o la coordinación) responde", async () => {
    const q = (
      await ask(mom, {
        studentId: luis.id,
        to: math1A.id,
        kind: "pregunta",
        topic: "otro",
        body: "¿Puede cambiar a Luis de sección?",
      })
    ).body;
    const fwd = await ctx.call<InquiryDto>(ana, "POST", `/inquiries/${q.id}/forward`, {
      note: "Esto lo decide la dirección.",
    });
    expect(ctx.notices.at(-1)).toEqual({ kind: "consulta_nueva", direction: true });
    expect(fwd.body).toMatchObject({
      withDirection: true,
      forwardedByName: "Ana Martínez",
      canAnswer: false,
    });
    expect((await ctx.call<{ count: number }>(ana, "GET", "/inquiries/count")).body.count).toBe(0);
    expect((await ctx.call<{ count: number }>(director, "GET", "/inquiries/count")).body.count).toBe(1);
    expect((await ctx.call(ana, "POST", `/inquiries/${q.id}/answer`, { answer: "Sí" })).status).toBe(403);
    const pending = (await ctx.call<InquiryDto[]>(coordinator, "GET", "/inquiries?estado=pendientes")).body;
    expect(pending.map((p) => p.id)).toEqual([q.id]);
    const res = await ctx.call<InquiryDto>(coordinator, "POST", `/inquiries/${q.id}/answer`, {
      answer: "Venga a la dirección el lunes.",
    });
    expect(res.body).toMatchObject({ status: "respondida", answeredByName: "Coordinador Mejía" });
  });

  it("también se escribe directo a la dirección, con un límite de consultas abiertas", async () => {
    const body = {
      studentId: sofia.id,
      to: "direccion",
      kind: "pregunta",
      topic: "otro",
      body: "Consulta general",
    };
    for (let i = 0; i < 3; i++) expect((await ask(dad, body)).status).toBe(201);
    const fourth = await ask(dad, body);
    expect(fourth.status).toBe(409);
    expect(fourth.body.error?.message).toContain("sin responder");
    const list = (await ctx.call<InquiryDto[]>(dad, "GET", "/family/inquiries")).body;
    expect(list[0]).toMatchObject({ toName: "Dirección del centro", withDirection: true });
    // Ningún maestro las ve.
    expect((await ctx.call<InquiryDto[]>(beto, "GET", "/inquiries")).body).toEqual([]);
  });

  it("la maestra que da varias materias al grado sale una sola vez", async () => {
    const science = (await ctx.call<{ id: string }>(director, "POST", "/subjects", { name: "Ciencias" }))
      .body;
    await ctx.call(director, "POST", "/assignments", {
      sectionId: structure.sectionA.id,
      subjectId: science.id,
      teacherUserId: ana.id,
    });
    const [target] = (await ctx.call<InquiryTargetsDto[]>(mom, "GET", "/family/inquiries/targets")).body;
    expect(target?.teachers).toEqual([{ value: expect.any(String), label: "Ana Martínez · 2 materias" }]);
    const sent = await ask(mom, {
      studentId: luis.id,
      to: target?.teachers[0]?.value,
      kind: "pregunta",
      topic: "tareas",
      body: "¿Qué tareas tiene esta semana?",
    });
    expect(sent.body).toMatchObject({ toName: "Ana Martínez", subjectName: null });
  });

  it("otro centro no ve nada", async () => {
    const outsider = await ctx.user("admin", randomUUID());
    expect((await ctx.call<InquiryDto[]>(outsider, "GET", "/inquiries")).body).toEqual([]);
    const any = (await ctx.call<InquiryDto[]>(director, "GET", "/inquiries")).body[0] as InquiryDto;
    expect((await ctx.call(outsider, "POST", `/inquiries/${any.id}/answer`, { answer: "x x" })).status).toBe(
      404,
    );
  });
});
