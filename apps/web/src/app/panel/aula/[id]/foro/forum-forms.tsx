"use client";

import {
  type ClassDiscussionDto,
  DISCUSSION_REPLY_MAX_LENGTH,
  type DiscussionParticipantDto,
  type GradingPeriodDto,
} from "@escolar/shared";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Field, FormAlert, SelectField, TextAreaField } from "@/components/form-controls";
import type { FormState } from "@/lib/form-state";
import {
  type GradeState,
  gradeDiscussionAction,
  type ReplyState,
  replyDiscussionAction,
  saveDiscussionAction,
} from "../../actions";
import { Toggle } from "../class-editor";

function Submit({
  children,
  pending: pendingText,
  className = "btn-primary px-3 py-1.5",
}: {
  children: React.ReactNode;
  pending: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

/** Abrir una discusión o corregirla: la pregunta, la fecha límite, «responde primero» y su valor. */
export function DiscussionForm({
  assignmentId,
  periods,
  currentPeriodId,
  discussion,
  onDone,
}: {
  assignmentId: string;
  periods: GradingPeriodDto[];
  currentPeriodId: string | null;
  discussion?: ClassDiscussionDto;
  onDone?: () => void;
}) {
  const id = useId();
  const [state, action] = useActionState<FormState, FormData>(saveDiscussionAction, {});
  const handled = useRef<FormState | null>(null);
  useEffect(() => {
    if (state.ok && handled.current !== state) {
      handled.current = state;
      onDone?.();
    }
  }, [state, onDone]);
  const v = state.values;
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      {discussion && <input type="hidden" name="discussionId" value={discussion.id} />}
      <FormAlert state={state} />
      <Field
        idPrefix={id}
        name="title"
        label="Título"
        placeholder="¿Para qué nos sirven las fracciones?"
        defaultValue={v?.title ?? discussion?.title ?? ""}
        state={state}
      />
      <TextAreaField
        idPrefix={id}
        name="body"
        label="Pregunta o tema para discutir"
        rows={5}
        defaultValue={v?.body ?? discussion?.body ?? ""}
        state={state}
        hint="Una buena pregunta abierta hace que todos participen: «¿Qué harías tú si…?», «Da un ejemplo de…»."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          idPrefix={id}
          name="dueDate"
          label="Fecha límite (opcional)"
          type="date"
          defaultValue={v?.dueDate ?? discussion?.dueDate ?? ""}
          state={state}
          hint="Sin fecha, queda abierta hasta que la cierres."
        />
        <Field
          idPrefix={id}
          name="dueTime"
          label="Hora límite"
          type="time"
          defaultValue={v?.dueTime ?? discussion?.dueTime ?? "23:59"}
          state={state}
        />
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          name="replyFirst"
          defaultChecked={v ? v.replyFirst === "on" : (discussion?.replyFirst ?? false)}
          className="mt-0.5 size-4 rounded border-slate-300"
        />
        <span>
          <span className="font-medium">Responde primero</span>
          <span className="block text-xs text-slate-500">
            Cada alumno ve las respuestas de sus compañeros hasta que publica la suya: así nadie copia.
          </span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          idPrefix={id}
          name="points"
          label="Valor en la libreta (puntos)"
          type="number"
          min={0}
          max={100}
          step="0.5"
          placeholder="Sin nota"
          defaultValue={v?.points ?? (discussion?.points == null ? "" : String(discussion.points))}
          state={state}
          hint="Déjalo vacío si la participación no lleva nota."
        />
        <SelectField
          idPrefix={id}
          name="periodId"
          label="Parcial"
          state={state}
          defaultValue={discussion?.periodId ?? currentPeriodId ?? ""}
          options={periods.map((p) => ({ value: p.id, label: p.name }))}
        />
      </div>
      <TextAreaField
        idPrefix={id}
        name="gradingGuide"
        label="Qué debe tener una buena participación (opcional, solo lo ves tú)"
        rows={3}
        placeholder="Un ejemplo de la vida diaria, explicar por qué y contestarle a un compañero."
        defaultValue={v?.gradingGuide ?? discussion?.gradingGuide ?? ""}
        state={state}
        hint="Te sirve para calificar parejo y la IA lo usa cuando le pides sugerir notas."
      />
      <Submit pending="Guardando…">{discussion ? "Guardar cambios" : "Abrir la discusión"}</Submit>
    </form>
  );
}

export function NewDiscussion(props: {
  assignmentId: string;
  periods: GradingPeriodDto[];
  currentPeriodId: string | null;
}) {
  return (
    <Toggle label="+ Nueva discusión" className="btn-primary">
      {(close) => <DiscussionForm {...props} onDone={close} />}
    </Toggle>
  );
}

export function EditDiscussion(props: {
  assignmentId: string;
  periods: GradingPeriodDto[];
  currentPeriodId: string | null;
  discussion: ClassDiscussionDto;
}) {
  return (
    <Toggle label="Editar" className="btn-secondary px-3 py-1.5 text-xs">
      {(close) => <DiscussionForm {...props} onDone={close} />}
    </Toggle>
  );
}

/** Escribir una respuesta (a la discusión o, con parentId, a la respuesta de alguien). */
export function ReplyForm({
  assignmentId,
  discussionId,
  parentId,
  replyingTo,
  onDone,
}: {
  assignmentId: string;
  discussionId: string;
  parentId?: string;
  /** A quién se le contesta (para el texto de ayuda). */
  replyingTo?: string;
  onDone?: () => void;
}) {
  const id = useId();
  const [state, action] = useActionState<ReplyState, FormData>(replyDiscussionAction, {});
  const [length, setLength] = useState(0);
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (state.sentAt && handled.current !== state.sentAt) {
      handled.current = state.sentAt;
      setLength(0);
      onDone?.();
    }
  }, [state.sentAt, onDone]);
  return (
    <form action={action} className="space-y-2" noValidate>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="discussionId" value={discussionId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      {state.error && !state.fields && <p className="text-sm text-red-700">{state.error}</p>}
      <TextAreaField
        key={state.sentAt}
        idPrefix={id}
        name="body"
        label={replyingTo ? `Respuesta para ${replyingTo}` : "Tu respuesta"}
        rows={parentId ? 2 : 4}
        maxLength={DISCUSSION_REPLY_MAX_LENGTH}
        placeholder={parentId ? "Escribe tu respuesta…" : "Comparte lo que piensas. Explica por qué."}
        defaultValue={state.values?.body ?? ""}
        onChange={(e) => setLength(e.currentTarget.value.length)}
        state={state}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-400">
          {length > DISCUSSION_REPLY_MAX_LENGTH * 0.8 &&
            `${length.toLocaleString("en-US")} / ${DISCUSSION_REPLY_MAX_LENGTH.toLocaleString("en-US")}`}
        </span>
        <Submit pending="Publicando…">{parentId ? "Responder" : "Publicar respuesta"}</Submit>
      </div>
    </form>
  );
}

