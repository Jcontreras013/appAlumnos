import { randomUUID } from "node:crypto";
import type {
  PlatformSchoolContactDto,
  PlatformSchoolDetailDto,
  PlatformSchoolNoteDto,
  PlatformSchoolSignalsDto,
  StudentListItemDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** La ficha de cada colegio para el equipo de Jc-System: uso de CONECTA, contacto, cobros y notas. */

let ctx: AcademicTestContext;
let platform: TestUser;
let director: TestUser;
const roatan = { id: randomUUID(), name: "Instituto Roatán", districtName: "Roatán" };
const utila = { id: randomUUID(), name: "Escuela Utila", districtName: "Utila" };

beforeAll(async () => {
  // Martes 10 de noviembre: dentro del año lectivo (2 feb – 27 nov), época de clases.
  ctx = await setupAcademic({ today: "2026-11-10" });
  director = await ctx.user("admin", roatan.id);
  const s = await ctx.seedStructure(director);
  for (let i = 0; i < 3; i++) {
    await ctx.call(director, "POST", "/students", {
      firstNames: `Alumno ${i}`,
      lastNames: "Roatán",
      guardians: [guardian()],
      sectionId: s.sectionA.id,
    });
  }
  const kids = (
    await ctx.call<{ items: StudentListItemDto[] }>(director, "GET", `/students?sectionId=${s.sectionA.id}`)
  ).body.items;
  for (const date of ["2026-11-09", "2026-11-10"]) {
    const res = await ctx.call(director, "PUT", "/attendance", {
      sectionId: s.sectionA.id,
      date,
      entries: kids.map((k) => ({ studentId: k.id, status: "presente" })),
    });
    expect(res.status).toBe(200);
  }
  await ctx.seedStructure(await ctx.user("admin", utila.id));
  platform = await ctx.regionalUser("superadmin", [roatan, utila]);
});
afterAll(() => ctx.close());

const detail = async (id = roatan.id) =>
  (await ctx.call<PlatformSchoolDetailDto>(platform, "GET", `/platform/schools/${id}`)).body;

describe("ficha del colegio", () => {
  it("solo el superadmin la ve", async () => {
    expect((await ctx.call(director, "GET", `/platform/schools/${roatan.id}`)).status).toBe(403);
    expect((await ctx.call(director, "GET", "/platform/schools/signals")).status).toBe(403);
    expect((await ctx.call(platform, "GET", `/platform/schools/${randomUUID()}`)).status).toBe(404);
  });

  it("mide el uso: matrícula, secciones y asistencia de la semana", async () => {
    const dto = await detail();
    expect(dto.school.name).toBe("Instituto Roatán");
    expect(dto.signals).toMatchObject({
      schoolYear: { name: "2026" },
      inClassPeriod: true,
      activeStudents: 3,
      sections: 2,
      sectionsWithAttendance7d: 1,
      attendanceDays14d: 2,
      lastAttendanceOn: "2026-11-10",
    });
    expect(dto.contact).toBeNull();
    expect(dto.billing).toMatchObject({ priceCents: null, charges: [], pendingMonths: 0, overdueMonths: 0 });
  });

  it("las señales de todos los colegios salen juntas", async () => {
    const { status, body } = await ctx.call<PlatformSchoolSignalsDto[]>(
      platform,
      "GET",
      "/platform/schools/signals",
    );
    expect(status).toBe(200);
    expect(body.find((s) => s.schoolId === utila.id)).toMatchObject({
      sections: 2,
      sectionsWithAttendance7d: 0,
      lastAttendanceOn: null,
    });
  });

  it("guarda el contacto para los cobros (vacío = sin dato)", async () => {
    const put = await ctx.call<PlatformSchoolContactDto>(
      platform,
      "PUT",
      `/platform/schools/${roatan.id}/contact`,
      {
        contactName: "Lic. María Bodden",
        contactPhone: "+504 9988-7766",
        contactEmail: "Direccion@Roatan.edu.hn",
        city: "",
      },
    );
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({
      contactName: "Lic. María Bodden",
      contactPhone: "99887766",
      contactEmail: "direccion@roatan.edu.hn",
      city: null,
    });
    const bad = await ctx.call(platform, "PUT", `/platform/schools/${roatan.id}/contact`, {
      contactPhone: "123",
    });
    expect(bad.status).toBe(400);
    expect((await detail()).contact?.contactName).toBe("Lic. María Bodden");
  });

  it("las notas del equipo se agregan y se borran", async () => {
    const add = await ctx.call<PlatformSchoolNoteDto>(
      platform,
      "POST",
      `/platform/schools/${roatan.id}/notes`,
      {
        body: "Llamé a la directora: paga la otra semana.",
      },
    );
    expect(add.status).toBe(201);
    expect(
      (await ctx.call(platform, "POST", `/platform/schools/${roatan.id}/notes`, { body: " " })).status,
    ).toBe(400);
    expect((await detail()).notes.map((n) => n.body)).toEqual(["Llamé a la directora: paga la otra semana."]);
    // La nota de un colegio no se borra desde otro.
    expect(
      (await ctx.call(platform, "DELETE", `/platform/schools/${utila.id}/notes/${add.body.id}`)).status,
    ).toBe(404);
    expect(
      (await ctx.call(platform, "DELETE", `/platform/schools/${roatan.id}/notes/${add.body.id}`)).status,
    ).toBe(204);
    expect((await detail()).notes).toEqual([]);
  });

  it("los cobros de la ficha separan lo atrasado del mes en curso", async () => {
    await ctx.call(platform, "PUT", `/platform/billing/schools/${roatan.id}/price`, { priceCents: 2000 });
    for (const period of ["2026-10", "2026-11"]) {
      expect((await ctx.call(platform, "POST", "/platform/billing/charges", { period })).status).toBe(201);
    }
    const dto = await detail();
    expect(dto.billing).toMatchObject({
      priceCents: 2000,
      pendingCents: 12_000,
      pendingMonths: 2,
      overdueMonths: 1,
      paidCents: 0,
    });
    expect(dto.billing.charges.map((c) => c.period)).toEqual(["2026-11", "2026-10"]);
  });
});
