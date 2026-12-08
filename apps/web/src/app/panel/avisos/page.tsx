import { todayInHonduras } from "@escolar/shared";
import type { Metadata } from "next";
import { z } from "zod";
import { AnnouncementList } from "@/components/announcement-list";
import { EmptyState } from "@/components/empty-state";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { removeAnnouncementAction } from "./actions";
import { AnnouncementForm, type AnnouncementPreset } from "./announcement-form";

/**
 * «Avisar a la familia» y «Pedir cita» (desde seguimiento y Hoy) llegan con el alumno en la dirección:
 * el formulario queda listo para esa familia. El nombre solo se muestra; el servicio revisa el alumno.
 */
function presetFrom(params: Record<string, string | string[] | undefined>): AnnouncementPreset | undefined {
  const studentId = z.uuid().safeParse(params.alumno);
  const name = typeof params.nombre === "string" ? params.nombre.slice(0, 120) : "";
  if (!studentId.success || !name) return undefined;
  // Los nombres pueden venir «Apellidos, Nombres»: el primer nombre va después de la coma.
  const first = (name.includes(",") ? (name.split(",")[1] ?? "") : name).trim().split(" ")[0] || name;
  if (params.tipo === "cita") {
    return {
      studentId: studentId.data,
      studentName: name,
      title: `Cita para hablar de ${first}`,
      body: `Queremos reunirnos con ustedes para conversar sobre cómo va ${first}. Les proponemos el día ___ a las ___, en ___.\n\nSi no pueden, respondan con otra fecha que les quede.`,
      response: "asistencia",
    };
  }
  return { studentId: studentId.data, studentName: name, response: "enterado" };
}

export const metadata: Metadata = { title: "Avisos" };

export default async function AnnouncementsPage({ searchParams }: PageProps<"/panel/avisos">) {
  const session = await requireRole("admin", "coordinador", "secretaria", "docente");
  const preset = presetFrom(await searchParams);
  const teacher = session.user.role === "docente";
  const [items, sections] = await Promise.all([
    academic.announcements(session.accessToken),
    teacher
      ? academic.teacherClasses(session.accessToken).then((classes) => {
          // Sus secciones (no las que cubre por un compañero de licencia), una vez cada una.
          const own = new Map<string, string>();
          for (const c of classes)
            if (!c.substituting) own.set(c.assignment.sectionId, c.assignment.sectionLabel);
          return [...own].map(([value, label]) => ({ value, label }));
        })
      : academic
          .listSections(session.accessToken)
          .then((list) => list.map((s) => ({ value: s.id, label: s.label }))),
  ]);
  const canPublish = !teacher || sections.length > 0;
  const today = todayInHonduras();
  const current = items.filter((a) => a.expiresOn >= today);
  const expired = items.filter((a) => a.expiresOn < today);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Avisos</h1>
        <p className="mt-1 text-sm text-slate-500">
          {teacher
            ? "Avisos de la dirección y los que tú envías a las familias de tus secciones."
            : "Lo que publiques aquí lo ve el personal o las familias en su panel mientras esté vigente."}
        </p>
      </div>
      <div className={`grid gap-6 ${canPublish ? "lg:grid-cols-[1fr_22rem]" : ""}`}>
        <section className="space-y-6">
          {current.length === 0 ? (
            <EmptyState kind="avisos" title="No hay avisos vigentes">
              {teacher
                ? "Cuando la dirección publique un aviso, aparecerá aquí. Con el formulario puedes avisar a las familias de tus secciones."
                : "Publica uno con el formulario: lo verán las familias y el personal que elijas."}
            </EmptyState>
          ) : (
            <AnnouncementList
              items={current}
              showAudience={!teacher}
              manageFiles
              action={(a) =>
                a.canDelete ? (
                  <form action={removeAnnouncementAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-red-700">
                      Quitar
                    </button>
                  </form>
                ) : null
              }
            />
          )}
          {expired.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-slate-600">
                Vencidos este mes ({expired.length})
              </summary>
              <div className="mt-3 opacity-70">
                <AnnouncementList items={expired} showAudience={!teacher} />
              </div>
            </details>
          )}
        </section>
        {canPublish && (
          <aside className={`card h-fit p-5 ${preset ? "order-first lg:order-none" : ""}`}>
            <h2 className="mb-4 font-semibold text-slate-900">
              {preset
                ? preset.response === "asistencia"
                  ? "Pedir una cita"
                  : "Avisar a la familia"
                : teacher
                  ? "Aviso para las familias"
                  : "Nuevo aviso"}
            </h2>
            <AnnouncementForm sections={sections} teacher={teacher} preset={preset} />
          </aside>
        )}
      </div>
    </div>
  );
}