/** «Responder» debajo de una respuesta: abre el cuadro para contestarle a esa persona. */
export function ReplyToButton(props: {
  assignmentId: string;
  discussionId: string;
  parentId: string;
  replyingTo: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-brand-700 hover:underline"
      >
        Responder
      </button>
    );
  }
  return (
    <div className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 p-3">
      <ReplyForm {...props} onDone={() => setOpen(false)} />
      <button
        type="button"
        className="mt-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
        onClick={() => setOpen(false)}
      >
        Cancelar
      </button>
    </div>
  );
}

/** Nota y comentario de la participación de un alumno. */
export function DiscussionGradeForm({
  assignmentId,
  discussionId,
  participant,
  max,
}: {
  assignmentId: string;
  discussionId: string;
  participant: DiscussionParticipantDto;
  max: number;
}) {
  const id = useId();
  const [state, action] = useActionState<GradeState, FormData>(gradeDiscussionAction, {});
  return (
    // Va en la columna angosta de «Participación»: la nota y el botón arriba, el comentario a todo lo ancho.
    <form action={action} className="grid grid-cols-[6rem_1fr] items-end gap-2" noValidate>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="discussionId" value={discussionId} />
      <input type="hidden" name="studentId" value={participant.studentId} />
      <Field
        idPrefix={`${id}-nota`}
        name="points"
        label={`Nota (de ${max})`}
        type="number"
        min={0}
        max={max}
        step="0.5"
        defaultValue={state.values?.points ?? (participant.points === null ? "" : String(participant.points))}
        state={state}
      />
      <div className="flex items-center gap-2 pb-0.5">
        <Submit pending="…">Guardar</Submit>
        {state.ok && <span className="text-xs font-semibold text-brand-700">✓ Guardada</span>}
      </div>
      <div className="col-span-2">
        <Field
          idPrefix={`${id}-comentario`}
          name="feedback"
          label="Comentario (opcional)"
          placeholder="Para el alumno"
          defaultValue={state.values?.feedback ?? participant.feedback ?? ""}
          state={state}
        />
      </div>
      {state.error && <p className="col-span-2 text-xs text-red-700">{state.error}</p>}
    </form>
  );
}
