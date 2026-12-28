import {
  type MyPlatformNoticeDto,
  PLATFORM_NOTICE_KIND_LABELS,
  type PlatformNoticeKind,
} from "@escolar/shared";
import { readPlatformNoticeAction } from "@/app/panel/platform-notice-actions";

/** Color de cada tipo de aviso (en modo oscuro la paleta ya los ajusta). */
export const NOTICE_KIND_TONE: Record<PlatformNoticeKind, string> = {
  novedad: "bg-sky-50 text-sky-800",
  mantenimiento: "bg-amber-50 text-amber-800",
  importante: "bg-red-50 text-red-700",
  cobro: "bg-violet-50 text-violet-800",
};

const RING: Record<PlatformNoticeKind, string> = {
  novedad: "ring-sky-200",
  mantenimiento: "ring-amber-200",
  importante: "ring-red-200",
  cobro: "ring-violet-200",
};

/**
 * Los avisos del equipo de CONECTA (Jc-System) arriba del panel: cada persona los ve hasta que toca
 * «Entendido» o pasa el último día del aviso.
 */
export function PlatformNotices({ notices }: { notices: MyPlatformNoticeDto[] }) {
  if (notices.length === 0) return null;
  return (
    <section aria-label="Avisos de CONECTA" className="mb-6 space-y-3 print:hidden">
      {notices.map((n) => (
        <div
          key={n.id}
          role="status"
          className={`flex flex-col gap-3 rounded-2xl px-4 py-3 ring-1 ring-inset sm:flex-row sm:items-start sm:justify-between ${NOTICE_KIND_TONE[n.kind]} ${RING[n.kind]}`}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] opacity-80">
              Aviso de CONECTA · {PLATFORM_NOTICE_KIND_LABELS[n.kind]}
            </p>
            <p className="mt-0.5 font-bold">{n.title}</p>
            <p className="mt-0.5 whitespace-pre-line text-sm">{n.body}</p>
          </div>
          <form action={readPlatformNoticeAction} className="shrink-0">
            <input type="hidden" name="id" value={n.id} />
            <button
              type="submit"
              className="rounded-lg bg-white/80 px-3 py-1.5 text-xs font-bold ring-1 ring-inset ring-current/20 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15"
            >
              Entendido
            </button>
          </form>
        </div>
      ))}
    </section>
  );
}
