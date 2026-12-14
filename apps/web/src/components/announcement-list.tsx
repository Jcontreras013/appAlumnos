import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  ANNOUNCEMENT_RESPONSE_LABELS,
  type AnnouncementDto,
  formatDay,
} from "@escolar/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatDateIn } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";
import { AnnouncementFiles } from "./announcement-files";
import { ListenButton } from "./listen-button";

/** El conteo de respuestas de las familias: «Enterado» o sí / no, y cuántas faltan. */
function ResponseStats({ a }: { a: AnnouncementDto }) {
  const stats = a.ackStats;
  if (!stats) return null;
  const labels = ANNOUNCEMENT_RESPONSE_LABELS[a.responseKind];
  const complete = stats.expected > 0 && stats.acked >= stats.expected;
  const missing = Math.max(0, stats.expected - stats.acked);
  const families = (n: number) => (n === 1 ? "familia" : "familias");
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {a.responseKind === "enterado" ? (
        <span
          className={`rounded-full px-2 py-0.5 font-semibold ${
            complete ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-800"
          }`}
        >
          «Enterado»: {stats.acked} de {stats.expected} {families(stats.expected)}
        </span>
      ) : (
        <>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
            {labels.yesMany}: {stats.yes}
          </span>
          <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">
            {labels.noMany}: {stats.no}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              missing === 0 ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {missing === 0 ? "Todas respondieron" : `Faltan ${missing} de ${stats.expected}`}
          </span>
        </>
      )}
      <Link href={`/panel/avisos/${a.id}`} className="font-semibold text-brand-700 hover:underline">
        {a.responseKind === "enterado" ? "Ver quién falta" : "Ver respuestas"}
      </Link>
    </p>
  );
}

/** Lista de avisos del centro (para el personal o para las familias). */
export async function AnnouncementList({
  items,
  showAudience = false,
  action,
  manageFiles = false,
}: {
  items: AnnouncementDto[];
  showAudience?: boolean;
  /** Botón por aviso (por ejemplo, «Quitar», o la respuesta de la familia). */
  action?: (item: AnnouncementDto) => ReactNode;
  /** Quien publicó el aviso agrega y quita fotos o archivos. */
  manageFiles?: boolean;
}) {
  const [locale, all] = await Promise.all([getPanelLocale(), getPanelT()]);
  const t = all.family.notices;
  return (
    <ul className="space-y-3">
      {items.map((a) => (
        <li key={a.id} className="card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-900">{a.title}</h3>
              {a.studentName && (
                <p className="text-xs font-medium text-brand-700">{t.forFamilyOf(a.studentName)}</p>
              )}
            </div>
            <ListenButton text={`${a.title}. ${a.body}`} label={t.listen} stopLabel={t.stop} />
          </div>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.body}</p>
          <AnnouncementFiles item={a} manage={manageFiles && a.canDelete} />
          <p className="mt-2 text-xs text-slate-500">
            {a.authorName} · {formatDateIn(locale, a.createdAt)}
            {a.sectionLabel && !a.studentName && ` · ${a.sectionLabel}`}
            {showAudience &&
              ` · ${ANNOUNCEMENT_AUDIENCE_LABELS[a.audience]} · hasta el ${formatDay(a.expiresOn)}`}
          </p>
          <ResponseStats a={a} />
          {action && <div className="mt-3 empty:hidden">{action(a)}</div>}
        </li>
      ))}
    </ul>
  );
}
