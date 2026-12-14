"use client";

import type { AnnouncementDto } from "@escolar/shared";
import { useId, useState } from "react";
import { useFormStatus } from "react-dom";
import { ackAnnouncementAction } from "@/app/panel/avisos/actions";
import { useT } from "@/lib/i18n/client";

function Choice({ value, children, tone }: { value: string; children: string; tone: "yes" | "no" }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="answer"
      value={value}
      disabled={pending}
      className={`${tone === "yes" ? "btn-primary" : "btn-secondary"} px-3 py-1.5 text-sm`}
    >
      {children}
    </button>
  );
}

/**
 * La respuesta de la familia a un aviso: «Enterado», o sí / no (con una nota opcional) en una
 * autorización o una cita. Mientras el aviso esté vigente puede cambiar lo que dijo.
 */
export function AnnouncementAnswer({ item }: { item: AnnouncementDto }) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const { notices: t, labels: all } = useT().family;
  const common = useT().shell.common;
  if (!item.requiresAck) return null;
  const labels = all.response[item.responseKind];

  if (item.responseKind === "enterado") {
    return item.acked ? (
      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
        {t.acked}
      </span>
    ) : (
      <form action={ackAnnouncementAction}>
        <input type="hidden" name="id" value={item.id} />
        <Choice value="" tone="yes">
          {labels.yes}
        </Choice>
      </form>
    );
  }

  if (item.answer !== null && !editing) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            item.answer ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
          }`}
        >
          {t.answered((item.answer ? labels.yes : labels.no) ?? "")}
        </span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900"
        >
          {t.change}
        </button>
      </p>
    );
  }

  return (
    <form action={ackAnnouncementAction} onSubmit={() => setEditing(false)} className="space-y-2">
      <input type="hidden" name="id" value={item.id} />
      <label htmlFor={`${id}-nota`} className="sr-only">
        {t.comment}
      </label>
      <input
        id={`${id}-nota`}
        name="note"
        maxLength={300}
        className="input text-sm"
        placeholder={item.responseKind === "asistencia" ? t.commentAttend : t.comment}
      />
      <div className="flex flex-wrap gap-2">
        <Choice value="si" tone="yes">
          {labels.yes}
        </Choice>
        <Choice value="no" tone="no">
          {labels.no ?? "No"}
        </Choice>
        {editing && (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            {common.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
