import {
  FOLLOW_UP_LABELS,
  formatDay,
  formatNationalId,
  formatPhone,
  RELATIONSHIP_LABELS,
  SEX_LABELS,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { deleteFollowUpAction } from "@/app/panel/seguimiento/actions";
import { cancelTransferAction } from "@/app/panel/traslados/actions";
import { SendTransferForm } from "@/app/panel/traslados/forms";
import { ReportIncidentForm } from "@/components/conduct-forms";
import { IncidentCard } from "@/components/conduct-incident";
import { FollowUpEditor } from "@/components/follow-up-editor";
import { StudentPhoto } from "@/components/student-photo";
import { TransferHistory } from "@/components/transfer-history";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { removeGuardianAction, setPrimaryGuardianAction } from "../actions";
import { GuardianEditor } from "./guardian-editor";
import { StudentPhotoEditor } from "./photo-editor";
import { PortalAccess } from "./portal-access";
import { StudentAccess } from "./student-access";
import { AddGuardianForm, EnrollForm, StudentDataForm, TransferForm, WithdrawForm } from "./student-forms";

export const metadata: Metadata = { title: "Ficha del alumno" };

function ageFrom(birthDate: string | null): string | null {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = todayInHonduras().split("-").map(Number) as [number, number, number];
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return `${age} ${age === 1 ? "año" : "años"}`;
}

export default async function StudentPage({ params, searchParams }: PageProps<"/panel/alumnos/[id]">) {
  const session = await requireRole("admin", "secretaria", "coordinador", "docente");
  const role = session.user.role;
  // Un maestro llega aquí cuando la dirección le delegó algo. Con la matrícula registra, matricula en
  // sus secciones y corrige datos. Con la entrega de credenciales crea las cuentas que faltan a los
  // alumnos de sus secciones y a sus familias, con los datos de la ficha. Retiros, traslados, nuevas
  // contraseñas y quitar accesos siguen en la oficina.
  const teacher = role === "docente";
  const settings = teacher ? await academic.enrollmentSettings(session.accessToken) : null;
  if (teacher && !settings?.teachersEnroll && !settings?.teachersGiveAccess) notFound();
  const canEdit = role === "admin" || role === "secretaria";
  const canEditData = canEdit || (teacher && Boolean(settings?.teachersEnroll));
  const { id } = await params;
  const { nuevo, recibido } = await searchParams;

  const canFollowUp = role === "admin" || role === "coordinador";
  const [student, years, allSections, followUps, transfers, transferTargets, conduct] = await Promise.all([
    academic.getStudent(session.accessToken, id).catch((err) => {
      if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
      throw err;
    }),
    academic.listYears(session.accessToken),
    academic.listSections(session.accessToken),
    teacher ? Promise.resolve([]) : academic.listFollowUps(session.accessToken, id).catch(() => []),
    canEdit ? academic.studentTransfers(session.accessToken, id).catch(() => []) : Promise.resolve([]),
    canEdit ? identity.transferTargets(session.accessToken).catch(() => []) : Promise.resolve([]),
    teacher ? Promise.resolve([]) : academic.studentConduct(session.accessToken, id).catch(() => []),
  ]);
  const sections = teacher ? allSections.filter((s) => settings?.mySectionIds.includes(s.id)) : allSections;
  // Conducta: la coordinación y la dirección reportan y deciden; la suspensión y la expulsión, solo la dirección.
  const conductCan = {
    measure: session.user.role === "admin" || session.user.role === "coordinador",
    suspendOrExpel: session.user.role === "admin",
  };
  const cameFrom = transfers.find((t) => t.direction === "entrada" && t.status === "recibido");
  const leaving = transfers.find((t) => t.direction === "salida" && t.status === "pendiente");
  // El último traslado de salida (vienen del más nuevo al más viejo): a un centro sin CONECTA, o uno
  // que el otro centro no recibió.
  const lastOut = transfers.find((t) => t.direction === "salida");
  const goneExternal = lastOut?.status === "externo" ? lastOut : null;
  const rejected = lastOut?.status === "rechazado" ? lastOut : null;
  const currentYear = years.find((y) => y.isCurrent);
  const current = student.enrollments.find((e) => e.schoolYearId === currentYear?.id);
  const sectionOptions = sections
    .filter((s) => s.id !== current?.sectionId || current?.status !== "activa")
    .map((s) => {
      const full = s.capacity !== null && s.enrolledCount >= s.capacity;
      return {
        value: s.id,
        label: `${s.label} (${s.enrolledCount}${s.capacity !== null ? `/${s.capacity}` : ""})${full ? " — llena" : ""}`,
      };
    });
  const target = current ? { studentId: student.id, enrollmentId: current.id } : null;
  // El maestro entrega credenciales solo a los alumnos matriculados en sus secciones (y a sus familias).
  const canGiveAccess =
    canEdit ||
    (teacher &&
      Boolean(settings?.teachersGiveAccess) &&
      current?.status === "activa" &&
      Boolean(settings?.mySectionIds.includes(current.sectionId)));
  const age = ageFrom(student.birthDate);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/alumnos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Alumnos
        </Link>
        <div className="mt-3 flex items-start gap-4 sm:gap-5">
          {canEdit ? (
            <StudentPhotoEditor
              id={student.id}
              name={`${student.firstNames} ${student.lastNames}`}
              photoVersion={student.photoVersion}
            />
          ) : (
            <StudentPhoto
              id={student.id}
              name={`${student.firstNames} ${student.lastNames}`}
              photoVersion={student.photoVersion}
              size="xl"
            />
          )}
          <div className="min-w-0 flex-1 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold text-slate-900">
                {student.firstNames} {student.lastNames}
              </h1>
              {current?.status === "activa" ? (
                <>
                  <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-medium text-brand-700">
                    {current.sectionLabel}
                  </span>
                  {!teacher && (
                    <Link
                      href={`/panel/alumnos/${student.id}/boleta`}
                      className="btn-secondary px-3 py-1 text-xs"
                    >
                      Boleta
                    </Link>
                  )}
                  {canEdit && (
                    <Link
                      href={`/panel/alumnos/${student.id}/constancia`}
                      className="btn-secondary px-3 py-1 text-xs"
                    >
                      Constancia de matrícula
                    </Link>
                  )}
                  {canEdit && (
                    <Link
                      href={`/panel/alumnos/${student.id}/finiquito`}
                      className="btn-secondary px-3 py-1 text-xs"
                    >
                      Finiquito de graduación
                    </Link>
                  )}
                </>
              ) : (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-sm font-medium text-amber-800">
                  {current ? "Retirado este año" : "Sin matrícula este año"}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {[
                student.nationalId && `Identidad ${formatNationalId(student.nationalId)}`,
                age,
                student.sex && SEX_LABELS[student.sex],
                student.previousSchool && `Viene de ${student.previousSchool}`,
              ]
                .filter(Boolean)
                .join(" · ") || "Sin datos de identidad"}
            </p>
          </div>
        </div>
      </div>

      {nuevo && (
        <div
          role="status"
          className="rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900"
        >
          Alumno registrado.
          {student.siblings.length > 0 &&
            ` Quedó en la misma familia que ${student.siblings.map((s) => s.fullName).join(", ")}.`}
        </div>
      )}

      {recibido && cameFrom && (
        <div
          role="status"
          className="space-y-1 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900"
        >
          <p className="font-semibold">
            Recibido de {cameFrom.fromSchoolName} y matriculado en {current?.sectionLabel ?? "su sección"}.
          </p>
          <p>
            {student.selfResponsible
              ? "Paso siguiente: su cuenta era del centro anterior. En «Cuenta del aula virtual» créale la de este centro."
              : "Paso siguiente: dar acceso a la familia. Su usuario era del centro anterior; en «Responsables» toca «Dar acceso al portal de familias» para que vean sus notas aquí."}
          </p>
        </div>
      )}

      {rejected && current?.status === "activa" && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <strong className="font-semibold">{rejected.toSchoolName} no recibió el traslado</strong>
          {rejected.rejectReason && `: «${rejected.rejectReason}»`}. El alumno volvió a su sección.
        </div>
      )}

      {student.medicalNotes && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong className="font-semibold">Salud:</strong> {student.medicalNotes}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Matrícula ${currentYear ? currentYear.name : ""}`}>
          {!currentYear ? (
            <p className="text-sm text-slate-500">No hay un año lectivo vigente configurado.</p>
          ) : current?.status === "activa" && target ? (
            <div className="space-y-5">
              <p className="text-sm text-slate-700">
                Matriculado en <strong>{current.sectionLabel}</strong> desde el{" "}
                {formatDay(current.enrolledOn)}.
              </p>
              {canEdit && (
                <>
                  <Collapsible summary="Cambiar de sección">
                    <TransferForm target={target} sections={sectionOptions} />
                  </Collapsible>
                  <Collapsible summary="Registrar retiro">
                    <WithdrawForm target={target} />
                  </Collapsible>
                  <Collapsible summary="Trasladar a otro centro">
                    <SendTransferForm
                      studentId={student.id}
                      schools={transferTargets.map((t) => {
                        const where = [t.districtName, t.departmentName].filter(Boolean).join(", ");
                        return { value: t.id, label: where ? `${t.name} (${where})` : t.name };
                      })}
                    />
                  </Collapsible>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {current && (
                <p className="text-sm text-slate-600">
                  {current.withdrawKind === "desertor" ? "Desertó el" : "Retirado el"}{" "}
                  {formatDay(current.withdrawnOn)}: {current.withdrawReason}
                </p>
              )}
              {leaving && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <span>Traslado pendiente: {leaving.toSchoolName} todavía no lo recibe.</span>
                  <Link
                    href={`/panel/traslados/${leaving.id}/constancia`}
                    className="text-xs font-semibold underline"
                  >
                    Constancia de traslado
                  </Link>
                  <form action={cancelTransferAction}>
                    <input type="hidden" name="id" value={leaving.id} />
                    <button type="submit" className="text-xs font-semibold underline">
                      Anular traslado
                    </button>
                  </form>
                </div>
              )}
              {goneExternal && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <p>
                    Se trasladó a <strong>{goneExternal.toSchoolName}</strong> (no usa CONECTA) el{" "}
                    {formatDay(goneExternal.date)}. Entrega a la familia la constancia firmada y sellada.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href={`/panel/traslados/${goneExternal.id}/constancia`}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      Imprimir constancia de traslado
                    </Link>
                    <form action={cancelTransferAction}>
                      <input type="hidden" name="id" value={goneExternal.id} />
                      <button
                        type="submit"
                        className="text-xs font-semibold text-slate-500 underline hover:text-red-700"
                      >
                        Anular (fue un error)
                      </button>
                    </form>
                  </div>
                </div>
              )}
              {canEditData &&
                (sectionOptions.length ? (
                  <EnrollForm studentId={student.id} sections={sectionOptions} />
                ) : (
                  <p className="text-sm text-slate-500">
                    {teacher
                      ? "No tienes secciones asignadas este año."
                      : "No hay secciones en el año vigente."}
                  </p>
                ))}
            </div>
          )}

          {student.enrollments.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Historial</h3>
              <ul className="space-y-1 text-sm">
                {student.enrollments.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span>
                      {e.schoolYearName} · {e.sectionLabel}
                    </span>
                    <span className={e.status === "activa" ? "text-brand-700" : "text-slate-400"}>
                      {e.status === "activa"
                        ? "Activa"
                        : `${e.withdrawKind === "desertor" ? "Desertó el" : "Retirado el"} ${formatDay(e.withdrawnOn)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Responsables">
          {student.selfResponsible && (
            <p className="mb-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
              <strong>Responde por sí mismo.</strong> Con su cuenta del aula virtual ve sus cobros, paga y
              descarga sus recibos.{student.guardians.length === 0 && " No necesita responsable registrado."}
            </p>
          )}
          <ul className="divide-y divide-slate-100">
            {student.guardians.map((g) => (
              <li key={g.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-slate-900">
                    {g.fullName}{" "}
                    <span className="font-normal text-slate-500">
                      · {RELATIONSHIP_LABELS[g.relationship]}
                    </span>
                    {g.isPrimary && (
                      <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
                        Principal
                      </span>
                    )}
                  </p>
                  {canEditData && !g.isPrimary && (
                    <div className="flex gap-3">
                      <form action={setPrimaryGuardianAction}>
                        <input type="hidden" name="studentId" value={student.id} />
                        <input type="hidden" name="guardianId" value={g.id} />
                        <button
                          type="submit"
                          className="text-xs font-semibold text-brand-700 hover:underline"
                        >
                          Hacer principal
                        </button>
                      </form>
                      <form action={removeGuardianAction}>
                        <input type="hidden" name="studentId" value={student.id} />
                        <input type="hidden" name="guardianId" value={g.id} />
                        <button
                          type="submit"
                          className="text-xs font-semibold text-slate-500 hover:text-red-700"
                        >
                          Quitar
                        </button>
                      </form>
                    </div>
                  )}
                </div>
                <p className="mt-0.5 text-sm tabular-nums text-slate-500">
                  {[g.phone && formatPhone(g.phone), g.email, g.nationalId && formatNationalId(g.nationalId)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {canEditData && (
                  <div className="mt-1">
                    <GuardianEditor studentId={student.id} guardian={g} />
                  </div>
                )}
                {canGiveAccess && (
                  <PortalAccess
                    studentId={student.id}
                    guardian={g}
                    schoolName={session.school?.name ?? ""}
                    byTeacher={teacher}
                  />
                )}
              </li>
            ))}
          </ul>
          {canEditData && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <Collapsible summary="Agregar otro responsable">
                <AddGuardianForm studentId={student.id} />
              </Collapsible>
            </div>
          )}
          {student.siblings.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-4 text-sm">
              <span className="text-slate-500">Hermanos en el centro: </span>
              {student.siblings.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && ", "}
                  <Link
                    href={`/panel/alumnos/${s.id}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {s.fullName}
                  </Link>
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>

      {canGiveAccess && (
        <Card title="Cuenta del aula virtual">
          <StudentAccess student={student} byTeacher={teacher} />
        </Card>
      )}

      {cameFrom && (
        <Card title="Traslado">
          <TransferHistory transfer={cameFrom} />
        </Card>
      )}

      {(followUps.length > 0 || canFollowUp) && (
        <Card title="Seguimiento">
          {followUps.length === 0 ? (
            <p className="text-sm text-slate-500">
              Sin anotaciones. Si el alumno está en riesgo, registra aquí lo que se hizo y lo que se acordó.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {followUps.map((f) => (
                <li key={f.id} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {FOLLOW_UP_LABELS[f.kind]}{" "}
                      <span className="font-normal text-slate-500">
                        · {formatDay(f.date)} · {f.authorName}
                      </span>
                    </p>
                    {f.canDelete && canFollowUp && (
                      <form action={deleteFollowUpAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <input type="hidden" name="studentId" value={student.id} />
                        <button
                          type="submit"
                          className="text-xs font-semibold text-slate-500 hover:text-red-700"
                        >
                          Borrar
                        </button>
                      </form>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{f.notes}</p>
                </li>
              ))}
            </ul>
          )}
          {canFollowUp && (
            <div className="mt-3">
              <FollowUpEditor
                studentId={student.id}
                studentName={`${student.firstNames} ${student.lastNames}`}
              />
            </div>
          )}
        </Card>
      )}

      {(conduct.length > 0 || conductCan.measure) && (
        <Card title="Conducta">
          {conduct.length === 0 ? (
            <p className="text-sm text-slate-500">Sin incidentes de conducta registrados.</p>
          ) : (
            <ul className="-mx-5 -mt-2 divide-y divide-slate-100">
              {conduct.map((i) => (
                <li key={i.id}>
                  <IncidentCard incident={i} can={conductCan} today={todayInHonduras()} />
                </li>
              ))}
            </ul>
          )}
          {conductCan.measure && current?.status === "activa" && (
            <details className="mt-3 rounded-lg border border-slate-200">
              <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Reportar un incidente
              </summary>
              <div className="border-t border-slate-200 p-3">
                <ReportIncidentForm
                  student={{ id: student.id, name: `${student.firstNames} ${student.lastNames}` }}
                  today={todayInHonduras()}
                />
              </div>
            </details>
          )}
        </Card>
      )}

      {canEditData ? (
        <Card title="Datos del alumno">
          <StudentDataForm student={student} />
        </Card>
      ) : (
        student.notes && (
          <Card title="Observaciones">
            <p className="text-sm text-slate-700">{student.notes}</p>
          </Card>
        )
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="mb-4 font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Collapsible({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg border border-slate-200">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
        {summary}
      </summary>
      <div className="border-t border-slate-200 p-3">{children}</div>
    </details>
  );
}
