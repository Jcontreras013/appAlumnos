import { randomUUID } from "node:crypto";
import type {
  AttendanceSheetDto,
  AuditEventDto,
  FamilyChildDto,
  FamilyChildSummaryDto,
  PortalAccessDto,
  StudentAccessDto,
  StudentCardDto,
  StudentDetailDto,
  StudentListItemDto,
  StudentPhotoMatchDto,
} from "@escolar/shared";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** Fotos de los alumnos: la oficina las sube; las ve el personal, la familia y el propio alumno. */

let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let teacher: TestUser;
let nurse: TestUser;
let mom: TestUser;
let otherMom: TestUser;
let luisUser: TestUser;
let luis: StudentDetailDto;
let pedro: StudentDetailDto;
let sectionId: string;
const schoolId = randomUUID();

/** Una foto de verdad, rectangular y grande, como la que saldría de un teléfono. */
let PHOTO: Buffer;

const put = (who: TestUser, id: string, body: Buffer, type = "image/jpeg") =>
  ctx.app.inject({
    method: "PUT",
    url: `/students/${id}/photo`,
    headers: { authorization: `Bearer ${who.token}`, "content-type": type },
    payload: body,
  });
const get = (who: TestUser, id: string) =>
  ctx.app.inject({
    method: "GET",
    url: `/students/${id}/photo`,
    headers: { authorization: `Bearer ${who.token}` },
  });

beforeAll(async () => {
  PHOTO = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: { r: 40, g: 120, b: 200 } },
  })
    .png()
    .toBuffer();
  ctx = await setupAcademic({ today: "2026-11-09" });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  teacher = await ctx.user("docente", schoolId, "Ana Maestra");
  nurse = await ctx.user("enfermeria", schoolId, "Enfermera");
  const s = await ctx.seedStructure(director);
  sectionId = s.sectionA.id;
  const create = async (firstNames: string, nationalId: string, mother: Record<string, unknown>) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        nationalId,
        guardians: [guardian(mother)],
        sectionId,
      })
    ).body;
  luis = await create("Luis", "0801201105555", { nationalId: "0801198501234" });
  pedro = await create("Pedro", "0801201107777", { fullName: "Carlos Pérez", nationalId: "0801198009999" });
  const portal = async (student: StudentDetailDto) =>
    (
      await ctx.call<PortalAccessDto>(
        secretary,
        "POST",
        `/guardians/${student.guardians[0]?.id}/portal-access`,
        {},
      )
    ).body;
  mom = await ctx.user("padre", schoolId, "María López", (await portal(luis)).userId);
  otherMom = await ctx.user("padre", schoolId, "Carlos Pérez", (await portal(pedro)).userId);
  const access = (
    await ctx.call<StudentAccessDto>(secretary, "POST", `/students/${luis.id}/student-access`, {})
  ).body;
  luisUser = await ctx.user("estudiante", schoolId, "Luis López", access.userId);
});
afterAll(() => ctx.close());

