import { ANNOUNCEMENT_AUDIENCE_LABELS, type AnnouncementDto, formatDate, formatDay } from "@escolar/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { AnnouncementFiles } from "./announcement-files";

/** Lista de avisos del centro (para el personal o para las familias). */
export function AnnouncementList({
  items,
  showAudience = false,
  action,
  manageFiles = false,
}: {
  items: AnnouncementDto[];
  showAudience?: boolean;
  /** Botón por aviso (por ejemplo, «Quitar»). */
  action?: (item: AnnouncementDto) => ReactNode;
  /** Quien publicó el aviso agrega y quita fotos o archivos. */
  manageFiles?: boolean;
}) {
  return (
    <ul className="space-y-3">
      {items.map((a) => (
        <li key={a.id} className="card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-semibold text-slate-900">{a.title}</h3>
            {action?.(a)}
          </div>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.body}</p>
          <AnnouncementFiles item={a} manage={manageFiles && a.canDelete} />
          <p className="mt-2 text-xs text-slate-500">
            {a.authorName} · {formatDate(a.createdAt)}
            {a.sectionLabel && ` · ${a.sectionLabel}`}
            {showAudience &&
              ` · ${ANNOUNCEMENT_AUDIENCE_LABELS[a.audience]} · hasta el ${formatDay(a.expiresOn)}`}
          </p>
          {a.ackStats && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span
                className={`rounded-full px-2 py-0.5 font-semibold ${
                  a.ackStats.expected > 0 && a.ackStats.acked >= a.ackStats.expected
                    ? "bg-brand-50 text-brand-700"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                «Enterado»: {a.ackStats.acked} de {a.ackStats.expected}{" "}
                {a.ackStats.expected === 1 ? "familia" : "familias"}
              </span>
              <Link href={`/panel/avisos/${a.id}`} className="font-semibold text-brand-700 hover:underline">
                Ver quién falta
              </Link>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
