import { badRequest, notFound, parseOrThrow, requireRole } from "@escolar/service-kit";
import {
  type MyPlatformNoticeDto,
  PLATFORM_NOTICE_ROLES,
  type PlatformNoticeDto,
  type PlatformNoticeStatus,
  type PlatformRoleUsageDto,
  type PlatformSchoolUsageDto,
  type PlatformUsageSummaryDto,
  platformNoticeInputSchema,
  type Role,
  todayInHonduras,
} from "@escolar/shared";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, notExists, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  memberships,
  type PlatformNotice,
  platformNoticeReads,
  platformNotices,
  refreshTokens,
  schools,
  users,
} from "../db/schema";
import type { IdentityDeps } from "../deps";
import { audit } from "../lib/audit";

const idParams = z.object({ id: z.uuid() });
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function noticeStatus(n: Pick<PlatformNotice, "startsOn" | "endsOn">, today: string): PlatformNoticeStatus {
  if (n.startsOn > today) return "programado";
  return n.endsOn < today ? "terminado" : "activo";
}

/**
 * Lo del equipo de Jc-System (el superadmin) que vive en identity: cuánto usa CONECTA cada colegio
 * (por sus sesiones) y los avisos de la plataforma, que les salen como franja en el panel.
 *
 * El uso se mide con las sesiones: cada inicio de sesión y cada renovación (cada pocos minutos mientras
 * alguien trabaja) deja un registro con su fecha. Las sesiones del modo soporte no cuentan.
 */
