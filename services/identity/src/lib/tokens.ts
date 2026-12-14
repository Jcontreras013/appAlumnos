import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER, JWT_ALGORITHM } from "@escolar/service-kit";
import type { TokenPairDto } from "@escolar/shared";
import { PORTAL_ROLES } from "@escolar/shared";
import { and, eq, isNull } from "drizzle-orm";
import { SignJWT } from "jose";
import type { TokenSettings } from "../config";
import type { Db, DbOrTx } from "../db/client";
import { type Membership, memberships, refreshTokens, schools, type User, users } from "../db/schema";
import { resolveMemberships } from "./access";
import type { SigningKeys } from "./keys";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Modo soporte: el equipo de la plataforma (superadmin) trabaja dentro de un centro con los permisos
 * de la dirección, solo hasta `until`. No crea un acceso en el centro: vive únicamente en la sesión.
 */
export interface SupportScope {
  schoolId: string;
  until: Date;
}

/** Una sesión siempre trabaja con una persona y uno de sus accesos (rol + centro/distrito/departamento). */
export interface SessionSubject {
  user: Pick<User, "id" | "name">;
  membership: Pick<Membership, "id" | "role" | "schoolId" | "districtId" | "departmentId">;
  support?: SupportScope | null;
}

export type RotateResult =
  /** `supportEnded`: el modo soporte en ese centro terminó y la sesión siguió como plataforma. */
  | { kind: "ok"; pair: TokenPairDto; user: User; supportEnded: string | null }
  | { kind: "invalid" }
  /** El personal estuvo inactivo más de lo permitido: la sesión se cerró. */
  | { kind: "idle"; userId: string; schoolId: string | null; supportSchoolId: string | null }
  | { kind: "reuse_detected"; userId: string; schoolId: string | null; familyId: string };

/** El modo soporte de una sesión, solo si sigue vigente. */
export const activeSupport = (row: {
  supportSchoolId: string | null;
  supportUntil: Date | null;
}): SupportScope | null =>
  row.supportSchoolId && row.supportUntil && row.supportUntil.getTime() > Date.now()
    ? { schoolId: row.supportSchoolId, until: row.supportUntil }
    : null;

export class TokenService {
  constructor(
    private readonly db: Db,
    private readonly keys: SigningKeys,
    private readonly settings: TokenSettings,
  ) {}

  /** Segundos de vida del access token: en modo soporte nunca pasa del final del soporte. */
  private accessTtl(support: SupportScope | null | undefined): number {
    const ttl = this.settings.accessTokenTtlSeconds;
    if (!support) return ttl;
    return Math.max(1, Math.min(ttl, Math.floor((support.until.getTime() - Date.now()) / 1000)));
  }

