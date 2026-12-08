import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academic } from "@/lib/academic";
import { AdmissionForm } from "./admission-form";
import { findPublicSchool } from "./school";

export async function generateMetadata({ params }: PageProps<"/admision/[slug]">): Promise<Metadata> {
  const school = await findPublicSchool((await params).slug);
  return { title: school ? `Admisión · ${school.name}` : "Admisión" };
}

/** Solicitud de admisión en línea para familias nuevas (sin cuenta). */
export default async function AdmissionPage({ params }: PageProps<"/admision/[slug]">) {
  const school = await findPublicSchool((await params).slug);
  if (!school) notFound();
  const info = await academic.publicAdmission(school.id).catch(() => null);

  if (!info?.open) {
    return (
      <div className="card space-y-3 p-6 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Admisiones cerradas por ahora</h1>
        <p className="text-sm text-slate-600">
          {school.name} no está recibiendo solicitudes en línea en este momento. Comunícate con el centro para
          más información.
        </p>
        <Link href={`/admision/${school.slug}/estado` as Route} className="text-sm text-brand-700 underline">
          ¿Ya enviaste una solicitud? Mira cómo va
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Solicitud de admisión {info.schoolYearName}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Llena los datos del alumno y de la persona responsable. Al terminar recibirás un código para subir
          los documentos y ver la respuesta del centro.
        </p>
      </div>
      {info.intro && <p className="whitespace-pre-line text-sm text-slate-700">{info.intro}</p>}
      {info.requirements && (
        <div className="rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900">
          <p className="font-medium">Lo que pide el centro</p>
          <p className="mt-1 whitespace-pre-line">{info.requirements}</p>
        </div>
      )}
      <AdmissionForm slug={school.slug} schoolName={school.name} grades={info.grades} />
    </div>
  );
}
