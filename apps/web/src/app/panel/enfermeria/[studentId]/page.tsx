import { formatPhone, RELATIONSHIP_LABELS, type Relationship } from "@escolar/shared";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { Fold, FoldTag } from "@/components/fold";
import { NurseVisitList, visitTime } from "@/components/nurse-visits";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";
import { HealthRecordForm, NurseVisitForm } from "../forms";

export const metadata: Metadata = { title: "Ficha de salud" };

const WRITERS = ["enfermeria", "admin", "secretaria"];
const VISIT_WRITERS = ["enfermeria", "admin", "coordinador", "secretaria"];
const REFERRERS = ["enfermeria", "admin", "coordinador", "secretaria"];

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`mt-0.5 whitespace-pre-line text-sm ${value ? "text-slate-900" : "text-slate-400"}`}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

/** La ficha de salud de un alumno, a quién llamar, anotar una visita y las visitas anteriores. */
export default async function HealthRecordPage({ params }: PageProps<"/panel/enfermeria/[studentId]">) {
  const { accessToken, user } = await requireRole(
    "enfermeria",
    "admin",
    "coordinador",
    "secretaria",
    "psicologia",
  );
  const { studentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) notFound();
  const [record, visits] = await Promise.all([
    academic.healthRecord(accessToken, studentId).catch((err) => {
      if (err instanceof ServiceError && err.status === 404) notFound();
      throw err;
    }),
    academic.studentVisits(accessToken, studentId),
  ]);
  const canEdit = WRITERS.includes(user.role);
  const alerts = [record.allergies, record.conditions, record.enrollmentNotes].filter(Boolean);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/enfermeria" className="text-sm text-slate-500 hover:text-slate-900">
          ← Enfermería
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{record.studentName}</h1>
            <p className="text-sm text-slate-500">{record.sectionLabel ?? "Sin matrícula vigente"}</p>
          </div>
          {REFERRERS.includes(user.role) && (
            <Link
              href={
                `/panel/derivaciones?alumno=${studentId}&nombre=${encodeURIComponent(record.studentName)}` as Route
              }
              className="btn-secondary"
            >
              Derivar a psicología
            </Link>
          )}
        </div>
      </div>

      {alerts.length > 0 && (
        <section
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">Tener en cuenta</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {record.allergies && <li>Alergias: {record.allergies}</li>}
            {record.conditions && <li>Condiciones: {record.conditions}</li>}
            {record.enrollmentNotes && <li>Anotado al matricular: {record.enrollmentNotes}</li>}
          </ul>
        </section>
      )}

      <section className="card p-4">
        <h2 className="font-semibold text-slate-900">A quién llamar</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {record.emergencyName && (
            <li className="flex flex-wrap items-center gap-x-3">
              <span className="font-medium text-slate-900">{record.emergencyName}</span>
              <span className="text-xs text-slate-500">Contacto de emergencia</span>
              {record.emergencyPhone && (
                <a href={`tel:${record.emergencyPhone}`} className="text-brand-700 hover:underline">
                  {formatPhone(record.emergencyPhone)}
                </a>
              )}
            </li>
          )}
          {record.guardians.map((g) => (
            <li key={`${g.name}-${g.relationship}`} className="flex flex-wrap items-center gap-x-3">
              <span className="font-medium text-slate-900">{g.name}</span>
              <span className="text-xs text-slate-500">
                {RELATIONSHIP_LABELS[g.relationship as Relationship] ?? g.relationship}
                {g.isPrimary && " · Responsable principal"}
              </span>
              {g.phone ? (
                <a href={`tel:${g.phone}`} className="text-brand-700 hover:underline">
                  {formatPhone(g.phone)}
                </a>
              ) : (
                <span className="text-slate-400">Sin teléfono</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {VISIT_WRITERS.includes(user.role) && (
        <Fold open title="Anotar visita a enfermería">
          <NurseVisitForm studentId={studentId} />
        </Fold>
      )}

      <Fold
        open={!canEdit}
        title="Ficha de salud"
        summary={
          record.updatedAt ? (
            <FoldTag>
              Actualizada {visitTime(record.updatedAt)} por {record.updatedByName}
            </FoldTag>
          ) : (
            <FoldTag tone="alert">Sin llenar</FoldTag>
          )
        }
      >
        {canEdit ? (
          <HealthRecordForm record={record} />
        ) : (
          <dl className="grid gap-4 p-4 sm:grid-cols-2">
            <Item label="Tipo de sangre" value={record.bloodType} />
            <Item label="Seguro médico" value={record.insurance} />
            <Item label="Alergias" value={record.allergies} />
            <Item label="Condiciones" value={record.conditions} />
            <Item label="Medicamentos" value={record.medications} />
            <Item label="Médico de la familia" value={record.doctor} />
            <Item label="Otras notas" value={record.notes} />
          </dl>
        )}
      </Fold>

      <Fold open title="Visitas anteriores" summary={<FoldTag>{visits.length}</FoldTag>}>
        {visits.length === 0 ? (
          <EmptyState kind="listo" title="No ha pasado por enfermería" framed={false} compact />
        ) : (
          <NurseVisitList visits={visits} />
        )}
      </Fold>
    </div>
  );
}
