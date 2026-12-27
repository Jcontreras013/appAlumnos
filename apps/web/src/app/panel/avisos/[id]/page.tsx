import { ANNOUNCEMENT_RESPONSE_LABELS, type AnnouncementAcksDto, formatDate } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academic } from "@/lib/academic";
import { ServiceError } from "@/lib/api";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Respuestas de las familias" };

type Answered = AnnouncementAcksDto["acked"][number];

function FamilyList({
  items,
  empty,
  showNote = false,
}: {
  items: Answered[];
  empty: string;
  showNote?: boolean;
}) {
  if (items.length === 0) return <p className="mt-3 text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="mt-3 divide-y divide-slate-100 text-sm">
      {items.map((p) => (
        <li key={`${p.name}-${p.at}`} className="flex items-start justify-between gap-3 py-2">
          <div className="min-w-0">
            <p className="font-medium text-slate-900">{p.name}</p>
            <p className="text-xs text-slate-500">{p.students.join(", ")}</p>
            {showNote && p.note && <p className="mt-1 text-xs text-slate-700">«{p.note}»</p>}
          </div>
          <span className="shrink-0 text-xs text-slate-500">{formatDate(p.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Para quien publicó el aviso (y la oficina): qué familias respondieron, qué dijeron (en una
 * autorización o una cita) y a cuáles les falta.
 */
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
  const kind = notice?.responseKind ?? "enterado";
  const labels = ANNOUNCEMENT_RESPONSE_LABELS[kind];
  const total = acks.acked.length + acks.pending.length;
  const yes = acks.acked.filter((a) => a.answer !== false);
  const no = acks.acked.filter((a) => a.answer === false);
  const audience = notice?.studentName
    ? `Familia de ${notice.studentName}`
    : notice?.sectionLabel
      ? `Familias de ${notice.sectionLabel}`
      : "Familias del centro";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel/avisos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Avisos
        </Link>
        <h1 className="titulo-pagina mt-2">{notice?.title ?? "Aviso"}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {audience} ·{" "}
          {kind === "enterado"
            ? `${acks.acked.length} de ${total} confirmaron «Enterado».`
            : `${acks.acked.length} de ${total} respondieron: ${yes.length} «${labels.yes}» y ${no.length} «${labels.no}».`}
        </p>
      </div>
      {notice && <p className="card whitespace-pre-line p-4 text-sm text-slate-700">{notice.body}</p>}
      <div className={`grid gap-6 ${kind === "enterado" ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
        <section className="card p-5">
          <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
            Les falta responder ({acks.pending.length})
          </h2>
          {acks.pending.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Todas las familias respondieron.</p>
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
        {kind === "enterado" ? (
          <section className="card p-5">
            <h2 className="text-[17px] font-bold tracking-tight text-slate-900">
              Confirmaron ({acks.acked.length})
            </h2>
            <FamilyList items={acks.acked} empty="Todavía nadie." />
          </section>
        ) : (
          <>
            <section className="card p-5">
              <h2 className="font-semibold text-emerald-800">
                {labels.yes} ({yes.length})
              </h2>
              <FamilyList items={yes} empty="Todavía nadie." showNote />
            </section>
            <section className="card p-5">
              <h2 className="font-semibold text-red-700">
                {labels.no} ({no.length})
              </h2>
              <FamilyList items={no} empty="Nadie por ahora." showNote />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
