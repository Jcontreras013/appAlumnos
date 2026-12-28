import {
  addDays,
  formatDay,
  formatLempiras,
  monthLabel,
  PLATFORM_NOTICE_AUDIENCE_LABELS,
  PLATFORM_NOTICE_KIND_LABELS,
  type PlatformNoticeDto,
  type PlatformNoticeStatus,
  todayInHonduras,
} from "@escolar/shared";
import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { NOTICE_KIND_TONE } from "@/components/platform-notices";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { identity } from "@/lib/identity";
import { plural } from "../colegios/platform";
import { deleteNoticeAction, endNoticeAction } from "./actions";
import { type NoticeDraft, NoticeForm } from "./notice-form";

export const metadata: Metadata = { title: "Avisos a colegios" };

const STATUS: Record<PlatformNoticeStatus, { label: string; className: string }> = {
  activo: { label: "Activo", className: "bg-emerald-50 text-emerald-700" },
  programado: { label: "Programado", className: "bg-sky-50 text-sky-700" },
  terminado: { label: "Terminado", className: "bg-slate-100 text-slate-500" },
};

export default async function PlatformNoticesPage({
  searchParams,
}: {
  searchParams: Promise<{ colegio?: string; cobro?: string }>;
}) {
  const [session, { colegio, cobro }] = await Promise.all([requireRole("superadmin"), searchParams]);
  const today = todayInHonduras();
  const [notices, schools] = await Promise.all([
    identity.platformNotices(session.accessToken),
    identity.listSchools(session.accessToken),
  ]);
  const active = schools.filter((s) => s.active);
  const options = active.map((s) => ({ value: s.id, label: s.name }));
  const draft: NoticeDraft = {
    title: "",
    body: "",
    kind: "novedad",
    audience: "direccion",
    schoolId: "",
    startsOn: today,
    endsOn: addDays(today, 7),
  };
  // Desde la ficha del colegio: «Recordar el pago» llega con el aviso de cobro ya escrito.
  const target = active.find((s) => s.id === colegio);
  if (target) {
    draft.schoolId = target.id;
    if (cobro) {
      const { billing } = await academic.platformSchool(session.accessToken, target.id);
      const pending = billing.charges
        .filter((c) => c.status === "pendiente")
        .map((c) => monthLabel(c.period));
      Object.assign(draft, {
        kind: "cobro",
        audience: "direccion",
        title: "Pago pendiente de CONECTA",
        body: `Su colegio tiene ${plural(billing.pendingMonths, "mes pendiente", "meses pendientes")} de CONECTA por ${formatLempiras(billing.pendingCents)} (${pending.reverse().join(", ")}). Para ponerse al día o consultar, escríbanos por WhatsApp al +504 8776-4208. Si ya pagaron, gracias y disculpen la molestia.`,
      });
    }
  }
  const order: PlatformNoticeStatus[] = ["activo", "programado", "terminado"];
  const sorted = [...notices].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Avisos a colegios</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Lo que el equipo de Jc-System les quiere decir: novedades, mantenimientos o un pago pendiente. Sale
          arriba del panel a quien elijas, en todos los colegios o en uno, hasta el último día.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <section className="min-w-0 space-y-3" aria-label="Avisos publicados">
          {sorted.length === 0 ? (
            <EmptyState kind="general" title="Todavía no hay avisos">
              Publica el primero con el formulario.
            </EmptyState>
          ) : (
            sorted.map((n) => <NoticeCard key={n.id} notice={n} />)
          )}
        </section>

        <section className="card h-fit p-5">
          <h2 className="mb-4 text-[17px] font-bold tracking-tight text-slate-900">Nuevo aviso</h2>
          <NoticeForm schools={options} draft={draft} today={today} key={`${draft.schoolId}-${draft.kind}`} />
        </section>
      </div>
    </div>
  );
}

function NoticeCard({ notice: n }: { notice: PlatformNoticeDto }) {
  const status = STATUS[n.status];
  return (
    <article className={`card p-4 sm:p-5 ${n.status === "terminado" ? "opacity-75" : ""}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className={`rounded-full px-2 py-0.5 ${NOTICE_KIND_TONE[n.kind]}`}>
          {PLATFORM_NOTICE_KIND_LABELS[n.kind]}
        </span>
        <span className={`rounded-full px-2 py-0.5 ${status.className}`}>{status.label}</span>
        <span className="text-slate-500">
          {formatDay(n.startsOn)} – {formatDay(n.endsOn)}
        </span>
      </div>
      <h3 className="mt-2 font-bold text-slate-900">{n.title}</h3>
      <p className="mt-1 line-clamp-4 whitespace-pre-line text-sm text-slate-600">{n.body}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-slate-500">
        <p>
          {PLATFORM_NOTICE_AUDIENCE_LABELS[n.audience]} · {n.schoolName ?? "Todos los colegios"} ·{" "}
          <strong className="text-slate-700">
            {plural(n.reads, "persona lo vio", "personas lo vieron")}
          </strong>{" "}
          · {n.createdByName}
        </p>
        <div className="flex items-center gap-4">
          {n.status !== "terminado" && (
            <form action={endNoticeAction}>
              <input type="hidden" name="id" value={n.id} />
              <button type="submit" className="font-semibold text-brand-700 hover:underline">
                Terminar
              </button>
            </form>
          )}
          <form action={deleteNoticeAction}>
            <input type="hidden" name="id" value={n.id} />
            <button type="submit" className="font-semibold text-slate-500 hover:text-red-700">
              Borrar
            </button>
          </form>
        </div>
      </div>
    </article>
  );
}
