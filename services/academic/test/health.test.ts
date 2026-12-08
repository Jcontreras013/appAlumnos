import { randomUUID } from "node:crypto";
import type {
  CounselingCaseDto,
  CounselingNoteDto,
  CounselingStudentDto,
  FamilyHealthDto,
  HealthRecordDto,
  HealthStudentDto,
  NurseVisitDto,
  PortalAccessDto,
  ReferralDto,
  StudentDetailDto,
} from "@escolar/shared";
import { todayInHonduras } from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** Enfermería (ficha de salud y visitas) y psicología (notas confidenciales y derivaciones). */

const TODAY = "2026-11-11";
let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let nurse: TestUser;
let psych: TestUser;
let psych2: TestUser;
let ana: TestUser;
let mom: TestUser;
let stranger: TestUser;
let luis: StudentDetailDto;
let marta: StudentDetailDto;
const schoolId = randomUUID();

beforeAll(async () => {
  ctx = await setupAcademic({ today: TODAY });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Sofía Secretaria");
  nurse = await ctx.user("enfermeria", schoolId, "Elena Enfermera");
  psych = await ctx.user("psicologia", schoolId, "Pablo Psicólogo");
  psych2 = await ctx.user("psicologia", schoolId, "Olga Orientadora");
  ana = await ctx.user("docente", schoolId, "Ana Maestra");
  const s = await ctx.seedStructure(director);
  await ctx.call(director, "POST", "/assignments", {
    sectionId: s.sectionA.id,
    subjectId: s.subject.id,
    teacherUserId: ana.id,
  });
  const enroll = async (firstNames: string, nationalId: string, guardianId: string, sectionId: string) =>
    (
      await ctx.call<StudentDetailDto>(secretary, "POST", "/students", {
        firstNames,
        lastNames: "López",
        nationalId,
        guardians: [guardian({ nationalId: guardianId })],
        sectionId,
        medicalNotes: firstNames === "Luis" ? "Asma" : undefined,
      })
    ).body;
  luis = await enroll("Luis", "0801201105555", "0801198001234", s.sectionA.id);
  marta = await enroll("Marta", "0801201105556", "0801198005678", s.sectionB.id);
  const portal = async (student: StudentDetailDto) =>
    (
      await ctx.call<PortalAccessDto>(
        secretary,
        "POST",
        `/guardians/${student.guardians[0]?.id}/portal-access`,
        {},
      )
    ).body.userId;
  mom = await ctx.user("padre", schoolId, "María López", await portal(luis));
  stranger = await ctx.user("padre", schoolId, "Otra familia", await portal(marta));
});
afterAll(() => ctx.close());

