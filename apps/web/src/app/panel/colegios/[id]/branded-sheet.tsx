import type { PlatformSchoolDetailDto } from "@escolar/shared";
import Image from "next/image";
import type { ReactNode } from "react";

/*
 * Hoja con la marca de Jc-System para lo que el equipo le manda a los colegios (estado de cuenta,
 * recibo, aviso de cobro): encabezado con el logo sobre el azul marino, títulos en violeta y el
 * contacto al pie. Es un documento: sale en blanco también en modo oscuro, con los colores fijos.
 */

export const JC_CONTACT = "Jc-System · Roatán, Islas de la Bahía · WhatsApp +504 8776-4208 · jcsystemhn.com";

export function BrandedSheet({ children }: { children: ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-3xl overflow-hidden rounded-[22px] bg-white text-[#0f172a] shadow-sm ring-1 ring-[#e2e8f0] [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:max-w-none print:rounded-none print:shadow-none print:ring-0">
      <Image
        src="/marca/encabezado-jc-system.png"
        alt="Jc-System · CONECTA"
        width={1344}
        height={288}
        priority
        unoptimized
        className="block h-auto w-full"
      />
      <div className="space-y-6 px-5 py-6 sm:px-8 sm:py-7">{children}</div>
      <footer className="bg-[#071833] px-5 py-3 text-center text-[11.5px] text-[#e6ebf2]">
        {JC_CONTACT}
      </footer>
    </article>
  );
}

/** Título de sección en el violeta de la marca (se lee bien en claro y en oscuro). */
export function SheetTitle({ children, as: Tag = "h2" }: { children: ReactNode; as?: "h1" | "h2" }) {
  return (
    <Tag
      className={
        Tag === "h1"
          ? "text-[26px] font-extrabold tracking-tight text-[#6d7cff]"
          : "text-xs font-bold uppercase tracking-[0.08em] text-[#6d7cff]"
      }
    >
      {children}
    </Tag>
  );
}

/** A quién va el documento: el colegio y su contacto para los cobros. */
export function SheetClient({ detail }: { detail: PlatformSchoolDetailDto }) {
  const { school, contact } = detail;
  const phone = contact?.contactPhone?.replace(/^(\d{4})(\d{4})$/, "$1-$2");
  return (
    <div>
      <SheetTitle>Cliente</SheetTitle>
      <p className="mt-1 text-[15px] font-bold text-[#0f172a]">{school.name}</p>
      <p className="text-sm text-[#475569]">
        {[contact?.contactName, phone, contact?.contactEmail, contact?.city ?? school.districtName]
          .filter(Boolean)
          .join(" · ") || "—"}
      </p>
    </div>
  );
}

/** Lo que va al pie del contenido: cómo pagar o consultar y que no es factura fiscal. */
export function SheetNote({ children }: { children?: ReactNode }) {
  return (
    <div className="space-y-1 border-t border-[#e2e8f0] pt-4 text-xs text-[#64748b]">
      {children}
      <p>Para pagar o consultar su cuenta, escríbanos por WhatsApp al +504 8776-4208.</p>
      <p>Documento informativo de Jc-System: no sustituye la factura fiscal.</p>
    </div>
  );
}
