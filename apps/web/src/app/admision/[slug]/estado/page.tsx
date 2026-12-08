import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findPublicSchool } from "../school";
import { LookupForm } from "./lookup-form";

export async function generateMetadata({ params }: PageProps<"/admision/[slug]/estado">): Promise<Metadata> {
  const school = await findPublicSchool((await params).slug);
  return { title: school ? `Mi solicitud · ${school.name}` : "Mi solicitud" };
}

/** La familia ve cómo va su solicitud y sube los documentos que falten. */
export default async function AdmissionStatusPage({ params }: PageProps<"/admision/[slug]/estado">) {
  const school = await findPublicSchool((await params).slug);
  if (!school) notFound();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">¿Cómo va mi solicitud?</h1>
        <p className="mt-1 text-sm text-slate-600">
          Escribe el código que recibiste al enviar la solicitud y la fecha de nacimiento del alumno.
        </p>
      </div>
      <LookupForm slug={school.slug} />
    </div>
  );
}
