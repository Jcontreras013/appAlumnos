import { randomUUID } from "node:crypto";
import type {
  AdmissionCreatedDto,
  AdmissionDetailDto,
  AdmissionInboxDto,
  AdmissionPublicStatusDto,
  PublicAdmissionDto,
  StudentDetailDto,
} from "@escolar/shared";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, setupAcademic, type TestUser } from "./helpers";

/** Admisiones en línea: la familia nueva envía la solicitud sin cuenta; la secretaría la matricula. */

let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let teacher: TestUser;
let s: Awaited<ReturnType<AcademicTestContext["seedStructure"]>>;
let otherGrade: string;
const schoolId = randomUUID();
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(900, 7),
  Buffer.from([0xff, 0xd9]),
]);

const publicCall = async <T>(method: "GET" | "POST", url: string, payload?: object, ip = "10.0.0.1") => {
  const res = await ctx.app.inject({
    method,
    url,
    headers: { "x-client-ip": ip },
    ...(payload ? { payload } : {}),
  });
  return { status: res.statusCode, body: (res.body ? res.json() : null) as T };
};

const application = (overrides: Record<string, unknown> = {}) => ({
  gradeId: s.grade.id,
  firstNames: "Camila Andrea",
  lastNames: "Reyes Paz",
  birthDate: "2019-04-12",
  sex: "F",
  previousSchool: "Kínder Arcoíris",
  medicalNotes: "Alergia al maní",
  guardian: {
    fullName: "Rosa Paz Martínez",
    nationalId: "0801-1990-12345",
    phone: "+504 9988-1122",
    email: "Rosa@Correo.hn",
    relationship: "madre",
  },
  consent: true,
  website: "",
  ...overrides,
});

const upload = (code: string, token: string, kind = "partida", type = "image/jpeg", name = "partida.jpg") =>
  ctx.app.inject({
    method: "POST",
    url: `/public/admissions/${schoolId}/applications/${code}/documents?kind=${kind}`,
    headers: { "content-type": type, "x-file-name": encodeURIComponent(name), "x-admission-token": token },
    payload: JPEG,
  });

beforeAll(async () => {
  ctx = await setupAcademic({ today: "2026-12-08" });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  teacher = await ctx.user("docente", schoolId, "Ana Maestra");
  s = await ctx.seedStructure(director);
  otherGrade = (
    await ctx.call<{ id: string }>(director, "POST", "/grades", { name: "Segundo grado", sortOrder: 2 })
  ).body.id;
});
afterAll(() => ctx.close());