describe("enfermería", () => {
  it("la ficha de salud se llena y se corrige; la familia del alumno sale con su teléfono", async () => {
    const empty = await ctx.call<HealthRecordDto>(nurse, "GET", `/health/students/${luis.id}`);
    expect(empty.status).toBe(200);
    expect(empty.body).toMatchObject({ studentName: "Luis López", enrollmentNotes: "Asma", allergies: null });
    expect(empty.body.guardians[0]).toMatchObject({ isPrimary: true });

    const bad = await ctx.call(nurse, "PUT", `/health/students/${luis.id}`, { bloodType: "Z+" });
    expect(bad.status).toBe(400);
    const saved = await ctx.call(nurse, "PUT", `/health/students/${luis.id}`, {
      bloodType: "O+",
      allergies: "Penicilina",
      medications: "Salbutamol si tiene crisis",
      emergencyName: "Tía Rosa",
      emergencyPhone: "9999-8888",
    });
    expect(saved.status).toBe(204);
    const record = await ctx.call<HealthRecordDto>(secretary, "GET", `/health/students/${luis.id}`);
    expect(record.body).toMatchObject({
      bloodType: "O+",
      allergies: "Penicilina",
      updatedByName: "Elena Enfermera",
    });
  });

  it("sin búsqueda se ven los alumnos con alertas; con búsqueda, por nombre", async () => {
    const alerts = await ctx.call<HealthStudentDto[]>(nurse, "GET", "/health/students");
    expect(alerts.body.map((s) => s.fullName)).toEqual(["Luis López"]);
    const found = await ctx.call<HealthStudentDto[]>(nurse, "GET", "/health/students?q=marta");
    expect(found.body).toEqual([expect.objectContaining({ id: marta.id, alert: false })]);
  });

  it("el maestro y la familia no entran a la ficha del personal", async () => {
    expect((await ctx.call(ana, "GET", `/health/students/${luis.id}`)).status).toBe(403);
    expect((await ctx.call(mom, "GET", `/health/students/${luis.id}`)).status).toBe(403);
    expect((await ctx.call(psych, "PUT", `/health/students/${luis.id}`, {})).status).toBe(403);
  });

  it("la visita a enfermería se anota y se avisa a la familia del alumno", async () => {
    const before = ctx.notices.length;
    const res = await ctx.call<NurseVisitDto>(nurse, "POST", "/nurse-visits", {
      studentId: luis.id,
      reason: "Dolor de cabeza",
      care: "Descansó 20 minutos",
      temperature: "37,8",
      outcome: "regreso_a_clase",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ temperature: 37.8, familyNotified: true, byName: "Elena Enfermera" });
    expect(ctx.notices.slice(before)).toEqual([{ kind: "enfermeria_visita", userIds: [mom.id] }]);

    const quiet = await ctx.call<NurseVisitDto>(nurse, "POST", "/nurse-visits", {
      studentId: marta.id,
      reason: "Raspón en la rodilla",
      outcome: "regreso_a_clase",
      notifyFamily: false,
    });
    expect(quiet.body.familyNotified).toBe(false);
    expect(ctx.notices).toHaveLength(before + 1);

    // La visita queda con la hora real; la semana se pide hasta hoy de verdad.
    const week = await ctx.call<NurseVisitDto[]>(director, "GET", `/nurse-visits?hasta=${todayInHonduras()}`);
    expect(week.body.map((v) => v.studentName).sort()).toEqual(["Luis López", "Marta López"]);
    expect((await ctx.call(ana, "POST", "/nurse-visits", { studentId: luis.id })).status).toBe(403);
  });

  it("la familia ve lo esencial de la ficha y las visitas de su hijo, no las de otro", async () => {
    const res = await ctx.call<FamilyHealthDto>(mom, "GET", `/family/children/${luis.id}/health`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ bloodType: "O+", allergies: "Penicilina" });
    expect(res.body).not.toHaveProperty("emergencyPhone");
    expect(res.body.visits).toEqual([
      expect.objectContaining({ reason: "Dolor de cabeza", temperature: 37.8 }),
    ]);
    expect((await ctx.call(stranger, "GET", `/family/children/${luis.id}/health`)).status).toBe(404);
  });
});

