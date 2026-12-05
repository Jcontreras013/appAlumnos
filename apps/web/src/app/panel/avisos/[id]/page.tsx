import { formatDate } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Quién confirmó «Enterado»" };

/** Para quien publicó el aviso (y la oficina): qué familias confirmaron y a cuáles les falta. */
export default async function AnnouncementAcksPage({ params }: PageProps<"/panel/avisos/[id]">) {
  const session = await requireRole("admin", "coordinador", "secretaria", "docente");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [acks, items] = await Promise.all([
    academic.announcementAcks(session.accessToken, id).catch((err) => {
      if (err instanceof ServiceError && [400, 403, 404].includes(err.status)) notFound();
      throw err;
    }),
    academic.announcements(session.accessToken),
  ]);
  const notice = items.find((a) => a.id === id);
  const total = acks.acked.length + acks.pending.length;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/avisos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Avisos
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">{notice?.title ?? "Aviso"}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {notice?.sectionLabel ? `Familias de ${notice.sectionLabel}` : "Familias del centro"} ·{" "}
          {acks.acked.length} de {total} confirmaron «Enterado».
        </p>
      </div>
      {notice && <p className="card whitespace-pre-line p-4 text-sm text-slate-700">{notice.body}</p>}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-semibold text-slate-900">Les falta confirmar ({acks.pending.length})</h2>
          {acks.pending.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Todas las familias confirmaron.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {acks.pending.map((p) => (
                <li key={`${p.name}-${p.students.join()}`} className="py-2">
                  <p className="font-medium text-slate-900">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.students.join(", ")}</p>
                </li>
              ))}
            </ul>
          )}
          {acks.pending.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              Si es urgente, comunícate con ellas por teléfono o en la entrada.
            </p>
          )}
        </section>
        <section className="card p-5">
          <h2 className="font-semibold text-slate-900">Confirmaron ({acks.acked.length})</h2>
          {acks.acked.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Todavía nadie.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {acks.acked.map((p) => (
                <li key={`${p.name}-${p.at}`} className="flex items-start justify-between gap-3 py-2">
                  <div>
                    <p className="font-medium text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.students.join(", ")}</p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-500">{formatDate(p.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
