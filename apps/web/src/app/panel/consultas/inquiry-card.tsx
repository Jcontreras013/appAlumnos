import type { InquiryDto } from "@escolar/shared";

/** Así llama el servicio a la dirección cuando la consulta va para ella. */
const DIRECTION = "Dirección del centro";

import type { ReactNode } from "react";
import { formatDateIn, type Locale } from "@/lib/i18n";
import { getPanelLocale, getPanelT } from "@/lib/i18n/server";

const MEETING_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Tegucigalpa",
};
const MEETING_FORMAT: Record<Locale, Intl.DateTimeFormat> = {
  es: new Intl.DateTimeFormat("es-HN", MEETING_OPTIONS),
  en: new Intl.DateTimeFormat("en-US", MEETING_OPTIONS),
};

/** «jueves, 12 de noviembre, 2:00 p. m.» / «Thursday, November 12 at 2:00 PM» */
export function formatMeeting(iso: string, locale: Locale = "es"): string {
  return MEETING_FORMAT[locale].format(new Date(iso));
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
export async function InquiryCard({
  q,
  viewer,
  children,
}: {
  q: InquiryDto;
  viewer: "familia" | "personal";
  children?: ReactNode;
}) {
  const [all, locale] = await Promise.all([getPanelT(), getPanelLocale()]);
  const t = all.inquiries.card;
  const labels = all.inquiries.labels;
  const status =
    q.status === "pendiente"
      ? q.withDirection && viewer === "personal" && !q.canAnswer
        ? t.status.withDirection
        : t.status.pending
      : q.status === "respondida"
        ? t.status.answered
        : t.status.cancelled;
  return (
    <li className={`card space-y-3 p-4 ${q.isNew ? "border-brand-500 ring-1 ring-brand-500" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {viewer === "familia" ? (
              q.toName === DIRECTION ? (
                t.toDirection
              ) : (
                t.to(q.toName)
              )
            ) : (
              <>
                {q.familyName} · {q.studentName}
              </>
            )}
            {q.subjectName && <span className="font-normal text-slate-500"> · {q.subjectName}</span>}
          </p>
          <p className="text-xs text-slate-500">
            {labels.kind[q.kind]} · {labels.topic[q.topic]}
            {viewer === "familia" ? ` · ${q.studentName}` : q.sectionLabel ? ` · ${q.sectionLabel}` : ""} ·{" "}
            {formatDateIn(locale, q.createdAt)}
            {viewer === "personal" && !q.subjectName && q.toName && ` · ${t.to(q.toName)}`}
          </p>
        </div>
        <span className="flex items-center gap-2">
          {q.isNew && (
            <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">
              {t.isNew}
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
          {t.forwarded(q.forwardedByName)}
          {q.forwardNote && viewer === "personal" ? `: «${q.forwardNote}»` : "."}
        </p>
      )}
      {q.answer && (
        <div className="space-y-2 rounded-lg border-l-4 border-brand-500 bg-brand-50/50 px-3 py-2">
          <p className="text-xs font-semibold text-slate-600">
            {t.answerBy(q.answeredByName ?? "")}
            {q.answeredAt && ` · ${formatDateIn(locale, q.answeredAt)}`}
          </p>
          <p className="whitespace-pre-line text-sm text-slate-800">{q.answer}</p>
          {q.meetingAt && (
            <p className="text-sm font-semibold text-slate-900">
              📅 {t.meeting}: {formatMeeting(q.meetingAt, locale)}
              {q.meetingPlace && ` · ${labels.place[q.meetingPlace]}`}
            </p>
          )}
        </div>
      )}
      {q.status === "cancelada" && (
        <p className="text-xs text-slate-500">
          {q.cancelledByFamily ? t.cancelledByFamily : t.cancelled}
          {q.cancelReason ? `: ${t.quote(q.cancelReason)}` : "."}
        </p>
      )}
      {children}
    </li>
  );
}
