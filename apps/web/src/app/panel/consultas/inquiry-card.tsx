import {
  formatDate,
  INQUIRY_KIND_LABELS,
  INQUIRY_TOPIC_LABELS,
  type InquiryDto,
  MEETING_PLACE_LABELS,
} from "@escolar/shared";
import type { ReactNode } from "react";

const MEETING_FORMAT = new Intl.DateTimeFormat("es-HN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Tegucigalpa",
});

/** «jueves, 12 de noviembre, 2:00 p. m.» */
export function formatMeeting(iso: string): string {
  return MEETING_FORMAT.format(new Date(iso));
}

const STATUS_STYLE: Record<InquiryDto["status"], string> = {
  pendiente: "bg-amber-50 text-amber-800",
  respondida: "bg-brand-50 text-brand-700",
  cancelada: "bg-slate-100 text-slate-600",
};

/**
 * Una consulta con su respuesta. `viewer` cambia el encabezado: la familia ve a quién le escribió; el
 * personal ve quién escribió y por cuál alumno.
 */
export function InquiryCard({
  q,
  viewer,
  children,
}: {
  q: InquiryDto;
  viewer: "familia" | "personal";
  children?: ReactNode;
}) {
  const status =
    q.status === "pendiente"
      ? q.withDirection && viewer === "personal" && !q.canAnswer
        ? "La tiene la dirección"
        : "Sin responder"
      : q.status === "respondida"
        ? "Respondida"
        : "Cancelada";
  return (
    <li className={`card space-y-3 p-4 ${q.isNew ? "border-brand-500 ring-1 ring-brand-500" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {viewer === "familia" ? (
              <>Para {q.toName}</>
            ) : (
              <>
                {q.familyName} · {q.studentName}
              </>
            )}
            {q.subjectName && <span className="font-normal text-slate-500"> · {q.subjectName}</span>}
          </p>
          <p className="text-xs text-slate-500">
            {INQUIRY_KIND_LABELS[q.kind]} · {INQUIRY_TOPIC_LABELS[q.topic]}
            {viewer === "familia" ? ` · ${q.studentName}` : q.sectionLabel ? ` · ${q.sectionLabel}` : ""} ·{" "}
            {formatDate(q.createdAt)}
            {viewer === "personal" && !q.subjectName && q.toName && ` · Para ${q.toName}`}
          </p>
        </div>
        <span className="flex items-center gap-2">
          {q.isNew && (
            <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">
              Nueva
            </span>
          )}
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[q.status]}`}>
            {status}
          </span>
        </span>
      </div>
      <p className="whitespace-pre-line text-sm text-slate-700">{q.body}</p>
      {q.forwardedByName && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {q.forwardedByName} la pasó a la dirección
          {q.forwardNote && viewer === "personal" ? `: «${q.forwardNote}»` : "."}
        </p>
      )}
      {q.answer && (
        <div className="space-y-2 rounded-lg border-l-4 border-brand-500 bg-brand-50/50 px-3 py-2">
          <p className="text-xs font-semibold text-slate-600">
            Respuesta de {q.answeredByName}
            {q.answeredAt && ` · ${formatDate(q.answeredAt)}`}
          </p>
          <p className="whitespace-pre-line text-sm text-slate-800">{q.answer}</p>
          {q.meetingAt && (
            <p className="text-sm font-semibold text-slate-900">
              📅 Cita: {formatMeeting(q.meetingAt)}
              {q.meetingPlace && ` · ${MEETING_PLACE_LABELS[q.meetingPlace]}`}
            </p>
          )}
        </div>
      )}
      {q.status === "cancelada" && (
        <p className="text-xs text-slate-500">
          {q.cancelledByFamily ? "La familia la canceló" : "Cancelada"}
          {q.cancelReason ? `: «${q.cancelReason}»` : "."}
        </p>
      )}
      {children}
    </li>
  );
}
