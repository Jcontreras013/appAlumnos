import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  createAccessTokenVerifier,
  type FileStore,
  JWT_ALGORITHM,
  memoryFileStore,
} from "@escolar/service-kit";
import type {
  NoticeRequest,
  Role,
  ScopeActivityDto,
  ScopedSchoolDto,
  TransferTargetDto,
  UserDto,
} from "@escolar/shared";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { generateKeyPair, SignJWT } from "jose";
import { buildApp } from "../src/app";
import { type Db, migrationsFolder } from "../src/db/client";
import * as schema from "../src/db/schema";
import type { ForumAssistant } from "../src/lib/forum-assistant";
import type { IdentityClient } from "../src/lib/identity-client";
import type { PlanDrafter } from "../src/lib/plan-assistant";
import type { QuizAssistant } from "../src/lib/quiz-assistant";
import type { ReportAssistant } from "../src/lib/report-assistant";

export interface TestUser {
  id: string;
  schoolId: string;
  role: Role;
  name: string;
  token: string;
}

/**
 * Levanta academic contra un Postgres real en memoria (PGlite) con las migraciones reales.
 * Los tokens se firman con una llave generada aquí, igual que lo hace identity en producción,
 * y identity se reemplaza por un doble que responde con los usuarios registrados en el test.
 */
