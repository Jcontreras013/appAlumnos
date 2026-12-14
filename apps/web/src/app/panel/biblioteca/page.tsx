import type { Metadata } from "next";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { getPanelT } from "@/lib/i18n/server";
import { AddMaterial } from "./add-material";
import { LibraryBrowser } from "./library-browser";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPanelT()).library.title };
}

export default async function LibraryPage() {
  const session = await requireRole("admin", "coordinador", "secretaria", "docente", "padre", "estudiante");
  const family = session.user.role === "padre" || session.user.role === "estudiante";
  const [items, grades, subjects, all] = await Promise.all([
    academic.library(session.accessToken),
    family ? [] : academic.listGrades(session.accessToken),
    family ? [] : academic.listSubjects(session.accessToken),
    getPanelT(),
  ]);
  const t = all.library;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{t.title}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {family
            ? t.familyIntro
            : "Libros de texto, guías, lecturas y enlaces por grado y materia. Lo que compartas con las familias lo ven los encargados de los alumnos de ese grado."}
        </p>
      </div>

      {!family && (
        <AddMaterial
          grades={grades.map((g) => ({ id: g.id, name: g.name }))}
          subjects={subjects.map((s) => ({ id: s.id, name: s.name }))}
        />
      )}

      <LibraryBrowser items={items} family={family} />
    </div>
  );
}
