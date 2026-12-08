import { randomUUID } from "node:crypto";
import type {
  AbsenceExcuseDto,
  AttendanceSheetDto,
  PortalAccessDto,
  StudentDetailDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** Justificaciones de faltas: la familia las manda, el maestro de la sección (o la oficina) las revisa. */

const TODAY = "2026-11-11"; // miércoles
let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let ana: TestUser;
let beto: TestUser;
let mom: TestUser;
let stranger: TestUser;
let sectionA: string;
let luis: StudentDetailDto;
let marta: StudentDetailDto;
const schoolId = randomUUID();

const take = (who: TestUser, date: string, status: string) =>
  ctx.call(who, "PUT", "/attendance", {
    sectionId: sectionA,
    date,
    entries: [
      { studentId: luis.id, status },
      { studentId: marta.id, status: "presente" },
    ],
  });
const statusOn = async (date: string) =>
  (
    await ctx.call<AttendanceSheetDto>(ana, "GET", `/attendance/${sectionA}?fecha=${date}`)
  ).body.students.find((s) => s.studentId === luis.id)?.status;
const send = (who: TestUser, fromDate: string, toDate: string, reason = "Tuvo fiebre y fue al médico") =>
  ctx.call<AbsenceExcuseDto>(who, "POST", `/family/children/${luis.id}/excuses`, {
    fromDate,
    toDate,
    reason,
  });

beforeAll(async () => {
  ctx = await setupAcademic({ today: TODAY });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  ana = await ctx.user("docente", schoolId, "Ana Maestra");
  beto = await ctx.user("docente", schoolId, "Beto Maestro");
  const s = await ctx.seedStructure(director);
  sectionA = s.sectionA.id;
  await ctx.call(director, "POST", "/assignments", {
    sectionId: sectionA,
    subjectId: s.subject.id,
    teacherUserId: ana.id,
  });
  await ctx.call(director, "POST", "/assignments", {
    sectionId: s.sectionB.id,
    subjectId: s.subject.id,
    teacherUserId: beto.id,
  });
  const enroll = async (firstNames: string, nationalId: string, guardianId: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        nationalId,
        guardians: [guardian({ nationalId: guardianId })],
        sectionId: sectionA,
      })
    ).body;
  luis = await enroll("Luis", "0801201105555", "0801198001234");
  marta = await enroll("Marta", "0801201105556", "0801198005678");
  const access = (
    await ctx.call<PortalAccessDto>(
      secretary,
      "POST",
      `/guardians/${luis.guardians[0]?.id}/portal-access`,
      {},
    )
  ).body;
  mom = await ctx.user("padre", schoolId, "María López", access.userId);
  const other = (
    await ctx.call<PortalAccessDto>(
      secretary,
      "POST",
      `/guardians/${marta.guardians[0]?.id}/portal-access`,
      {},
    )
  ).body;
  stranger = await ctx.user("padre", schoolId, "Otra familia", other.userId);
  // Luis faltó el lunes y el martes.
  await take(ana, "2026-11-09", "ausente");
  await take(ana, "2026-11-10", "ausente");
});
afterAll(() => ctx.close());