  async signAccessToken({ user, membership, support }: SessionSubject): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    // En modo soporte el token dice «dirección de este centro», y lleva cuándo termina.
    const claims = support
      ? {
          name: user.name,
          role: "admin",
          school_id: support.schoolId,
          district_id: null,
          department_id: null,
          mid: membership.id,
          support_until: Math.floor(support.until.getTime() / 1000),
        }
      : {
          name: user.name,
          role: membership.role,
          school_id: membership.schoolId,
          district_id: membership.districtId,
          department_id: membership.departmentId,
          mid: membership.id,
        };
    return new SignJWT(claims)
      .setProtectedHeader({ alg: JWT_ALGORITHM, kid: this.keys.keyId })
      .setSubject(user.id)
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setIssuedAt(now)
      .setExpirationTime(now + this.accessTtl(support))
      .setJti(randomUUID())
      .sign(this.keys.privateKey);
  }

  /** Emite un access token y un refresh token nuevo. Sin `familyId` empieza una sesión nueva. */
  async issuePair(
    db: DbOrTx,
    subject: SessionSubject,
    familyId: string = randomUUID(),
  ): Promise<TokenPairDto & { refreshTokenId: string }> {
    const refreshToken = randomBytes(32).toString("base64url");
    const [row] = await db
      .insert(refreshTokens)
      .values({
        userId: subject.user.id,
        membershipId: subject.membership.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.settings.refreshTokenTtlSeconds * 1000),
        supportSchoolId: subject.support?.schoolId ?? null,
        supportUntil: subject.support?.until ?? null,
      })
      .returning({ id: refreshTokens.id });
    if (!row) throw new Error("No se pudo crear el refresh token");

    return {
      accessToken: await this.signAccessToken(subject),
      refreshToken,
      expiresIn: this.accessTtl(subject.support),
      refreshExpiresIn: this.settings.refreshTokenTtlSeconds,
      refreshTokenId: row.id,
    };
  }

  /**
   * Cambia un refresh token por un par nuevo (rotación). La fila se bloquea con FOR UPDATE para
   * que dos peticiones simultáneas con el mismo token no puedan rotarlo dos veces sin detectarse.
   *
   * Importante: la revocación por reuso se devuelve como resultado (no como excepción) para que
   * la transacción haga COMMIT; si se lanzara un error aquí, el rollback desharía la revocación.
   */
  async rotate(token: string): Promise<RotateResult> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, hashToken(token)))
        .for("update");
      if (!row) return { kind: "invalid" };

      const [user] = await tx.select().from(users).where(eq(users.id, row.userId));
      if (!user) return { kind: "invalid" };

      if (row.revokedAt) {
        // Revocado sin reemplazo = sesión cerrada (logout, usuario desactivado). Simplemente no vale.
        if (row.replacedById === null) return { kind: "invalid" };

        const withinGrace =
          Date.now() - row.revokedAt.getTime() <= this.settings.refreshReuseGraceSeconds * 1000;
        if (!withinGrace) {
          await tx
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
          const [m] = await tx.select().from(memberships).where(eq(memberships.id, row.membershipId));
          return {
            kind: "reuse_detected",
            userId: user.id,
            schoolId: m?.schoolId ?? null,
            familyId: row.familyId,
          };
        }
        // Dentro de la ventana de gracia solo se acepta si la sesión sigue viva.
        const [alive] = await tx
          .select({ id: refreshTokens.id })
          .from(refreshTokens)
          .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)))
          .limit(1);
        if (!alive) return { kind: "invalid" };
      } else if (row.expiresAt.getTime() <= Date.now()) {
        return { kind: "invalid" };
      }

      if (!user.active) return { kind: "invalid" };
      // El acceso de la sesión debe seguir activo (y su centro también).
      const [membership] = await tx.select().from(memberships).where(eq(memberships.id, row.membershipId));
      if (!membership) return { kind: "invalid" };
      const [resolved] = await resolveMemberships(tx, [membership]);
      if (!resolved?.usable) return { kind: "invalid" };
      // El personal que dejó la sesión sin usar más del límite vuelve a entrar. El token vigente se
      // emitió en la última renovación, así que su antigüedad es el tiempo sin actividad.
      const idle = this.settings.idleTimeoutSeconds;
      const portal = (PORTAL_ROLES as readonly string[]).includes(membership.role);
      if (!row.revokedAt && idle > 0 && !portal && Date.now() - row.createdAt.getTime() > idle * 1000) {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
        return {
          kind: "idle",
          userId: user.id,
          schoolId: membership.schoolId,
          supportSchoolId: activeSupport(row)?.schoolId ?? null,
        };
      }

      // El modo soporte sigue solo mientras no venza, la persona siga siendo de la plataforma y el
      // centro siga activo. Si no, la sesión continúa como plataforma, sin el centro.
      let support = activeSupport(row);
      if (support) {
        const [school] = await tx
          .select({ active: schools.active })
          .from(schools)
          .where(eq(schools.id, support.schoolId));
        if (membership.role !== "superadmin" || !school?.active) support = null;
      }
      const supportEnded = row.supportSchoolId && !support ? row.supportSchoolId : null;

      const { refreshTokenId, ...pair } = await this.issuePair(
        tx,
        { user, membership, support },
        row.familyId,
      );
      if (!row.revokedAt) {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date(), replacedById: refreshTokenId })
          .where(eq(refreshTokens.id, row.id));
      }
      // Dentro de la ventana de gracia el token anterior ya fue rotado: el fin del soporte ya se anotó.
      return { kind: "ok", pair, user, supportEnded: row.revokedAt ? null : supportEnded };
    });
  }

  /**
   * Cierra la sesión: revoca todos los tokens de la familia del token indicado. Devuelve el centro
   * del modo soporte si la sesión estaba en él (para anotar en su bitácora que terminó).
   */
  async revokeFamilyOf(token: string): Promise<{ userId: string; supportSchoolId: string | null } | null> {
    const [row] = await this.db
      .select({
        familyId: refreshTokens.familyId,
        userId: refreshTokens.userId,
        supportSchoolId: refreshTokens.supportSchoolId,
        supportUntil: refreshTokens.supportUntil,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashToken(token)));
    if (!row) return null;
    const closed = await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    // Solo si esta llamada cerró una sesión viva: cerrar dos veces no anota dos veces.
    const support = closed.length > 0 ? activeSupport(row) : null;
    return { userId: row.userId, supportSchoolId: support?.schoolId ?? null };
  }

  /** Revoca las sesiones abiertas con un acceso concreto (al quitarle el acceso a un centro). */
  async revokeForMembership(db: DbOrTx, membershipId: string): Promise<void> {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.membershipId, membershipId), isNull(refreshTokens.revokedAt)));
  }

  /** Revoca todas las sesiones de un usuario (al desactivarlo o cambiar su contraseña). */
  async revokeAllForUser(db: DbOrTx, userId: string): Promise<void> {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  }
}