describe("admisiones en línea", () => {
  it("cerradas hasta que la dirección las abre, y solo la oficina las configura", async () => {
    const closed = await publicCall<PublicAdmissionDto>("GET", `/public/admissions/${schoolId}`);
    expect(closed.body.open).toBe(false);
    expect(
      (await publicCall("POST", `/public/admissions/${schoolId}/applications`, application())).status,
    ).toBe(409);

    const settings = {
      enabled: true,
      schoolYearId: s.year.id,
      gradeIds: [s.grade.id],
      requirements: "Partida",
    };
    expect((await ctx.call(teacher, "PUT", "/admissions/settings", settings)).status).toBe(403);
    expect((await ctx.call(director, "PUT", "/admissions/settings", settings)).status).toBe(200);

    const open = await publicCall<PublicAdmissionDto>("GET", `/public/admissions/${schoolId}`);
    expect(open.body).toMatchObject({
      open: true,
      schoolYearName: "2026",
      grades: [{ id: s.grade.id, name: "Primer grado" }],
      requirements: "Partida",
    });
  });

  it("valida la solicitud: grado abierto, consentimiento, teléfono y la trampa para robots", async () => {
    const url = `/public/admissions/${schoolId}/applications`;
    expect((await publicCall("POST", url, application({ gradeId: otherGrade }))).status).toBe(400);
    expect((await publicCall("POST", url, application({ consent: false }))).status).toBe(400);
    expect((await publicCall("POST", url, application({ website: "http://spam" }))).status).toBe(400);
    const noPhone = application();
    noPhone.guardian = { ...noPhone.guardian, phone: "" };
    expect((await publicCall("POST", url, noPhone)).status).toBe(400);
  });

  let code = "";
  let uploadToken = "";
  let id = "";

  it("la familia envía, sube documentos y consulta con código y fecha", async () => {
    const created = await publicCall<AdmissionCreatedDto>(
      "POST",
      `/public/admissions/${schoolId}/applications`,
      application(),
    );
    expect(created.status).toBe(201);
    expect(created.body.code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    code = created.body.code;
    uploadToken = created.body.uploadToken;

    // Enviarla dos veces no crea otra
    const again = await publicCall("POST", `/public/admissions/${schoolId}/applications`, application());
    expect(again.status).toBe(409);

    expect((await upload(code, "token-falso")).statusCode).toBe(403);
    expect((await upload(code, uploadToken, "partida", "application/zip", "virus.zip")).statusCode).toBe(415);
    const up = await upload(code, uploadToken);
    expect(up.statusCode).toBe(201);

    const wrong = await publicCall("POST", `/public/admissions/${schoolId}/lookup`, {
      code,
      birthDate: "2019-04-13",
    });
    expect(wrong.status).toBe(404);
    const found = await publicCall<AdmissionPublicStatusDto & { uploadToken: string | null }>(
      "POST",
      `/public/admissions/${schoolId}/lookup`,
      { code: `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}`, birthDate: "2019-04-12" },
    );
    expect(found.status).toBe(200);
    expect(found.body).toMatchObject({
      studentName: "Camila Andrea Reyes Paz",
      gradeName: "Primer grado",
      status: "recibida",
      documents: [{ kind: "partida", fileName: "partida.jpg" }],
    });
    // Las notas internas nunca salen en la consulta pública
    expect(found.body).not.toHaveProperty("staffNotes");
    expect(found.body.uploadToken).toBeTruthy();
    // El permiso anterior se reemplazó por el nuevo
    expect((await upload(code, uploadToken)).statusCode).toBe(403);
    uploadToken = found.body.uploadToken as string;
  });

  it("bloquea el código después de varios intentos con la fecha equivocada", async () => {
    const created = await publicCall<AdmissionCreatedDto>(
      "POST",
      `/public/admissions/${schoolId}/applications`,
      application({ firstNames: "Mario", birthDate: "2018-01-01" }),
      "10.0.0.2",
    );
    const lookup = (birthDate: string) =>
      publicCall("POST", `/public/admissions/${schoolId}/lookup`, { code: created.body.code, birthDate });
    for (let i = 0; i < 5; i++) expect((await lookup("2018-01-02")).status).toBe(404);
    expect((await lookup("2018-01-01")).status).toBe(429);
  });

  it("frena muchos envíos desde la misma conexión", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await publicCall(
        "POST",
        `/public/admissions/${schoolId}/applications`,
        application({ firstNames: `Robot${"a".repeat(i + 1)}` }),
        "10.9.9.9",
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });

  it("la secretaría revisa, responde a la familia y matricula", async () => {
    expect((await ctx.call(teacher, "GET", "/admissions")).status).toBe(403);
    const inbox = await ctx.call<AdmissionInboxDto>(secretary, "GET", "/admissions");
    const item = inbox.body.items.find((i) => i.code === code);
    expect(item).toMatchObject({ studentName: "Camila Andrea Reyes Paz", documents: 1, status: "recibida" });
    expect(inbox.body.counts.recibida).toBeGreaterThanOrEqual(7);
    id = item?.id as string;

    const detail = await ctx.call<AdmissionDetailDto>(secretary, "GET", `/admissions/${id}`);
    expect(detail.body).toMatchObject({
      guardianPhone: "99881122",
      guardianEmail: "rosa@correo.hn",
      guardianNationalId: "0801199012345",
      medicalNotes: "Alergia al maní",
    });
    const doc = detail.body.documentList[0];
    const file = await ctx.app.inject({
      method: "GET",
      url: `/admissions/${id}/documents/${doc?.id}`,
      headers: { authorization: `Bearer ${secretary.token}` },
    });
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toBe("image/jpeg");

    // Matricular antes de aceptar no se puede
    expect(
      (await ctx.call(secretary, "POST", `/admissions/${id}/enroll`, { sectionId: s.sectionA.id })).status,
    ).toBe(409);
    const accepted = await ctx.call<AdmissionDetailDto>(secretary, "POST", `/admissions/${id}/status`, {
      status: "aceptada",
      familyMessage: "Traiga los originales el lunes",
      staffNotes: "Entrevista bien",
    });
    expect(accepted.body).toMatchObject({ status: "aceptada", decidedByName: "Sofía Secretaria" });

    const family = await publicCall<AdmissionPublicStatusDto & { uploadToken: string }>(
      "POST",
      `/public/admissions/${schoolId}/lookup`,
      {
        code,
        birthDate: "2019-04-12",
      },
    );
    expect(family.body).toMatchObject({ status: "aceptada", message: "Traiga los originales el lunes" });
    uploadToken = family.body.uploadToken;
    expect(JSON.stringify(family.body)).not.toContain("Entrevista");
    // La familia manda la foto del alumno: al matricular pasa a ser su foto
    const photo = await sharp({
      create: { width: 600, height: 800, channels: 3, background: { r: 200, g: 90, b: 40 } },
    })
      .jpeg()
      .toBuffer();
    const sent = await ctx.app.inject({
      method: "POST",
      url: `/public/admissions/${schoolId}/applications/${code}/documents?kind=foto`,
      headers: { "content-type": "image/jpeg", "x-file-name": "foto.jpg", "x-admission-token": uploadToken },
      payload: photo,
    });
    expect(sent.statusCode).toBe(201);

    const enrolled = await ctx.call<AdmissionDetailDto>(secretary, "POST", `/admissions/${id}/enroll`, {
      sectionId: s.sectionA.id,
    });
    expect(enrolled.status).toBe(200);
    expect(enrolled.body.status).toBe("matriculada");
    const student = await ctx.call<StudentDetailDto>(
      secretary,
      "GET",
      `/students/${enrolled.body.studentId}`,
    );
    expect(student.body).toMatchObject({ firstNames: "Camila Andrea", birthDate: "2019-04-12" });
    expect(student.body.guardians[0]).toMatchObject({ fullName: "Rosa Paz Martínez", isPrimary: true });
    expect(student.body.enrollments[0]).toMatchObject({ sectionId: s.sectionA.id, status: "activa" });
    expect(student.body.photoVersion).toBeGreaterThan(0);

    // Ya matriculada: no cambia de estado ni recibe más documentos
    expect(
      (await ctx.call(secretary, "POST", `/admissions/${id}/status`, { status: "rechazada" })).status,
    ).toBe(409);
    expect((await upload(code, uploadToken)).statusCode).toBe(409);
  });

  it("no deja ver solicitudes de otro centro", async () => {
    const otherSchool = await ctx.user("secretaria", randomUUID(), "Otra secretaria");
    expect((await ctx.call(otherSchool, "GET", `/admissions/${id}`)).status).toBe(404);
    const theirs = await ctx.call<AdmissionInboxDto>(otherSchool, "GET", "/admissions");
    expect(theirs.body.items).toEqual([]);
  });
});
