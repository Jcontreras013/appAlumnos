import { formatDay, formatNationalId, MONTH_NAMES, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { SchoolLogo } from "@/components/school-logo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Constancia de traslado" };

const pct = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)} %`);

/**
 * Constancia de traslado para imprimir, firmar y sellar: la lleva la familia al nuevo centro (sobre todo
 * si no usa CONECTA). Sale con lo que se copió al registrar el traslado: datos, sección y cómo iba en el
 * año (nota de cada parcial por materia y asistencia).
 */
export default async function TransferCertificatePage({
  params,
}: PageProps<"/panel/traslados/[id]/constancia">) {
  const session = await requireRole("admin", "secretaria");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const transfer = await academic.transferById(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  if (transfer.direction !== "salida" || transfer.status === "cancelado") notFound();

  const school = session.school;
  const { student, history } = transfer.snapshot;
  const name = `${student.firstNames} ${student.lastNames}`;
  const studied = student.sex === "F" ? "alumna" : student.sex === "M" ? "alumno" : "alumno(a)";
  const [year, month, day] = todayInHonduras().split("-").map(Number) as [number, number, number];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={transfer.studentId ? `/panel/alumnos/${transfer.studentId}` : "/panel/traslados"}
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← {transfer.studentId ? "Ficha del alumno" : "Traslados"}
        </Link>
        <PrintButton />
      </div>
      <article className="card mx-auto max-w-3xl space-y-7 p-8 text-slate-900 print:border-0 print:shadow-none sm:p-12">
        <header className="flex items-center gap-4 border-b border-slate-200 pb-4">
          {school && <SchoolLogo school={school} className="size-16" />}
          <div>
            <p className="text-lg font-semibold">{school?.name ?? transfer.fromSchoolName}</p>
            {school?.code && <p className="text-sm text-slate-600">Código del centro: {school.code}</p>}
          </div>
        </header>
        <h1 className="text-center text-xl font-bold uppercase tracking-wide">Constancia de traslado</h1>
        <p className="text-justify leading-8">
          La Dirección del centro educativo <strong>{school?.name ?? transfer.fromSchoolName}</strong> hace
          constar que <strong>{name}</strong>
          {student.nationalId && (
            <>
              , con número de identidad <strong>{formatNationalId(student.nationalId)}</strong>
            </>
          )}
          , fue {studied} de este centro
          {history.sectionLabel && (
            <>
              {" "}
              en <strong>{history.sectionLabel}</strong>
            </>
          )}
          {history.schoolYearName && (
            <>
              {" "}
              durante el año lectivo <strong>{history.schoolYearName}</strong>
            </>
          )}
          , hasta el {formatDay(transfer.date)}, fecha en que se traslada a{" "}
          <strong>{transfer.toSchoolName}</strong>.
        </p>

        {history.subjects.length > 0 ? (
          <div className="space-y-2">
            <p className="font-semibold">Calificaciones del año hasta la fecha del traslado</p>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b-2 border-slate-300">
                  <th className="py-1.5 pr-2 font-semibold">Asignatura</th>
                  {history.periods.map((p) => (
                    <th key={p} className="px-2 py-1.5 text-center font-semibold">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.subjects.map((s) => (
                  <tr key={s.name} className="border-b border-slate-200">
                    <td className="py-1.5 pr-2">{s.name}</td>
                    {s.grades.map((g, i) => (
                      <td key={history.periods[i]} className="px-2 py-1.5 text-center tabular-nums">
                        {g ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-slate-500">«—»: parcial sin notas todavía.</p>
          </div>
        ) : (
          <p className="text-sm text-slate-600">No hay calificaciones registradas este año.</p>
        )}

        <p className="text-sm">
          <span className="font-semibold">Asistencia:</span> {pct(history.attendance.rate)} (
          {history.attendance.absent} ausencias en {history.attendance.days} días registrados).
        </p>
        {transfer.notes && (
          <p className="text-sm">
            <span className="font-semibold">Observaciones:</span> {transfer.notes}
          </p>
        )}

        <p className="text-justify leading-8">
          Y para los fines que a la persona interesada convengan, se extiende la presente a los {day} días del
          mes de {MONTH_NAMES[month - 1]} de {year}.
        </p>
        <div className="grid grid-cols-2 gap-12 pt-14 text-center text-sm">
          <div className="border-t border-slate-400 pt-2">Director(a)</div>
          <div className="border-t border-slate-400 pt-2">Secretario(a)</div>
        </div>
        <p className="text-center text-xs text-slate-500">Sello del centro</p>
      </article>
    </div>
  );
}
