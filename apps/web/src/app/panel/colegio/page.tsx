import { formatRtn } from "@escolar/shared";
import type { Metadata } from "next";
import { SchoolLogo } from "@/components/school-logo";
import { SettingsBack } from "@/components/settings-back";
import { requireRole } from "@/lib/dal";
import { removeLogoAction } from "./actions";
import { BrandColorForm } from "./color-form";
import { LogoForm } from "./logo-form";

export const metadata: Metadata = { title: "Datos del centro" };

export default async function SchoolSettingsPage() {
  const { school } = await requireRole("admin");
  if (!school) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <SettingsBack />
        <h1 className="titulo-pagina mt-2">Datos del centro</h1>
        <p className="mt-1 text-sm text-slate-500">
          El logo y el color aparecen en el panel de todo el personal, las familias y los alumnos, y el logo
          también en los documentos en PDF.
        </p>
      </div>

      <section className="card flex flex-wrap items-center gap-5 p-5">
        <SchoolLogo school={school} className="size-24" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-slate-900">{school.name}</p>
          <p className="text-sm text-slate-500">RTN {formatRtn(school.rtn)}</p>
          <p className="font-mono text-xs text-slate-400">{school.slug}</p>
        </div>
        {school.logoVersion && (
          <form action={removeLogoAction}>
            <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-red-700">
              Quitar logo
            </button>
          </form>
        )}
      </section>

      <section className="card p-5">
        <h2 className="mb-4 text-[17px] font-bold tracking-tight text-slate-900">
          {school.logoVersion ? "Cambiar logo" : "Subir logo"}
        </h2>
        <LogoForm />
      </section>

      <section className="card p-5">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Color del colegio</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">
          Elige el color que más se parezca al de su escudo o uniforme. Toque uno para verlo antes de guardar.
        </p>
        <BrandColorForm current={school.brandColor ?? null} />
      </section>
    </div>
  );
}
