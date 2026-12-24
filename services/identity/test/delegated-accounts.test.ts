import type { CreatedUserDto, FamilyAccountDto } from "@escolar/shared";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditEvents } from "../src/db/schema";
import { type IdentityTestContext, PASSWORD, setupIdentity } from "./helpers";

/**
 * Entrega de credenciales por los maestros: academic revisa el permiso de la dirección y la sección,
 * y pide la cuenta por la ruta interna (con la llave entre servicios). Identity solo confirma que quien
 * entrega es un maestro activo del centro y lo deja en la bitácora.
 */

const KEY = "llave-interna-de-prueba-con-mas-de-32-caracteres";

let ctx: IdentityTestContext;
let schoolId: string;
let otherSchoolId: string;
let teacherId: string;
let teacherToken: string;
let secretaryId: string;

const internal = (path: string, payload: object, key: string | null = KEY) =>
  ctx.app.inject({
    method: "POST",
    url: `/internal/${path}`,
    headers: key === null ? {} : { "x-internal-key": key },
    payload,
  });

beforeAll(async () => {
  ctx = await setupIdentity({}, { internalApiKey: KEY });
  const school = await ctx.createSchool("escuela-entrega");
  schoolId = school.schoolId;
  otherSchoolId = (await ctx.createSchool("otra-escuela-entrega")).schoolId;
  const create = async (name: string, email: string, role: string) =>
    (
      await ctx.app.inject({
        method: "POST",
        url: "/users",
        headers: ctx.auth(school.adminToken),
        payload: { name, email, password: PASSWORD, role },
      })
    ).json<CreatedUserDto>().id;
  teacherId = await create("Ana Docente", "ana@entrega.hn", "docente");
  teacherToken = await ctx.tokenFor("ana@entrega.hn");
  secretaryId = await create("Sara Secretaria", "sara@entrega.hn", "secretaria");
});
afterAll(() => ctx.close());

describe("cuentas que entrega un maestro (ruta interna)", () => {
  it("sin la llave no hay nada, y el maestro no puede crear cuentas con su propio token", async () => {
    const body = { schoolId, actorUserId: teacherId, name: "María López", nationalId: "0801198501234" };
    expect((await internal("family-accounts", body, null)).statusCode).toBe(401);
    expect(
      (await internal("family-accounts", body, "otra-llave-que-no-es-la-de-la-instalacion")).statusCode,
    ).toBe(401);
    const withToken = await ctx.app.inject({
      method: "POST",
      url: "/family-accounts",
      headers: ctx.auth(teacherToken),
      payload: { name: "María López", nationalId: "0801198501234" },
    });
    expect(withToken.statusCode).toBe(403);
  });

  it("crea la cuenta de la familia a nombre del maestro, que queda en la bitácora", async () => {
    const res = await internal("family-accounts", {
      schoolId,
      actorUserId: teacherId,
      name: "María López",
      nationalId: "0801198501234",
    });
    expect(res.statusCode).toBe(200);
    const account = res.json<FamilyAccountDto>();
    expect(account).toMatchObject({ login: "0801-1985-01234", linkedExisting: false });
    expect(account.temporaryPassword).toBeTruthy();

    const login = await ctx.login("0801198501234", account.temporaryPassword as string);
    expect(login.body.user).toMatchObject({ role: "padre", mustChangePassword: true });

    const [event] = await ctx.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.action, "family_account.granted"), eq(auditEvents.entityId, account.userId)));
    expect(event).toMatchObject({ schoolId, actorUserId: teacherId, data: { byTeacher: true } });
  });

  it("también la cuenta del alumno para el aula virtual", async () => {
    const res = await internal("student-accounts", {
      schoolId,
      actorUserId: teacherId,
      name: "Luis López",
      nationalId: "0801201500011",
    });
    expect(res.statusCode).toBe(200);
    const login = await ctx.login("0801201500011", res.json<FamilyAccountDto>().temporaryPassword as string);
    expect(login.body.user).toMatchObject({ role: "estudiante" });
  });

  it("solo si quien entrega es un maestro activo de ese centro", async () => {
    const payload = { name: "Pedro Pérez", nationalId: "0801198700001" };
    expect(
      (await internal("family-accounts", { ...payload, schoolId, actorUserId: secretaryId })).statusCode,
    ).toBe(403);
    expect(
      (await internal("family-accounts", { ...payload, schoolId: otherSchoolId, actorUserId: teacherId }))
        .statusCode,
    ).toBe(403);
  });

  it("restablecer y quitar no existen por esta ruta", async () => {
    const reset = await ctx.app.inject({
      method: "POST",
      url: `/internal/family-accounts/${teacherId}/reset-password`,
      headers: { "x-internal-key": KEY },
    });
    expect(reset.statusCode).toBe(404);
  });
});
