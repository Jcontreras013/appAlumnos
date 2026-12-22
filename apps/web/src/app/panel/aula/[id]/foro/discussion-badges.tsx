import { type ClassDiscussionDto, DISCUSSION_STATUS_LABELS, type DiscussionStatus } from "@escolar/shared";

export const when = (iso: string) =>
  new Intl.DateTimeFormat("es-HN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Tegucigalpa",
  }).format(new Date(iso));

const STATUS_STYLES: Record<DiscussionStatus, string> = {
  pendiente: "bg-amber-100 text-amber-900",
  participo: "bg-emerald-50 text-emerald-800",
  calificada: "bg-sky-50 text-sky-800",
  no_participo: "bg-slate-100 text-slate-600",
};

/** Cómo va el alumno en la discusión. */
export function DiscussionStatusBadge({ status }: { status: DiscussionStatus }) {
  return (
    <span
      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}
    >
      {status === "participo" && "✓ "}
      {DISCUSSION_STATUS_LABELS[status]}
    </span>
  );
}

const chip = "whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold";

/** Fijada, cerrada y «responde primero». */
export function DiscussionBadges({
  discussion,
}: {
  discussion: Pick<ClassDiscussionDto, "pinned" | "closed" | "replyFirst">;
}) {
  return (
    <>
      {discussion.pinned && <span className={`${chip} bg-violet-50 text-violet-800`}>📌 Fijada</span>}
      {discussion.closed && <span className={`${chip} bg-slate-200 text-slate-700`}>Cerrada</span>}
      {discussion.replyFirst && (
        <span
          className={`${chip} bg-brand-50 text-brand-700`}
          title="Cada alumno ve las demás después de responder"
        >
          Responde primero
        </span>
      )}
    </>
  );
}
