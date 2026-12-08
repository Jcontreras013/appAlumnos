import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ReportCard } from "@/components/report-card";
import { ReportCardLanguageSwitch, reportCardLanguageOf } from "@/components/report-card-language";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Boleta" };

export default async function StaffReportCardPage({
  params,
  searchParams,
}: PageProps<"/panel/alumnos/[id]/boleta">) {
  const session = await requireRole("admin", "coordinador", "secretaria");
  const { id } = await params;
  const language = reportCardLanguageOf(await searchParams);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const child = await academic.reportCard(session.accessToken, id).catch((err) => {
    if (err instanceof ServiceError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/panel/alumnos/${id}`} className="text-sm text-slate-500 hover:text-slate-900">
          ← Ficha del alumno
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {child.student.sectionId && (
            <Link
              href={`/panel/observaciones?seccion=${child.student.sectionId}`}
              className="text-sm font-semibold text-brand-700 hover:underline"
            >
              Observaciones de la sección
            </Link>
          )}
          <ReportCardLanguageSwitch base={`/panel/alumnos/${id}/boleta`} current={language} />
          <PrintButton />
        </div>
      </div>
      <ReportCard child={child} school={session.school} language={language} />
    </div>
  );
}
