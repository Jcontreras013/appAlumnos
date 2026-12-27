import {
  ADMISSION_DOC_LABELS,
  ADMISSION_STATUS_LABELS,
  formatAdmissionCode,
  formatDate,
  formatDay,
  formatFileSize,
  formatNationalId,
  formatPhone,
  RELATIONSHIP_LABELS,
  SEX_LABELS,
} from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { AdmissionStatusForm, EnrollAdmissionForm } from "../forms";
import { STATUS_TONE } from "../status";

export const metadata: Metadata = { title: "Solicitud de admisión" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="col-span-2 text-slate-900">{children || "—"}</dd>
    </div>
  );
}

export default async function AdmissionDetailPage({ params }: PageProps<"/panel/admisiones/[id]">) {
  const session = await requireRole("admin", "secretaria");
  const { id } = await params;
  const a = await academic.admission(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  const sections =
    a.status === "aceptada" ? await academic.listSections(session.accessToken, a.schoolYearId) : [];
  const schoolName = session.school?.name ?? "el centro";
  const whatsapp = a.guardianPhone
    ? `https://wa.me/504${a.guardianPhone}?text=${encodeURIComponent(
        `Buenos días, le saludamos de ${schoolName} sobre la solicitud de admisión de ${a.studentName} (código ${formatAdmissionCode(a.code)}).`,
      )}`
    : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href={"/panel/admisiones" as Route} className="text-sm text-brand-700 hover:underline">
          ← Admisiones
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="titulo-pagina">{a.studentName}</h1>
          <span className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_TONE[a.status]}`}>
            {ADMISSION_STATUS_LABELS[a.status]}
          </span>
        </div>
        <p className="text-sm text-slate-500">
          {a.gradeName} · Código <span className="font-mono">{formatAdmissionCode(a.code)}</span> · Recibida
          el {formatDate(a.submittedAt)}
          {a.decidedByName && a.decidedAt && ` · Decidió ${a.decidedByName} el ${formatDate(a.decidedAt)}`}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-5">
            <h2 className="mb-2 font-semibold text-slate-900">El alumno</h2>
            <dl className="divide-y divide-slate-100">
              <Row label="Nombres">{a.firstNames}</Row>
              <Row label="Apellidos">{a.lastNames}</Row>
              <Row label="Nacimiento">{formatDay(a.birthDate)}</Row>
              <Row label="Sexo">{SEX_LABELS[a.sex]}</Row>
              <Row label="Identidad">{a.nationalId ? formatNationalId(a.nationalId) : null}</Row>
              <Row label="Viene de">{a.previousSchool}</Row>
              <Row label="Salud">{a.medicalNotes}</Row>
              <Row label="Comentarios">{a.notes}</Row>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-2 font-semibold text-slate-900">Responsable</h2>
            <dl className="divide-y divide-slate-100">
              <Row label="Nombre">{a.guardianName}</Row>
              <Row label="Parentesco">{RELATIONSHIP_LABELS[a.guardianRelationship]}</Row>
              <Row label="Teléfono">
                {a.guardianPhone && (
                  <span className="flex flex-wrap items-center gap-3">
                    <a href={`tel:+504${a.guardianPhone}`} className="text-brand-700 hover:underline">
                      {formatPhone(a.guardianPhone)}
                    </a>
                    {whatsapp && (
                      <a
                        href={whatsapp}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-700 hover:underline"
                      >
                        Escribir por WhatsApp
                      </a>
                    )}
                  </span>
                )}
              </Row>
              <Row label="Correo">{a.guardianEmail}</Row>
              <Row label="Identidad">
                {a.guardianNationalId ? formatNationalId(a.guardianNationalId) : null}
              </Row>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-2 font-semibold text-slate-900">Documentos ({a.documentList.length})</h2>
            {a.documentList.length === 0 ? (
              <p className="text-sm text-slate-500">
                La familia todavía no subió documentos. Puede hacerlo desde «Ver cómo va mi solicitud» con su
                código.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {a.documentList.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{ADMISSION_DOC_LABELS[d.kind]}</span>
                      <span className="text-slate-500">
                        {" "}
                        · {d.fileName} · {formatFileSize(d.size)}
                      </span>
                    </span>
                    <a
                      href={`/panel/admisiones/${a.id}/documento/${d.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-brand-700 hover:underline"
                    >
                      Ver
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {a.status === "matriculada" ? (
            <section className="card space-y-2 p-5">
              <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Matriculado</h2>
              <p className="text-sm text-slate-600">
                El alumno y su responsable ya están en Alumnos y familias.
              </p>
              {a.studentId && (
                <Link href={`/panel/alumnos/${a.studentId}` as Route} className="btn-primary inline-block">
                  Ver ficha del alumno
                </Link>
              )}
            </section>
          ) : (
            <>
              {a.status === "aceptada" && (
                <section className="card space-y-3 p-5">
                  <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Matricular</h2>
                  <p className="text-sm text-slate-600">
                    Crea al alumno con su responsable (si ya es de la familia de otro alumno, se reutiliza) y
                    lo inscribe en la sección.
                  </p>
                  <EnrollAdmissionForm
                    id={a.id}
                    gradeId={a.gradeId}
                    sections={sections.map((s) => ({
                      id: s.id,
                      label: s.label,
                      gradeId: s.gradeId,
                      full: s.capacity !== null && s.enrolledCount >= s.capacity,
                    }))}
                  />
                </section>
              )}
              <section className="card space-y-3 p-5">
                <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Respuesta</h2>
                <AdmissionStatusForm
                  id={a.id}
                  status={a.status}
                  familyMessage={a.familyMessage}
                  staffNotes={a.staffNotes}
                />
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
