import { formatLempiras, formatNationalId, MONTH_NAMES, todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { SchoolLogo } from "@/components/school-logo";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Finiquito de graduación" };

/**
 * Finiquito de graduación: constancia de que el alumno canceló todo lo que debía al centro y queda apto
 * para graduarse. No se emite mientras tenga cargos pendientes en cualquier año.
 */
export default async function GraduationClearancePage({
  params,
}: PageProps<"/panel/alumnos/[id]/finiquito">) {
  const session = await requireRole("admin", "secretaria");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [student, account] = await Promise.all([
    academic.getStudent(session.accessToken, id),
    academic.studentAccount(session.accessToken, id),
  ]).catch((err) => {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  // La matrícula del año más reciente: la activa, o la última que tuvo.
  const enrollment =
    student.enrollments.find((e) => e.status === "activa") ??
    [...student.enrollments].sort((a, b) => b.schoolYearName.localeCompare(a.schoolYearName))[0];
  const school = session.school;
  const today = todayInHonduras();
  const [year, month, day] = today.split("-").map(Number) as [number, number, number];
  const name = `${student.firstNames} ${student.lastNames}`;
  const apto = student.sex === "F" ? "apta" : student.sex === "M" ? "apto" : "apto(a)";
  const cleared = account.pendingCents === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/panel/alumnos/${id}`} className="text-sm text-slate-500 hover:text-slate-900">
          ← Ficha del alumno
        </Link>
        {enrollment && cleared && <PrintButton />}
      </div>
      {!enrollment ? (
        <p role="alert" className="card p-6 text-sm text-slate-700">
          {name} no tiene matrícula registrada: no se puede extender el finiquito.
        </p>
      ) : !cleared ? (
        <div role="alert" className="card space-y-2 p-6 text-sm text-slate-700">
          <p>
            {name} tiene cargos pendientes por <strong>{formatLempiras(account.pendingCents)}</strong>. El
            finiquito de graduación solo se emite cuando no debe nada en ningún año.
          </p>
          <p>
            Revisa el estado de cuenta en{" "}
            <Link href="/panel/pagos" className="font-semibold text-brand-700 hover:underline">
              Pagos
            </Link>
            .
          </p>
        </div>
      ) : (
        <article className="card mx-auto max-w-3xl space-y-8 p-8 text-slate-900 print:border-0 print:shadow-none sm:p-12">
          <header className="flex items-center gap-4 border-b border-slate-200 pb-4">
            {school && <SchoolLogo school={school} className="size-16" />}
            <div>
              <p className="text-lg font-semibold">{school?.name}</p>
              {school?.code && <p className="text-sm text-slate-600">Código del centro: {school.code}</p>}
            </div>
          </header>
          <h1 className="text-center text-xl font-bold uppercase tracking-wide">Finiquito de graduación</h1>
          <p className="text-justify leading-8">
            La Dirección del centro educativo <strong>{school?.name}</strong> hace constar que{" "}
            <strong>{name}</strong>
            {student.nationalId && (
              <>
                , con número de identidad <strong>{formatNationalId(student.nationalId)}</strong>
              </>
            )}
            , cursó <strong>{enrollment.sectionLabel}</strong> en el año lectivo{" "}
            <strong>{enrollment.schoolYearName}</strong>, y ha cancelado en su totalidad sus obligaciones
            económicas con el centro. Queda <strong>{apto} para graduarse</strong>.
          </p>
          <p className="text-justify leading-8">
            Y para los fines que a la persona interesada convengan, se extiende la presente a los {day} días
            del mes de {MONTH_NAMES[month - 1]} de {year}.
          </p>
          <div className="grid grid-cols-2 gap-12 pt-16 text-center text-sm">
            <div className="border-t border-slate-400 pt-2">Director(a)</div>
            <div className="border-t border-slate-400 pt-2">Secretario(a)</div>
          </div>
          <p className="text-center text-xs text-slate-500">Sello del centro</p>
        </article>
      )}
    </div>
  );
}