describe("psicología", () => {
  let noteId: string;
  let referralId: string;

  it("el maestro deriva a un alumno de su sección y le avisa a psicología; a otro no", async () => {
    const options = await ctx.call<HealthStudentDto[]>(ana, "GET", "/counseling/referral-students?q=lopez");
    expect(options.body.map((s) => s.id)).toEqual([luis.id]);
    expect(options.body[0]?.alert).toBe(false);

    const before = ctx.notices.length;
    const res = await ctx.call<ReferralDto>(ana, "POST", "/counseling/referrals", {
      studentId: luis.id,
      reason: "Llora en clase y no quiere salir al recreo",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "pendiente", byName: "Ana Maestra", studentName: "Luis López" });
    referralId = res.body.id;
    expect(ctx.notices.slice(before)).toEqual([{ kind: "derivacion_nueva", psychology: true }]);

    const again = await ctx.call(ana, "POST", "/counseling/referrals", {
      studentId: luis.id,
      reason: "Sigue igual que la semana pasada",
    });
    expect(again.status).toBe(409);
    const other = await ctx.call(ana, "POST", "/counseling/referrals", {
      studentId: marta.id,
      reason: "No es de mis secciones pero la vi triste",
    });
    expect(other.status).toBe(403);
    expect((await ctx.call(mom, "POST", "/counseling/referrals", { studentId: luis.id })).status).toBe(403);
  });

  it("psicología escribe notas; solo quien la escribió la corrige", async () => {
    const res = await ctx.call<CounselingNoteDto>(psych, "POST", "/counseling/notes", {
      studentId: luis.id,
      sessionDate: TODAY,
      kind: "entrevista_alumno",
      summary: "Contenido confidencial de la entrevista",
      followUpOn: "2026-11-15",
    });
    expect(res.status).toBe(201);
    expect(res.body.mine).toBe(true);
    noteId = res.body.id;
    const edit = {
      sessionDate: TODAY,
      kind: "entrevista_alumno",
      summary: "Contenido confidencial, corregido",
      followUpOn: "2026-11-15",
    };
    expect((await ctx.call(psych2, "PUT", `/counseling/notes/${noteId}`, edit)).status).toBe(403);
    const fixed = await ctx.call<CounselingNoteDto>(psych, "PUT", `/counseling/notes/${noteId}`, edit);
    expect(fixed.body.summary).toBe("Contenido confidencial, corregido");
    // La otra psicóloga sí la lee (es el mismo equipo), pero no es suya.
    const file = await ctx.call<CounselingStudentDto>(psych2, "GET", `/counseling/students/${luis.id}`);
    expect(file.body.notes).toEqual([expect.objectContaining({ id: noteId, mine: false })]);
    expect(file.body.referrals).toEqual([expect.objectContaining({ id: referralId })]);
  });

  it("la dirección ve cuántas atenciones hubo, nunca el contenido", async () => {
    expect((await ctx.call(director, "GET", `/counseling/students/${luis.id}`)).status).toBe(403);
    expect((await ctx.call(nurse, "GET", `/counseling/students/${luis.id}`)).status).toBe(403);
    expect((await ctx.call(director, "POST", "/counseling/notes", { studentId: luis.id })).status).toBe(403);
    const cases = await ctx.call<CounselingCaseDto[]>(director, "GET", "/counseling/cases");
    expect(cases.body).toEqual([
      {
        studentId: luis.id,
        studentName: "Luis López",
        sectionLabel: expect.any(String),
        sessions: 1,
        lastSession: TODAY,
        nextFollowUp: "2026-11-15",
      },
    ]);
    expect(JSON.stringify(cases.body)).not.toContain("confidencial");
  });

  it("cada lectura del expediente queda en la bitácora, sin el contenido", async () => {
    const rows = await ctx.db.query.auditEvents.findMany({
      where: (e, { and, eq, like }) => and(eq(e.schoolId, schoolId), like(e.action, "counseling%")),
    });
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(["counseling.viewed", "counseling_note.created", "counseling_note.updated"]),
    );
    expect(JSON.stringify(rows.map((r) => r.data))).not.toContain("confidencial");
  });

  it("psicología atiende la derivación y el maestro ve la respuesta corta", async () => {
    const summary = await ctx.call<{ pendingReferrals: number; followUpsThisWeek: number }>(
      psych,
      "GET",
      "/counseling/summary",
    );
    expect(summary.body).toEqual({ pendingReferrals: 1, followUpsThisWeek: 1 });
    const res = await ctx.call<ReferralDto>(psych, "PUT", `/counseling/referrals/${referralId}`, {
      status: "en_atencion",
      response: "Ya conversé con él; seguimos en contacto",
    });
    expect(res.body).toMatchObject({ status: "en_atencion", attendedByName: "Pablo Psicólogo" });
    expect(
      (await ctx.call(ana, "PUT", `/counseling/referrals/${referralId}`, { status: "cerrada" })).status,
    ).toBe(403);
    const mine = await ctx.call<ReferralDto[]>(ana, "GET", "/counseling/referrals");
    expect(mine.body).toEqual([
      expect.objectContaining({ id: referralId, response: "Ya conversé con él; seguimos en contacto" }),
    ]);
    // La secretaría no derivó a nadie: no ve las derivaciones de los maestros.
    expect((await ctx.call<ReferralDto[]>(secretary, "GET", "/counseling/referrals")).body).toEqual([]);
    expect((await ctx.call<ReferralDto[]>(director, "GET", "/counseling/referrals")).body).toHaveLength(1);
  });
});