describe("justificaciones de faltas", () => {
  let excuseId: string;

  it("la familia justifica las faltas y le avisamos al maestro de la sección", async () => {
    const before = ctx.notices.length;
    const res = await send(mom, "2026-11-09", "2026-11-10");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "pendiente", studentId: luis.id });
    excuseId = res.body.id;
    expect(ctx.notices.slice(before)).toContainEqual(
      expect.objectContaining({ kind: "justificacion_nueva", userIds: [ana.id] }),
    );
  });

  it("no se repite, ni va muy atrás o muy adelante, ni la manda otra familia", async () => {
    expect((await send(mom, "2026-11-10", "2026-11-10")).status).toBe(409);
    expect((await send(mom, "2026-09-01", "2026-09-02")).status).toBe(400);
    expect((await send(mom, "2026-12-20", "2026-12-21")).status).toBe(400);
    expect((await send(mom, "2026-11-12", "2026-11-11")).status).toBe(400);
    expect((await send(stranger, "2026-11-04", "2026-11-04")).status).toBe(404);
    expect((await ctx.call(stranger, "GET", `/family/children/${luis.id}/excuses`)).status).toBe(404);
  });

  it("la ve el maestro de la sección y la oficina; otro maestro no", async () => {
    const count = async (who: TestUser) =>
      (await ctx.call<{ count: number }>(who, "GET", "/excuses/pending")).body.count;
    expect(await count(ana)).toBe(1);
    expect(await count(secretary)).toBe(1);
    expect(await count(beto)).toBe(0);
    const list = await ctx.call<AbsenceExcuseDto[]>(ana, "GET", "/excuses?estado=pendientes");
    expect(list.body.map((e) => e.id)).toEqual([excuseId]);
    expect((await ctx.call(beto, "POST", `/excuses/${excuseId}/review`, { accept: true })).status).toBe(404);
    expect((await ctx.call(mom, "POST", `/excuses/${excuseId}/review`, { accept: true })).status).toBe(403);
  });

  it("al aceptarla, las faltas de esos días quedan justificadas y la familia se entera", async () => {
    const before = ctx.notices.length;
    const res = await ctx.call<AbsenceExcuseDto>(ana, "POST", `/excuses/${excuseId}/review`, {
      accept: true,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "aceptada", reviewedByName: "Ana Maestra" });
    expect(await statusOn("2026-11-09")).toBe("justificada");
    expect(await statusOn("2026-11-10")).toBe("justificada");
    expect(ctx.notices.slice(before)).toContainEqual(
      expect.objectContaining({ kind: "justificacion_revisada", userIds: [mom.id] }),
    );
    // Revisada: no se revisa otra vez ni la familia la retira.
    expect((await ctx.call(ana, "POST", `/excuses/${excuseId}/review`, { accept: false })).status).toBe(409);
    expect((await ctx.call(mom, "DELETE", `/family/excuses/${excuseId}`)).status).toBe(409);
    expect((await ctx.call<{ count: number }>(ana, "GET", "/excuses/pending")).body.count).toBe(0);
  });

  it("si avisa antes y se acepta, la falta que se pase después ya sale justificada", async () => {
    const ahead = await send(mom, "2026-11-13", "2026-11-13", "Viaje familiar a Choluteca");
    await ctx.call(director, "POST", `/excuses/${ahead.body.id}/review`, { accept: true });
    // Llega el viernes: el maestro pasa lista y marca la falta.
    ctx.setToday("2026-11-13");
    try {
      expect((await take(ana, "2026-11-13", "ausente")).status).toBe(200);
      expect(await statusOn("2026-11-13")).toBe("justificada");
    } finally {
      ctx.setToday(TODAY);
    }
  });

  it("al no aceptarla, la familia ve el motivo; mientras esté pendiente la puede retirar", async () => {
    const rejected = await send(mom, "2026-11-11", "2026-11-11", "Se quedó dormido");
    const res = await ctx.call<AbsenceExcuseDto>(ana, "POST", `/excuses/${rejected.body.id}/review`, {
      accept: false,
      note: "No es un motivo justificado",
    });
    expect(res.body).toMatchObject({ status: "rechazada", reviewNote: "No es un motivo justificado" });

    // Rechazada, deja mandar otra para el mismo día; esa sí se puede retirar.
    const again = await send(mom, "2026-11-11", "2026-11-11", "Tenía cita en el centro de salud");
    expect(again.status).toBe(201);
    expect((await ctx.call(mom, "DELETE", `/family/excuses/${again.body.id}`)).status).toBe(204);
    const mine = await ctx.call<AbsenceExcuseDto[]>(mom, "GET", `/family/children/${luis.id}/excuses`);
    expect(mine.body.map((e) => e.status).sort()).toEqual(["aceptada", "aceptada", "rechazada"]);
  });
});
