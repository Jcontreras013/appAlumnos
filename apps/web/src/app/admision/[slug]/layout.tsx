import { brandCssVariables } from "@escolar/shared";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { APP_NAME } from "@/lib/brand";
import { findPublicSchool, publicLogoUrl } from "./school";

/** Páginas públicas de admisión de un centro: con su logo y su color, sin iniciar sesión. */
export default async function AdmissionLayout({ children, params }: LayoutProps<"/admision/[slug]">) {
  const { slug } = await params;
  const school = await findPublicSchool(slug);
  if (!school) notFound();
  const logo = publicLogoUrl(school);
  const initials = school.name
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <div className="min-h-dvh bg-slate-50">
      {/* El color del colegio: valores de una lista cerrada (BRAND_COLORS), nunca texto libre. */}
      {school.brandColor && <style>{`:root{${brandCssVariables(school.brandColor)}}`}</style>}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4 sm:px-6">
          {logo ? (
            // biome-ignore lint/performance/noImgElement: logo público servido por la propia página
            <img
              src={logo}
              alt={`Logo de ${school.name}`}
              className="size-12 shrink-0 rounded-lg object-contain"
            />
          ) : (
            <span
              className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-100 text-base font-bold text-brand-800"
              aria-hidden="true"
            >
              {initials || "C"}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-base leading-tight font-semibold text-slate-900 sm:text-lg">{school.name}</p>
            <nav className="mt-1 flex flex-wrap gap-x-3 text-sm">
              <Link href={`/admision/${school.slug}` as Route} className="text-brand-700 hover:underline">
                Solicitud de admisión
              </Link>
              <Link
                href={`/admision/${school.slug}/estado` as Route}
                className="text-brand-700 hover:underline"
              >
                Ver cómo va mi solicitud
              </Link>
            </nav>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6">{children}</main>
      <footer className="mx-auto max-w-2xl px-4 pb-8 text-xs text-slate-500 sm:px-6">
        Página de {school.name} en {APP_NAME}.{" "}
        <Link href="/privacidad" className="underline">
          Privacidad y datos personales
        </Link>
      </footer>
    </div>
  );
}
