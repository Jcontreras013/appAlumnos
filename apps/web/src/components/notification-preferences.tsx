"use client";

import {
  NOTICE_TOPIC_LABELS,
  NOTIFY_HOURS,
  type NoticeTopic,
  type NotificationPreferencesDto,
} from "@escolar/shared";
import { useActionState, useId, useState } from "react";
import { saveNotificationPreferencesAction } from "@/app/panel/actions";
import { FormAlert, SubmitButton } from "@/components/form-controls";
import { initialFormState } from "@/lib/form-state";

const hourLabel = (h: number) => {
  const suffix = h < 12 ? "a. m." : "p. m.";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${suffix}`;
};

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
  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <fieldset className="space-y-2">
        <legend className="sr-only">Qué avisos recibir</legend>
        {topics.map((topic) => {
          const text = NOTICE_TOPIC_LABELS[topic];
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
        <p className="label">Horario en que te avisamos</p>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <label htmlFor={`${id}-desde`} className="sr-only">
            Desde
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
          <span>a</span>
          <label htmlFor={`${id}-hasta`} className="sr-only">
            Hasta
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
          Dentro del horario de avisos del centro ({hourLabel(NOTIFY_HOURS.from)} a{" "}
          {hourLabel(NOTIFY_HOURS.to)}). Lo que llegue fuera de tu horario te lo avisamos cuando empiece; lo
          que apagues no suena, pero igual lo ves en CONECTA.
        </p>
      </div>
      <SubmitButton pendingText="Guardando…">Guardar preferencias</SubmitButton>
    </form>
  );
}
