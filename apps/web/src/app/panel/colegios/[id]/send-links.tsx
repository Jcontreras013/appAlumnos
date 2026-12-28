import { type PlatformSchoolDetailDto, whatsappLink } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { mailtoLink } from "../platform";

/**
 * Lo que va arriba de cada documento (no se imprime): volver a la ficha, guardar el PDF y mandarlo por
 * WhatsApp o correo con el mensaje escrito. El PDF se adjunta a mano: el navegador lo guarda.
 */
export function SendBar({
  detail,
  subject,
  message,
}: {
  detail: PlatformSchoolDetailDto;
  subject: string;
  message: string;
}) {
  const { contact, school } = detail;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/panel/colegios/${school.id}` as Route}
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← Ficha de {school.name}
        </Link>
        <div className="flex flex-wrap gap-2">
          {contact?.contactPhone && (
            <a
              href={whatsappLink(contact.contactPhone, message)}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
            >
              WhatsApp
            </a>
          )}
          {contact?.contactEmail && (
            <a href={mailtoLink(contact.contactEmail, subject, message)} className="btn-secondary">
              Correo
            </a>
          )}
          <PrintButton label="Guardar PDF" />
        </div>
      </div>
      <p className="text-xs text-slate-500">
        «Guardar PDF» abre la impresión: elige «Guardar como PDF» y adjúntalo en WhatsApp o en el correo.
        {!contact?.contactPhone &&
          !contact?.contactEmail &&
          " Agrega el contacto en la ficha para mandarlo desde aquí."}
      </p>
    </div>
  );
}