export async function setupAcademic(
  options: {
    today?: string;
    planDrafter?: PlanDrafter | null;
    quizAssistant?: QuizAssistant | null;
    forumAssistant?: ForumAssistant | null;
    reportAssistant?: ReportAssistant | null;
    files?: FileStore;
    paymentsKey?: string | null;
  } = {},
) {
  const client = new PGlite();
  await migrate(drizzle(client, { schema }), { migrationsFolder: migrationsFolder() });
  const db = drizzle(client, { schema }) as unknown as Db;

  const keys = await generateKeyPair(JWT_ALGORITHM);
  const directory = new Map<string, UserDto>();
  /** Qué centros "ve" cada token regional (lo que en producción responde identity). */
  const scopes = new Map<string, ScopedSchoolDto[]>();
  /** Qué cuentas ya se usan en esos centros (lo que respondería identity en /scope/activity). */
  const activity = new Map<string, ScopeActivityDto>();
  /** A qué centros puede trasladar cada token (lo que respondería identity). */
  const transferTargets = new Map<string, TransferTargetDto[]>();
  /** Cuentas de familia creadas en identity (por identidad o correo), como las guardaría identity. */
  const familyAccounts = new Map<string, { userId: string; password: string; active: boolean }>();
  /** Cuentas de alumnos del aula virtual, igual. */
  const studentAccounts = new Map<string, { userId: string; password: string; active: boolean }>();
  /**
   * Cuentas que entregó un maestro (ruta interna con la llave entre servicios): qué tipo, a quién y
   * quién la entregó, como quedaría en la bitácora de identity.
   */
  const delegatedAccounts: Array<{
    kind: "padre" | "estudiante";
    actorUserId: string;
    schoolId: string;
    login: string;
  }> = [];
  /** Lo que academic le pidió a identity sobre los avisos de fin de semana (en orden). */
  const weekendNotices: boolean[] = [];
  /** Avisos al teléfono que academic le pidió a identity (en orden). */
  const notices: NoticeRequest[] = [];
  const identity: IdentityClient = {
    async getUser(_token, userId) {
      return directory.get(userId) ?? null;
    },
    async getScopePerson(token, userId) {
      const person = directory.get(userId);
      const inScope = (scopes.get(token) ?? []).some((s) => s.id === person?.schoolId);
      return person?.schoolId && inScope
        ? { id: person.id, name: person.name, schoolIds: [person.schoolId] }
        : null;
    },
    async getScopeSchools(token) {
      return scopes.get(token) ?? [];
    },
    async getTransferTargets(token) {
      return transferTargets.get(token) ?? [];
    },
    async getScopeActivity(token) {
      return activity.get(token) ?? { schools: [], activatedFamilyUserIds: [] };
    },
    async createFamilyAccount(_token, input) {
      const key = input.nationalId ?? input.email ?? "";
      const existing = familyAccounts.get(key);
      if (existing) {
        existing.active = true;
        return { userId: existing.userId, login: key, temporaryPassword: null, linkedExisting: true };
      }
      const account = {
        userId: randomUUID(),
        password: `Temporal-${familyAccounts.size + 1000}-Clave`,
        active: true,
      };
      familyAccounts.set(key, account);
      return {
        userId: account.userId,
        login: key,
        temporaryPassword: account.password,
        linkedExisting: false,
      };
    },
    async resetFamilyPassword(_token, userId) {
      const entry = [...familyAccounts.entries()].find(([, a]) => a.userId === userId);
      if (!entry) throw new Error("cuenta no encontrada");
      entry[1].password = `Nueva-${Date.now() % 10000}-Clave`;
      return { userId, login: entry[0], temporaryPassword: entry[1].password, linkedExisting: true };
    },
    async revokeFamilyAccount(_token, userId) {
      for (const account of familyAccounts.values()) if (account.userId === userId) account.active = false;
    },
    async createStudentAccount(_token, input) {
      const key = input.nationalId ?? input.email ?? "";
      const existing = studentAccounts.get(key);
      if (existing) {
        existing.active = true;
        return { userId: existing.userId, login: key, temporaryPassword: null, linkedExisting: true };
      }
      const account = {
        userId: randomUUID(),
        password: `Alumno-${studentAccounts.size + 1000}-Clave`,
        active: true,
      };
      studentAccounts.set(key, account);
      return {
        userId: account.userId,
        login: key,
        temporaryPassword: account.password,
        linkedExisting: false,
      };
    },
    async resetStudentPassword(_token, userId) {
      const entry = [...studentAccounts.entries()].find(([, a]) => a.userId === userId);
      if (!entry) throw new Error("cuenta no encontrada");
      entry[1].password = `Nueva-${Date.now() % 10000}-Clave`;
      return { userId, login: entry[0], temporaryPassword: entry[1].password, linkedExisting: true };
    },
    async revokeStudentAccount(_token, userId) {
      for (const account of studentAccounts.values()) if (account.userId === userId) account.active = false;
    },
    async createDelegatedAccount(kind, { schoolId, actorUserId, ...input }) {
      const account =
        kind === "padre"
          ? await identity.createFamilyAccount("", input)
          : await identity.createStudentAccount("", input);
      delegatedAccounts.push({ kind, actorUserId, schoolId, login: account.login });
      return account;
    },
    async setWeekendNotices(_token, enabled) {
      weekendNotices.push(enabled);
    },
    async notify(_token, request) {
      notices.push(request);
    },
  };

  let today = options.today ?? "2026-11-09";
  const app = await buildApp({
    db,
    identity,
    verifier: await createAccessTokenVerifier({ publicKey: keys.publicKey }),
    today: () => today,
    logger: false,
    planDrafter: options.planDrafter ?? null,
    quizAssistant: options.quizAssistant ?? null,
    forumAssistant: options.forumAssistant ?? null,
    reportAssistant: options.reportAssistant ?? null,
    // Los archivos (la biblioteca) quedan en memoria: las pruebas no escriben en disco.
    files: options.files ?? memoryFileStore(),
    paymentsKey:
      options.paymentsKey === undefined ? "llave-de-prueba-de-la-instalacion" : options.paymentsKey,
  });

  async function sign(claims: Record<string, unknown>, id: string) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: JWT_ALGORITHM })
      .setSubject(id)
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setIssuedAt(now)
      .setExpirationTime(now + 600)
      .sign(keys.privateKey);
  }

  /** Dirección departamental o distrital (o el superadmin) que "ve" los centros indicados. */
  async function regionalUser(
    role: "director_departamental" | "director_distrital" | "superadmin",
    schools: Array<{ id: string; name: string; districtName?: string; active?: boolean }>,
  ) {
    const id = randomUUID();
    const scopeId = randomUUID();
    const token = await sign(
      {
        role,
        name: "Dirección regional",
        school_id: null,
        department_id: role === "director_departamental" ? scopeId : null,
        district_id: role === "director_distrital" ? scopeId : null,
      },
      id,
    );
    scopes.set(
      token,
      schools.map((s) => ({
        id: s.id,
        slug: s.id,
        name: s.name,
        rtn: null,
        code: null,
        sector: "publico",
        districtId: null,
        districtName: s.districtName ?? null,
        active: s.active ?? true,
        logoVersion: null,
        brandColor: null,
        createdAt: new Date().toISOString(),
      })),
    );
    return { id, role, token, schoolId: "", name: "Dirección regional" } as TestUser;
  }

  async function user(
    role: Role,
    schoolId: string,
    name = `${role} de prueba`,
    id: string = randomUUID(),
  ): Promise<TestUser> {
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({ role, school_id: schoolId, name })
      .setProtectedHeader({ alg: JWT_ALGORITHM })
      .setSubject(id)
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setIssuedAt(now)
      .setExpirationTime(now + 600)
      .sign(keys.privateKey);
    directory.set(id, {
      id,
      schoolId,
      name,
      email: `${id}@test.hn`,
      role,
      roles: [role],
      active: true,
      createdAt: new Date().toISOString(),
    });
    return { id, schoolId, role, name, token };
  }

  /**
   * El equipo de la plataforma en modo soporte: el token dice «dirección de este centro» y lleva
   * hasta cuándo dura. La persona no es del personal del centro (no está en el directorio).
   */
  async function supportUser(schoolId: string, name = "Soporte de prueba"): Promise<TestUser> {
    const id = randomUUID();
    const token = await sign(
      {
        role: "admin",
        name,
        school_id: schoolId,
        district_id: null,
        department_id: null,
        support_until: Math.floor(Date.now() / 1000) + 3600,
      },
      id,
    );
    return { id, schoolId, role: "admin", name, token };
  }

  const call = async <T = unknown>(
    who: TestUser,
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    payload?: unknown,
  ) => {
    const res = await app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${who.token}` },
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
    return { status: res.statusCode, body: (res.body ? res.json() : null) as T, raw: res };
  };

  /** Crea año vigente, un grado con dos secciones (A con cupo, B sin límite) y una materia. */
  async function seedStructure(admin: TestUser, opts: { capacityA?: number | null } = {}) {
    const year = (
      await call<{ id: string }>(admin, "POST", "/school-years", {
        name: "2026",
        startsOn: "2026-02-02",
        endsOn: "2026-11-27",
      })
    ).body;
    const grade = (
      await call<{ id: string }>(admin, "POST", "/grades", { name: "Primer grado", sortOrder: 1 })
    ).body;
    const sectionA = (
      await call<{ id: string }>(admin, "POST", "/sections", {
        schoolYearId: year.id,
        gradeId: grade.id,
        name: "A",
        capacity: opts.capacityA === undefined ? 30 : opts.capacityA,
      })
    ).body;
    const sectionB = (
      await call<{ id: string }>(admin, "POST", "/sections", {
        schoolYearId: year.id,
        gradeId: grade.id,
        name: "B",
        capacity: "",
      })
    ).body;
    const subject = (await call<{ id: string }>(admin, "POST", "/subjects", { name: "Matemáticas" })).body;
    return { year, grade, sectionA, sectionB, subject };
  }

  return {
    app,
    db,
    user,
    regionalUser,
    supportUser,
    call,
    familyAccounts,
    studentAccounts,
    delegatedAccounts,
    weekendNotices,
    notices,
    activity,
    scopes,
    transferTargets,
    seedStructure,
    directory,
    setToday: (value: string) => {
      today = value;
    },
    close: async () => {
      await app.close();
      await client.close();
    },
  };
}

export const guardian = (overrides: Record<string, unknown> = {}) => ({
  fullName: "María López Castro",
  relationship: "madre",
  phone: "9988-7766",
  ...overrides,
});

export type AcademicTestContext = Awaited<ReturnType<typeof setupAcademic>>;
