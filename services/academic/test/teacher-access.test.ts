import { randomUUID } from "node:crypto";
import type {
  AssignmentDto,
  EnrollmentSettingsDto,
  PortalAccessDto,
  SectionFamilyAccessDto,
  SectionStudentAccessDto,
  StudentAccessDto,
  StudentDetailDto,
  StudentListItemDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let ana: TestUser; // da clase en 1A
let sectionA: string;
let sectionB: string;
let luis: StudentDetailDto; // 1A, madre con identidad
let pedro: StudentDetailDto; // 1A, encargado sin identidad ni correo
let iris: StudentDetailDto; // 1B
let sinMatricula: StudentDetailDto;
const schoolId = randomUUID();
const MOM = "0801198501234";

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-11-09" });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  ana = await ctx.user("docente", schoolId, "Ana Maestra");
  const s = await ctx.seedStructure(director);
  sectionA = s.sectionA.id;
  sectionB = s.sectionB.id;
  await ctx.call<AssignmentDto>(director, "POST", "/assignments", {
    sectionId: sectionA,
    subjectId: s.subject.id,
    teacherUserId: ana.id,
  });
  const create = async (
    firstNames: string,
    guardians: Array<Record<string, unknown>>,
    extra: Record<string, unknown> = { sectionId: sectionA },
  ) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        guardians,
        ...extra,
      })
    ).body;
  luis = await create("Luis", [guardian({ nationalId: MOM, isPrimary: true })], {
    sectionId: sectionA,
    nationalId: "0801201500011",
  });
  pedro = await create("Pedro", [guardian({ fullName: "Carlos Pérez", phone: "9911-2233" })]);
  iris = await create("Iris", [guardian({ fullName: "Elena Cruz", nationalId: "0801199009999" })], {
    sectionId: sectionB,
    nationalId: "0801201500022",
  });
  sinMatricula = await create(
    "Nora",
    [guardian({ fullName: "Marta Díaz", nationalId: "0801199101111" })],
    {},
  );
});

afterAll(() => ctx.close());

const momOf = (detail: StudentDetailDto) => detail.guardians.find((g) => g.nationalId === MOM);

