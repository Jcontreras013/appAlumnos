import {
  badRequest,
  conflict,
  isUniqueViolation,
  notFound,
  parseOrThrow,
  requireRole,
  tenantOf,
} from "@escolar/service-kit";
import {
  receiveTransferSchema,
  rejectTransferSchema,
  type TransferDto,
  transferInputSchema,
} from "@escolar/shared";
import { and, count, desc, eq, gte, inArray, like, or } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { DbOrTx } from "../db/client";
import {
  enrollments,
  type StudentTransfer,
  studentGuardians,
  students,
  studentTransfers,
} from "../db/schema";
import type { AcademicDeps } from "../deps";
import { audit } from "../lib/audit";
import { enrollStudent } from "../lib/enroll";
import { bearerOf } from "../lib/identity-client";
import { findCurrentYear } from "../lib/queries";
import { findOrCreateGuardian, insertStudent } from "../lib/students";
import { transferSnapshot } from "../lib/transfers";

const idParams = z.object({ id: z.uuid() });

const toDto = (t: StudentTransfer, side: "from" | "to"): TransferDto => ({
  id: t.id,
  direction: side === "from" ? "salida" : "entrada",
  status: t.status,
  fromSchoolName: t.fromSchoolName,
  toSchoolName: t.toSchoolName,
  studentName: `${t.snapshot.student.firstNames} ${t.snapshot.student.lastNames}`,
  date: t.date,
  notes: t.notes,
  createdByName: t.createdByName,
  createdAt: t.createdAt.toISOString(),
  receivedAt: t.receivedAt?.toISOString() ?? null,
  studentId: side === "from" ? t.fromStudentId : t.toStudentId,
  rejectReason: t.rejectReason,
  snapshot: t.snapshot,
});

/** Lo que se anota en la matrícula retirada por un traslado (y lo que se busca para devolverla). */
const withdrawReasonFor = (toSchoolName: string) => `Traslado a ${toSchoolName}`;

/**
 * El traslado no se hizo (se anuló o el otro centro no lo recibió): el alumno vuelve a su sección en
 * el centro de origen, si su matrícula del año sigue retirada por ese traslado.
 */
async function restoreEnrollment(tx: DbOrTx, transfer: StudentTransfer) {
  const year = await findCurrentYear(tx, transfer.fromSchoolId);
  if (!year) return false;
  const restored = await tx
    .update(enrollments)
    .set({ status: "activa", withdrawnOn: null, withdrawReason: null, withdrawKind: "retiro" })
    .where(
      and(
        eq(enrollments.schoolId, transfer.fromSchoolId),
        eq(enrollments.studentId, transfer.fromStudentId),
        eq(enrollments.schoolYearId, year.id),
        eq(enrollments.status, "retirada"),
        like(enrollments.withdrawReason, `${withdrawReasonFor(transfer.toSchoolName)}%`),
      ),
    )
    .returning({ id: enrollments.id });
  return restored.length > 0;
}

/**
 * Traslados entre centros del mismo departamento. El de origen registra el traslado (se retira la
 * matrícula y se envía una copia del alumno); el de destino lo recibe y elige la sección.
 */