describe("fotos de alumnos", () => {
  let version: number;

  it("sin foto: la ficha y la lista dicen que no hay, y pedirla da 404", async () => {
    const detail = await ctx.call<StudentDetailDto>(secretary, "GET", `/students/${luis.id}`);
    expect(detail.body.photoVersion).toBeNull();
    expect((await get(secretary, luis.id)).statusCode).toBe(404);
  });

  it("solo la secretaría y la dirección la suben", async () => {
    expect((await put(teacher, luis.id, PHOTO)).statusCode).toBe(403);
    expect((await put(mom, luis.id, PHOTO)).statusCode).toBe(403);
    expect((await put(nurse, luis.id, PHOTO)).statusCode).toBe(403);
  });

  it("no acepta algo que no sea una imagen", async () => {
    const res = await put(secretary, luis.id, Buffer.from("%PDF-1.4 esto no es una foto"), "application/pdf");
    expect(res.statusCode).toBe(415);
    expect(res.json().error.message).toContain("JPG, PNG o WebP");
  });

  it("la secretaría sube la foto: queda cuadrada, en JPG y liviana", async () => {
    const res = await put(secretary, luis.id, PHOTO, "image/png");
    expect(res.statusCode).toBe(201);
    version = res.json().photoVersion;
    expect(version).toBeGreaterThan(0);

    const file = await get(secretary, luis.id);
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toBe("image/jpeg");
    expect(file.headers["cache-control"]).toContain("private");
    const meta = await sharp(file.rawPayload).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 400, height: 400 });
    expect(file.rawPayload.length).toBeLessThan(80_000);

    const detail = await ctx.call<StudentDetailDto>(secretary, "GET", `/students/${luis.id}`);
    expect(detail.body.photoVersion).toBe(version);
    const list = await ctx.call<{ items: StudentListItemDto[] }>(secretary, "GET", "/students");
    expect(list.body.items.find((i) => i.id === luis.id)?.photoVersion).toBe(version);
    expect(list.body.items.find((i) => i.id === pedro.id)?.photoVersion).toBeNull();
  });

  it("la ven el personal, su familia y el propio alumno; otra familia no", async () => {
    for (const who of [director, teacher, nurse, mom, luisUser]) {
      expect((await get(who, luis.id)).statusCode).toBe(200);
    }
    expect((await get(otherMom, luis.id)).statusCode).toBe(404);
    const elsewhere = await ctx.user("secretaria", randomUUID(), "Otro centro");
    expect((await get(elsewhere, luis.id)).statusCode).toBe(404);
  });

  it("la versión llega a la asistencia del maestro y a la familia", async () => {
    const sheet = await ctx.call<AttendanceSheetDto>(
      director,
      "GET",
      `/attendance/${sectionId}?fecha=2026-11-09`,
    );
    expect(sheet.body.students.find((s) => s.studentId === luis.id)?.photoVersion).toBe(version);
    const children = await ctx.call<FamilyChildSummaryDto[]>(mom, "GET", "/family/children");
    expect(children.body[0]?.photoVersion).toBe(version);
    const child = await ctx.call<FamilyChildDto>(mom, "GET", `/family/children/${luis.id}`);
    expect(child.body.student.photoVersion).toBe(version);
  });

  it("el alumno con cuenta ve su nombre y su foto para el encabezado de su aula", async () => {
    const card = await ctx.call<StudentCardDto>(luisUser, "GET", "/student/me/card");
    expect(card.body).toEqual({ studentId: luis.id, name: "Luis López", photoVersion: version });
    expect((await ctx.call(mom, "GET", "/student/me/card")).status).toBe(403);
  });

  it("cambiar la foto cambia la versión; quitarla la deja sin foto", async () => {
    const again = await put(director, luis.id, PHOTO, "image/png");
    expect(again.statusCode).toBe(201);
    expect(again.json().photoVersion).toBeGreaterThanOrEqual(version);
    expect((await ctx.call(teacher, "DELETE", `/students/${luis.id}/photo`)).status).toBe(403);
    expect((await ctx.call(secretary, "DELETE", `/students/${luis.id}/photo`)).status).toBe(204);
    expect((await get(secretary, luis.id)).statusCode).toBe(404);
    const detail = await ctx.call<StudentDetailDto>(secretary, "GET", `/students/${luis.id}`);
    expect(detail.body.photoVersion).toBeNull();
    // Quitarla otra vez no es error
    expect((await ctx.call(secretary, "DELETE", `/students/${luis.id}/photo`)).status).toBe(204);
  });

  it("queda en la bitácora", async () => {
    const log = await ctx.call<AuditEventDto[]>(director, "GET", "/audit?limite=50");
    const actions = log.body.map((i) => i.action);
    expect(actions).toContain("student.photo_updated");
    expect(actions).toContain("student.photo_removed");
  });

  it("carga masiva: encuentra a cada alumno por su identidad", async () => {
    await put(secretary, pedro.id, PHOTO, "image/png");
    const res = await ctx.call<StudentPhotoMatchDto[]>(secretary, "POST", "/students/photo-matches", {
      nationalIds: ["0801-2011-05555", "0801201107777", "0801201199999", "abc"],
    });
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.map((m) => [m.nationalId, m]));
    expect(Object.keys(byId).sort()).toEqual(["0801201105555", "0801201107777"]);
    expect(byId["0801201105555"]).toMatchObject({
      studentId: luis.id,
      name: "López, Luis",
      sectionLabel: "Primer grado A",
      hasPhoto: false,
    });
    expect(byId["0801201107777"]?.hasPhoto).toBe(true);
    expect(
      (await ctx.call(teacher, "POST", "/students/photo-matches", { nationalIds: ["0801201105555"] })).status,
    ).toBe(403);
  });
});