describe("entrega de credenciales por los maestros", () => {
  it("viene desactivada: el maestro no ve alumnos ni puede dar accesos", async () => {
    const settings = await ctx.call<EnrollmentSettingsDto>(ana, "GET", "/enrollment-settings");
    expect(settings.body).toEqual({ teachersEnroll: false, teachersGiveAccess: false, mySectionIds: [] });
    expect((await ctx.call(ana, "GET", "/students")).status).toBe(403);
    expect((await ctx.call(ana, "POST", `/sections/${sectionA}/portal-access`, {})).status).toBe(403);
    expect((await ctx.call(ana, "POST", `/sections/${sectionA}/student-access`, {})).status).toBe(403);
    const mom = momOf(luis);
    expect((await ctx.call(ana, "POST", `/guardians/${mom?.id}/portal-access`, {})).status).toBe(403);
  });

  it("solo la dirección la activa, y es independiente de la matrícula", async () => {
    const body = { teachersGiveAccess: true };
    expect((await ctx.call(secretary, "PUT", "/enrollment-settings", body)).status).toBe(403);
    expect((await ctx.call(ana, "PUT", "/enrollment-settings", body)).status).toBe(403);
    expect((await ctx.call(director, "PUT", "/enrollment-settings", {})).status).toBe(400);
    const res = await ctx.call<EnrollmentSettingsDto>(director, "PUT", "/enrollment-settings", body);
    expect(res.body).toMatchObject({ teachersEnroll: false, teachersGiveAccess: true });
    const mine = await ctx.call<EnrollmentSettingsDto>(ana, "GET", "/enrollment-settings");
    expect(mine.body).toEqual({ teachersEnroll: false, teachersGiveAccess: true, mySectionIds: [sectionA] });
  });

  it("el maestro ve solo a los alumnos matriculados en sus secciones, sin poder matricular ni editar", async () => {
    const list = await ctx.call<{ items: StudentListItemDto[] }>(ana, "GET", "/students");
    expect(list.status).toBe(200);
    expect(list.body.items.map((s) => s.firstNames).sort()).toEqual(["Luis", "Pedro"]);
    expect((await ctx.call(ana, "GET", `/students/${luis.id}`)).status).toBe(200);
    expect((await ctx.call(ana, "GET", `/students/${iris.id}`)).status).toBe(403);
    expect((await ctx.call(ana, "GET", `/students/${sinMatricula.id}`)).status).toBe(403);
    expect(
      (await ctx.call(ana, "PUT", `/students/${luis.id}`, { firstNames: "X", lastNames: "Y" })).status,
    ).toBe(403);
    const enroll = await ctx.call(ana, "POST", "/enrollments", {
      studentId: sinMatricula.id,
      sectionId: sectionA,
    });
    expect(enroll.status).toBe(403);
  });

  it("da acceso a las familias y cuentas a los alumnos de su sección, a nombre del maestro", async () => {
    const families = await ctx.call<SectionFamilyAccessDto>(
      ana,
      "POST",
      `/sections/${sectionA}/portal-access`,
      {},
    );
    expect(families.status).toBe(200);
    expect(families.body.created.map((c) => c.guardianName)).toEqual(["María López Castro"]);
    expect(families.body.created[0]?.temporaryPassword).toBeTruthy();
    expect(families.body.skipped).toEqual([expect.objectContaining({ guardianName: "Carlos Pérez" })]);

    const students = await ctx.call<SectionStudentAccessDto>(
      ana,
      "POST",
      `/sections/${sectionA}/student-access`,
      {},
    );
    expect(students.status).toBe(200);
    expect(students.body.created.map((c) => c.studentName)).toEqual(["Luis López"]);
    expect(students.body.skipped).toEqual([expect.objectContaining({ studentName: "Pedro López" })]);

    // Identity recibe el pedido por la ruta interna, con el maestro como responsable.
    expect(ctx.delegatedAccounts).toEqual([
      expect.objectContaining({ kind: "padre", actorUserId: ana.id, schoolId }),
      expect.objectContaining({ kind: "estudiante", actorUserId: ana.id, schoolId }),
    ]);
  });

  it("no puede en otra sección ni con encargados de otras secciones", async () => {
    expect((await ctx.call(ana, "POST", `/sections/${sectionB}/portal-access`, {})).status).toBe(403);
    expect((await ctx.call(ana, "POST", `/sections/${sectionB}/student-access`, {})).status).toBe(403);
    const elena = iris.guardians[0];
    expect((await ctx.call(ana, "POST", `/guardians/${elena?.id}/portal-access`, {})).status).toBe(403);
    expect((await ctx.call(ana, "POST", `/students/${iris.id}/student-access`, {})).status).toBe(403);
  });

  it("no escribe la identidad ni el correo: si falta en la ficha, le pide a la secretaría", async () => {
    const carlos = pedro.guardians[0];
    const typed = await ctx.call(ana, "POST", `/guardians/${carlos?.id}/portal-access`, {
      email: "maestra@example.com",
    });
    expect(typed.status).toBe(403);
    const missing = await ctx.call<{ error: { message: string } }>(
      ana,
      "POST",
      `/guardians/${carlos?.id}/portal-access`,
      {},
    );
    expect(missing.status).toBe(400);
    expect(missing.body.error.message).toContain("secretaría");
    const studentTyped = await ctx.call(ana, "POST", `/students/${pedro.id}/student-access`, {
      nationalId: "0801201509999",
    });
    expect(studentTyped.status).toBe(403);
    // La ficha de Pedro no cambió.
    const detail = await ctx.call<StudentDetailDto>(secretary, "GET", `/students/${pedro.id}`);
    expect(detail.body.nationalId).toBeNull();
    expect(detail.body.guardians[0]?.email).toBeNull();
  });

  it("restablecer contraseñas y quitar accesos siguen siendo de la secretaría", async () => {
    const mom = momOf((await ctx.call<StudentDetailDto>(secretary, "GET", `/students/${luis.id}`)).body);
    expect(mom?.hasPortalAccess).toBe(true);
    expect((await ctx.call(ana, "POST", `/guardians/${mom?.id}/portal-access/reset`, {})).status).toBe(403);
    expect((await ctx.call(ana, "DELETE", `/guardians/${mom?.id}/portal-access`)).status).toBe(403);
    expect((await ctx.call(ana, "POST", `/students/${luis.id}/student-access/reset`, {})).status).toBe(403);
    expect((await ctx.call(ana, "DELETE", `/students/${luis.id}/student-access`)).status).toBe(403);
    const reset = await ctx.call<PortalAccessDto>(
      secretary,
      "POST",
      `/guardians/${mom?.id}/portal-access/reset`,
      {},
    );
    expect(reset.status).toBe(200);
  });

  it("la secretaría sigue entregando con su propia sesión (no por la ruta del maestro)", async () => {
    const before = ctx.delegatedAccounts.length;
    const res = await ctx.call<StudentAccessDto>(
      secretary,
      "POST",
      `/students/${iris.id}/student-access`,
      {},
    );
    expect(res.status).toBe(200);
    expect(ctx.delegatedAccounts.length).toBe(before);
  });

  it("al desactivarla, el maestro deja de poder", async () => {
    await ctx.call(director, "PUT", "/enrollment-settings", { teachersGiveAccess: false });
    expect((await ctx.call(ana, "GET", "/students")).status).toBe(403);
    expect((await ctx.call(ana, "POST", `/sections/${sectionA}/student-access`, {})).status).toBe(403);
  });
});