export async function platformRoutes(app: FastifyInstance, { db, now }: IdentityDeps) {
  const platform = { preHandler: [app.authenticate, requireRole("superadmin")] };

  /** Cuentas por colegio y cargo: cuántas hay y cuántas ya se usan (entraron y cambiaron la temporal). */
  async function accountsBy(schoolId?: string) {
    return db
      .select({
        schoolId: memberships.schoolId,
        role: memberships.role,
        accounts: sql<number>`count(distinct ${memberships.userId})`.mapWith(Number),
        inUse:
          sql<number>`count(distinct ${memberships.userId}) filter (where ${users.lastLoginAt} is not null and not ${users.mustChangePassword})`.mapWith(
            Number,
          ),
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          schoolId ? eq(memberships.schoolId, schoolId) : isNotNull(memberships.schoolId),
          eq(memberships.active, true),
          eq(users.active, true),
          isNull(users.deletedAt),
        ),
      )
      .groupBy(memberships.schoolId, memberships.role);
  }

  /** Sesiones por colegio y cargo: la última y cuántas personas entraron en la semana. */
  async function sessionsBy(schoolId?: string) {
    const weekAgo = new Date(now().getTime() - WEEK_MS);
    return db
      .select({
        schoolId: memberships.schoolId,
        role: memberships.role,
        lastActiveAt: sql<Date | null>`max(${refreshTokens.createdAt})`.mapWith((v) =>
          v === null ? null : new Date(v),
        ),
        active7d:
          sql<number>`count(distinct ${refreshTokens.userId}) filter (where ${refreshTokens.createdAt} >= ${weekAgo})`.mapWith(
            Number,
          ),
      })
      .from(refreshTokens)
      .innerJoin(memberships, eq(memberships.id, refreshTokens.membershipId))
      .where(
        and(
          schoolId ? eq(memberships.schoolId, schoolId) : isNotNull(memberships.schoolId),
          isNull(refreshTokens.supportSchoolId),
        ),
      )
      .groupBy(memberships.schoolId, memberships.role);
  }

  /** Personas distintas por colegio en la semana (una maestra con dos cargos cuenta una vez). */
  async function weeklyPeople(schoolId?: string) {
    const weekAgo = new Date(now().getTime() - WEEK_MS);
    return db
      .select({
        schoolId: memberships.schoolId,
        people: sql<number>`count(distinct ${refreshTokens.userId})`.mapWith(Number),
      })
      .from(refreshTokens)
      .innerJoin(memberships, eq(memberships.id, refreshTokens.membershipId))
      .where(
        and(
          schoolId ? eq(memberships.schoolId, schoolId) : isNotNull(memberships.schoolId),
          isNull(refreshTokens.supportSchoolId),
          gte(refreshTokens.createdAt, weekAgo),
        ),
      )
      .groupBy(memberships.schoolId);
  }

  const latest = (dates: Array<Date | null>) =>
    dates.reduce<Date | null>((max, d) => (d && (!max || d > max) ? d : max), null);

  app.get("/platform/usage", platform, async (): Promise<PlatformUsageSummaryDto[]> => {
    const [allSchools, accounts, sessions, people] = await Promise.all([
      db.select({ id: schools.id }).from(schools),
      accountsBy(),
      sessionsBy(),
      weeklyPeople(),
    ]);
    return allSchools.map(({ id }) => {
      const mine = sessions.filter((s) => s.schoolId === id);
      return {
        schoolId: id,
        lastActiveAt: latest(mine.map((s) => s.lastActiveAt))?.toISOString() ?? null,
        active7d: people.find((p) => p.schoolId === id)?.people ?? 0,
        teachers: accounts.find((a) => a.schoolId === id && a.role === "docente")?.accounts ?? 0,
        teachersActive7d: mine.find((s) => s.role === "docente")?.active7d ?? 0,
      };
    });
  });

  app.get("/platform/schools/:id/usage", platform, async (request): Promise<PlatformSchoolUsageDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const [school] = await db.select({ id: schools.id }).from(schools).where(eq(schools.id, id));
    if (!school) throw notFound("Colegio no encontrado");

    const [accounts, sessions, people, directorRows] = await Promise.all([
      accountsBy(id),
      sessionsBy(id),
      weeklyPeople(id),
      db
        .select({
          name: users.name,
          email: users.email,
          username: users.username,
          nationalId: users.nationalId,
          lastActiveAt: sql<Date | null>`max(${refreshTokens.createdAt})`.mapWith((v) =>
            v === null ? null : new Date(v),
          ),
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          refreshTokens,
          and(eq(refreshTokens.membershipId, memberships.id), isNull(refreshTokens.supportSchoolId)),
        )
        .where(
          and(
            eq(memberships.schoolId, id),
            eq(memberships.role, "admin"),
            eq(memberships.active, true),
            eq(users.active, true),
            isNull(users.deletedAt),
          ),
        )
        .groupBy(users.id, users.name, users.email, users.username, users.nationalId),
    ]);

    const roles = new Set<Role>([...accounts.map((a) => a.role), ...sessions.map((s) => s.role)]);
    const byRole: PlatformRoleUsageDto[] = [...roles].map((role) => {
      const a = accounts.find((x) => x.role === role);
      return {
        role,
        accounts: a?.accounts ?? 0,
        inUse: a?.inUse ?? 0,
        active7d: sessions.find((s) => s.role === role)?.active7d ?? 0,
      };
    });
    return {
      schoolId: id,
      lastActiveAt: latest(sessions.map((s) => s.lastActiveAt))?.toISOString() ?? null,
      active7d: people[0]?.people ?? 0,
      roles: byRole,
      directors: directorRows.map((d) => ({
        name: d.name,
        login: d.email ?? d.username ?? d.nationalId,
        lastActiveAt: d.lastActiveAt?.toISOString() ?? null,
      })),
    };
  });

  // ── Avisos de la plataforma: el equipo los publica… ──

  async function noticeDtos(where?: ReturnType<typeof eq>): Promise<PlatformNoticeDto[]> {
    const today = todayInHonduras(now());
    const rows = await db
      .select({
        notice: platformNotices,
        schoolName: schools.name,
        reads:
          sql<number>`(select count(*) from ${platformNoticeReads} where ${platformNoticeReads.noticeId} = ${platformNotices.id})`.mapWith(
            Number,
          ),
      })
      .from(platformNotices)
      .leftJoin(schools, eq(schools.id, platformNotices.schoolId))
      .where(where)
      .orderBy(desc(platformNotices.startsOn), desc(platformNotices.createdAt))
      .limit(200);
    return rows.map(({ notice: n, schoolName, reads }) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      kind: n.kind,
      audience: n.audience,
      schoolId: n.schoolId,
      schoolName,
      startsOn: n.startsOn,
      endsOn: n.endsOn,
      status: noticeStatus(n, today),
      reads,
      createdByName: n.createdByName,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  app.get("/platform/notices", platform, async () => noticeDtos());

  app.post("/platform/notices", platform, async (request, reply): Promise<PlatformNoticeDto> => {
    const input = parseOrThrow(platformNoticeInputSchema, request.body);
    const today = todayInHonduras(now());
    const startsOn = input.startsOn ?? today;
    if (input.endsOn < today)
      throw badRequest("El último día ya pasó", {
        fields: [{ path: "endsOn", message: "El último día ya pasó" }],
      });
    if (input.schoolId) {
      const [school] = await db
        .select({ id: schools.id })
        .from(schools)
        .where(eq(schools.id, input.schoolId));
      if (!school) throw notFound("Colegio no encontrado");
    }
    const id = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(platformNotices)
        .values({
          title: input.title,
          body: input.body,
          kind: input.kind,
          audience: input.audience,
          schoolId: input.schoolId,
          startsOn,
          endsOn: input.endsOn,
          createdByUserId: request.auth.userId,
          createdByName: request.auth.name,
        })
        .returning({ id: platformNotices.id });
      if (!row) throw new Error("No se guardó el aviso");
      await audit(tx, request, {
        action: "platform.notice_created",
        schoolId: input.schoolId,
        actorUserId: request.auth.userId,
        entityType: "platform_notice",
        entityId: row.id,
        data: { title: input.title, audience: input.audience, startsOn, endsOn: input.endsOn },
      });
      return row.id;
    });
    const [dto] = await noticeDtos(eq(platformNotices.id, id));
    reply.code(201);
    return dto as PlatformNoticeDto;
  });

  /** Terminar hoy un aviso que está saliendo (o quitar uno programado antes de que salga). */
  app.post("/platform/notices/:id/end", platform, async (request): Promise<PlatformNoticeDto> => {
    const { id } = parseOrThrow(idParams, request.params);
    const today = todayInHonduras(now());
    const [notice] = await db.select().from(platformNotices).where(eq(platformNotices.id, id));
    if (!notice) throw notFound("Aviso no encontrado");
    if (noticeStatus(notice, today) === "terminado") throw badRequest("Ese aviso ya terminó");
    // Ayer como último día lo saca de hoy (y a uno programado, de todo su rango: ya no sale).
    const yesterday = todayInHonduras(new Date(now().getTime() - 24 * 60 * 60 * 1000));
    await db
      .update(platformNotices)
      // Fechas ISO: la menor como texto es la más vieja.
      .set({ startsOn: [notice.startsOn, yesterday].sort()[0], endsOn: yesterday })
      .where(eq(platformNotices.id, id));
    const [dto] = await noticeDtos(eq(platformNotices.id, id));
    return dto as PlatformNoticeDto;
  });

  app.delete("/platform/notices/:id", platform, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const deleted = await db
      .delete(platformNotices)
      .where(eq(platformNotices.id, id))
      .returning({ id: platformNotices.id });
    if (deleted.length === 0) throw notFound("Aviso no encontrado");
    reply.code(204);
  });

  // ── …y a cada quien le salen los suyos en el panel ──

  app.get("/me/platform-notices", { preHandler: app.authenticate }, async (request) => {
    const { role, schoolId, userId, supportUntil } = request.auth;
    // El equipo de la plataforma no los ve (ni en modo soporte): son para los centros.
    if (role === "superadmin" || supportUntil) return [] as MyPlatformNoticeDto[];
    const audiences = (
      Object.keys(PLATFORM_NOTICE_ROLES) as Array<keyof typeof PLATFORM_NOTICE_ROLES>
    ).filter((a) => PLATFORM_NOTICE_ROLES[a].includes(role));
    if (audiences.length === 0) return [] as MyPlatformNoticeDto[];
    const today = todayInHonduras(now());
    const rows = await db
      .select({
        id: platformNotices.id,
        title: platformNotices.title,
        body: platformNotices.body,
        kind: platformNotices.kind,
        startsOn: platformNotices.startsOn,
      })
      .from(platformNotices)
      .where(
        and(
          lte(platformNotices.startsOn, today),
          gte(platformNotices.endsOn, today),
          inArray(platformNotices.audience, audiences),
          // Los de un colegio, solo a su gente; los de todos, a todos (los regionales no tienen colegio).
          schoolId
            ? or(isNull(platformNotices.schoolId), eq(platformNotices.schoolId, schoolId))
            : isNull(platformNotices.schoolId),
          notExists(
            db
              .select({ one: sql`1` })
              .from(platformNoticeReads)
              .where(
                and(
                  eq(platformNoticeReads.noticeId, platformNotices.id),
                  eq(platformNoticeReads.userId, userId),
                ),
              ),
          ),
        ),
      )
      .orderBy(desc(platformNotices.startsOn), desc(platformNotices.createdAt))
      .limit(5);
    return rows satisfies MyPlatformNoticeDto[];
  });

  app.post("/me/platform-notices/:id/read", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = parseOrThrow(idParams, request.params);
    const [notice] = await db
      .select({ id: platformNotices.id })
      .from(platformNotices)
      .where(eq(platformNotices.id, id));
    if (!notice) throw notFound("Aviso no encontrado");
    await db
      .insert(platformNoticeReads)
      .values({ noticeId: id, userId: request.auth.userId })
      .onConflictDoNothing();
    reply.code(204);
  });
}