export async function transferRoutes(app: FastifyInstance, { db, identity, today }: AcademicDeps) {
  const office = { preHandler: [app.authenticate, requireRole("admin", "secretaria")] };

  app.post("/students/:id/transfers", office, async (request, reply) => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const input = parseOrThrow(transferInputSchema, request.body);
    if (input.date > today()) throw badRequest("La fecha del traslado no puede ser futura");
    const token = bearerOf(request);
    const [targets, scope] = await Promise.all([
      input.toSchoolId ? identity.getTransferTargets(token) : Promise.resolve([]),
      identity.getScopeSchools(token),
    ]);
    // A un centro de CONECTA (lo recibe allá) o a uno que no la usa (la familia lleva la constancia).
    const target: { id: string | null; name: string } | undefined = input.toSchoolId
      ? targets.find((t) => t.id === input.toSchoolId)
      : { id: null, name: input.externalSchoolName ?? "" };
    if (!target) throw badRequest("Ese centro no está activo en CONECTA");
    const external = target.id === null;
    const own = scope.find((s) => s.id === schoolId);
    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.id, id)));
    if (!student) throw notFound("Alumno no encontrado");
    const snapshot = await transferSnapshot(db, schoolId, id);
    try {
      const created = await db.transaction(async (tx) => {
        const year = await findCurrentYear(tx, schoolId);
        if (year) {
          await tx
            .update(enrollments)
            .set({
              status: "retirada",
              withdrawnOn: input.date,
              withdrawReason: withdrawReasonFor(target.name),
            })
            .where(
              and(
                eq(enrollments.schoolId, schoolId),
                eq(enrollments.studentId, id),
                eq(enrollments.schoolYearId, year.id),
                eq(enrollments.status, "activa"),
              ),
            );
        }
        const [row] = await tx
          .insert(studentTransfers)
          .values({
            fromSchoolId: schoolId,
            fromSchoolName: own?.name ?? "Centro de origen",
            fromStudentId: id,
            toSchoolId: target.id,
            toSchoolName: target.name,
            status: external ? "externo" : "pendiente",
            date: input.date,
            notes: input.notes ?? null,
            snapshot,
            createdByUserId: request.auth.userId,
            createdByName: request.auth.name,
          })
          .returning();
        if (!row) throw new Error("No se registró el traslado");
        await audit(tx, request, {
          action: "student.transfer_sent",
          entityType: "student",
          entityId: id,
          data: { to: target.name, external },
        });
        return row;
      });
      return reply.status(201).send(toDto(created, "from"));
    } catch (err) {
      if (isUniqueViolation(err, "student_transfers_one_pending")) {
        throw conflict("Este alumno ya tiene un traslado pendiente");
      }
      throw err;
    }
  });

  /** Los que llegan (pendientes y del último mes) y los que se enviaron. */
  app.get(
    "/transfers",
    office,
    async (request): Promise<{ incoming: TransferDto[]; outgoing: TransferDto[] }> => {
      const schoolId = tenantOf(request);
      const since = new Date(Date.now() - 60 * 24 * 3600 * 1000);
      const [incoming, outgoing] = await Promise.all([
        db
          .select()
          .from(studentTransfers)
          .where(
            and(
              eq(studentTransfers.toSchoolId, schoolId),
              or(eq(studentTransfers.status, "pendiente"), gte(studentTransfers.createdAt, since)),
            ),
          )
          .orderBy(desc(studentTransfers.createdAt)),
        db
          .select()
          .from(studentTransfers)
          .where(and(eq(studentTransfers.fromSchoolId, schoolId), gte(studentTransfers.createdAt, since)))
          .orderBy(desc(studentTransfers.createdAt)),
      ]);
      return {
        incoming: incoming.map((t) => toDto(t, "to")),
        outgoing: outgoing.map((t) => toDto(t, "from")),
      };
    },
  );

  /** Cuántos traslados esperan que este centro los reciba (el número del menú). */
  app.get("/transfers/pending-count", office, async (request): Promise<{ count: number }> => {
    const [row] = await db
      .select({ count: count() })
      .from(studentTransfers)
      .where(
        and(eq(studentTransfers.toSchoolId, tenantOf(request)), eq(studentTransfers.status, "pendiente")),
      );
    return { count: row?.count ?? 0 };
  });

  /** Un traslado de este centro (de salida o de entrada), por ejemplo para imprimir su constancia. */
  app.get("/transfers/:id", office, async (request): Promise<TransferDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const [row] = await db
      .select()
      .from(studentTransfers)
      .where(
        and(
          eq(studentTransfers.id, id),
          or(eq(studentTransfers.fromSchoolId, schoolId), eq(studentTransfers.toSchoolId, schoolId)),
        ),
      );
    if (!row) throw notFound("Traslado no encontrado");
    return toDto(row, row.fromSchoolId === schoolId ? "from" : "to");
  });

  /** Recibir: el alumno queda en este centro (nuevo o el que ya tenía), con sus responsables y matriculado. */
  app.post("/transfers/:id/receive", office, async (request): Promise<TransferDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const { sectionId } = parseOrThrow(receiveTransferSchema, request.body);
    const received = await db.transaction(async (tx) => {
      const [transfer] = await tx
        .select()
        .from(studentTransfers)
        .where(and(eq(studentTransfers.id, id), eq(studentTransfers.toSchoolId, schoolId)))
        .for("update");
      if (!transfer) throw notFound("Traslado no encontrado");
      if (transfer.status !== "pendiente") throw conflict("Este traslado ya no está pendiente");
      const s = transfer.snapshot.student;
      const [existing] = s.nationalId
        ? await tx
            .select()
            .from(students)
            .where(and(eq(students.schoolId, schoolId), eq(students.nationalId, s.nationalId)))
        : [];
      const student =
        existing ??
        (await insertStudent(tx, schoolId, {
          firstNames: s.firstNames,
          lastNames: s.lastNames,
          nationalId: s.nationalId ?? undefined,
          birthDate: s.birthDate ?? undefined,
          sex: s.sex ?? undefined,
          medicalNotes: s.medicalNotes ?? undefined,
          notes: `Trasladado de ${transfer.fromSchoolName}.`,
          previousSchool: transfer.fromSchoolName,
        }));
      const linked = await tx
        .select()
        .from(studentGuardians)
        .where(and(eq(studentGuardians.schoolId, schoolId), eq(studentGuardians.studentId, student.id)));
      for (const g of transfer.snapshot.guardians) {
        const { guardian } = await findOrCreateGuardian(tx, schoolId, {
          fullName: g.fullName,
          nationalId: g.nationalId ?? undefined,
          phone: g.phone ?? undefined,
          email: g.email ?? undefined,
        });
        if (linked.some((l) => l.guardianId === guardian.id)) continue;
        await tx.insert(studentGuardians).values({
          schoolId,
          studentId: student.id,
          guardianId: guardian.id,
          relationship: g.relationship,
          // El principal viene del centro de origen, salvo que el alumno ya tuviera uno aquí.
          isPrimary: g.isPrimary && !linked.some((l) => l.isPrimary),
        });
      }
      await enrollStudent(tx, { schoolId, studentId: student.id, sectionId, today: today() });
      const [row] = await tx
        .update(studentTransfers)
        .set({ status: "recibido", toStudentId: student.id, receivedAt: new Date() })
        .where(eq(studentTransfers.id, id))
        .returning();
      await audit(tx, request, {
        action: "student.transfer_received",
        entityType: "student",
        entityId: student.id,
        data: { from: transfer.fromSchoolName },
      });
      return row ?? transfer;
    });
    return toDto(received, "to");
  });

  /**
   * El centro de origen anula un traslado que todavía no recibieron (o uno a un centro sin CONECTA,
   * registrado por error): el alumno vuelve a su sección.
   */
  app.post("/transfers/:id/cancel", office, async (request): Promise<TransferDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const row = await db.transaction(async (tx) => {
      const [cancelled] = await tx
        .update(studentTransfers)
        .set({ status: "cancelado" })
        .where(
          and(
            eq(studentTransfers.id, id),
            eq(studentTransfers.fromSchoolId, schoolId),
            inArray(studentTransfers.status, ["pendiente", "externo"]),
          ),
        )
        .returning();
      if (!cancelled) throw notFound("Traslado pendiente no encontrado");
      const restored = await restoreEnrollment(tx, cancelled);
      await audit(tx, request, {
        action: "student.transfer_cancelled",
        entityType: "student",
        entityId: cancelled.fromStudentId,
        data: { to: cancelled.toSchoolName, restored },
      });
      return cancelled;
    });
    return toDto(row, "from");
  });

  /**
   * El centro de destino no lo recibe (le llegó por error, no tiene cupo…): queda «no recibido» con el
   * motivo, que ve el centro de origen, y allá el alumno vuelve a su sección.
   */
  app.post("/transfers/:id/reject", office, async (request): Promise<TransferDto> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const { reason } = parseOrThrow(rejectTransferSchema, request.body);
    const row = await db.transaction(async (tx) => {
      const [rejected] = await tx
        .update(studentTransfers)
        .set({ status: "rechazado", rejectReason: reason, receivedAt: new Date() })
        .where(
          and(
            eq(studentTransfers.id, id),
            eq(studentTransfers.toSchoolId, schoolId),
            eq(studentTransfers.status, "pendiente"),
          ),
        )
        .returning();
      if (!rejected) throw notFound("Traslado pendiente no encontrado");
      const restored = await restoreEnrollment(tx, rejected);
      await audit(tx, request, {
        action: "student.transfer_rejected",
        entityType: "transfer",
        entityId: rejected.id,
        data: { from: rejected.fromSchoolName, reason, restored },
      });
      return rejected;
    });
    return toDto(row, "to");
  });

  /** Traslados de un alumno de este centro: de dónde vino (con su historial) o a dónde se fue. */
  app.get("/students/:id/transfers", office, async (request): Promise<TransferDto[]> => {
    const schoolId = tenantOf(request);
    const { id } = parseOrThrow(idParams, request.params);
    const rows = await db
      .select()
      .from(studentTransfers)
      .where(
        or(
          and(eq(studentTransfers.fromSchoolId, schoolId), eq(studentTransfers.fromStudentId, id)),
          and(eq(studentTransfers.toSchoolId, schoolId), eq(studentTransfers.toStudentId, id)),
        ),
      )
      .orderBy(desc(studentTransfers.createdAt));
    return rows.map((t) => toDto(t, t.fromSchoolId === schoolId ? "from" : "to"));
  });
}
