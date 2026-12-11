"use client";

import { NOTIFY_HOURS, type NoticeTopic, type NotificationPreferencesDto } from "@escolar/shared";
import { useActionState, useId, useState } from "react";
import { saveNotificationPreferencesAction } from "@/app/panel/actions";
import { FormAlert, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";
import { useT } from "@/lib/i18n/client";

const HOURS = Array.from(
  { length: NOTIFY_HOURS.to - NOTIFY_HOURS.from + 1 },
  (_, i) => NOTIFY_HOURS.from + i,
);

/**
 * Qué avisos llegan al teléfono y en qué horario. Lo que llega fuera de ese horario se avisa al empezar
 * el día siguiente; lo apagado no se avisa (igual queda en CONECTA).
 */
export function NotificationPreferences({
  topics,
  initial,
  family,
}: {
  topics: NoticeTopic[];
  initial: NotificationPreferencesDto;
  family: boolean;
}) {
  const id = useId();
  const [state, action] = useActionState(saveNotificationPreferencesAction, initialFormState);
  const [fromHour, setFromHour] = useState(initial.fromHour);
  const [toHour, setToHour] = useState(initial.toHour);
  const t = useT().account.prefs;
  const hourLabel = t.hour;
  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <fieldset className="space-y-2">
        <legend className="sr-only">{t.legend}</legend>
        {topics.map((topic) => {
          const text = t.topics[topic];
          return (
            <label
              key={topic}
              className="flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ring-slate-200 hover:bg-slate-50 has-checked:ring-brand-300"
            >
              <input
                type="checkbox"
                name="on"
                value={topic}
                defaultChecked={!initial.muted.includes(topic)}
                className="mt-0.5 size-4 accent-brand-600"
              />
              <span>
                <span className="block text-sm font-medium text-slate-900">{text.label}</span>
                <span className="block text-xs text-slate-500">{family ? text.family : text.staff}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div>
        <p className="label">{t.hours}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <label htmlFor={`${id}-desde`} className="sr-only">
            {t.from}
          </label>
          <select
            id={`${id}-desde`}
            name="fromHour"
            className="input w-auto"
            value={fromHour}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFromHour(v);
              if (toHour <= v) setToHour(v + 1);
            }}
          >
            {HOURS.slice(0, -1).map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
          <span>{t.between}</span>
          <label htmlFor={`${id}-hasta`} className="sr-only">
            {t.to}
          </label>
          <select
            id={`${id}-hasta`}
            name="toHour"
            className="input w-auto"
            value={toHour}
            onChange={(e) => setToHour(Number(e.target.value))}
          >
            {HOURS.filter((h) => h > fromHour).map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {t.hoursNote(hourLabel(NOTIFY_HOURS.from), hourLabel(NOTIFY_HOURS.to))}
        </p>
      </div>
      <SubmitButton pendingText={t.saving}>{t.save}</SubmitButton>
    </form>
  );
}
