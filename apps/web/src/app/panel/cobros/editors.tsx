"use client";

import { formatLempiras, monthLabel } from "@escolar/shared";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Field, FormAlert } from "@/components/form-controls";
import { InlineEditor } from "@/components/inline-editor";
import { initialFormState } from "@/lib/form-state";
import { toastOnSuccess } from "@/lib/toast";
import {
  clearPriceAction,
  deleteChargeAction,
  markPaidAction,
  registerChargesAction,
  setPriceAction,
} from "./actions";

/** Lempiras con dos decimales para el campo («25.00»), sin el «L». */
const asInput = (cents: number) => (cents / 100).toFixed(2);

export function PriceEditor({
  schoolId,
  schoolName,
  priceCents,
}: {
  schoolId: string;
  schoolName: string;
  priceCents: number | null;
}) {
  return (
    <InlineEditor
      id={schoolId}
      what={`el precio de ${schoolName}`}
      trigger={priceCents === null ? "Poner precio" : "Cambiar"}
      update={setPriceAction}
      remove={priceCents === null ? undefined : clearPriceAction}
      removeLabel="Quitar el precio"
      fields={(state, idPrefix) => (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Lo que paga <strong>{schoolName}</strong> cada mes por cada alumno con matrícula activa. Los
            cobros ya registrados no cambian.
          </p>
          <Field
            idPrefix={idPrefix}
            name="price"
            label="Precio por alumno (Lempiras)"
            inputMode="decimal"
            placeholder="25.00"
            required
            autoFocus
            state={state}
            defaultValue={state.values?.price ?? (priceCents === null ? "" : asInput(priceCents))}
          />
        </div>
      )}
    />
  );
}

export function PaidEditor({
  chargeId,
  schoolName,
  period,
  totalCents,
  today,
}: {
  chargeId: string;
  schoolName: string;
  period: string;
  totalCents: number;
  today: string;
}) {
  return (
    <InlineEditor
      id={chargeId}
      what={`el cobro de ${monthLabel(period)} de ${schoolName}`}
      trigger="Marcar pagado"
      update={markPaidAction}
      remove={deleteChargeAction}
      removeLabel="Anular el cobro"
      fields={(state, idPrefix) => (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            {schoolName} · {monthLabel(period)} ·{" "}
            <strong className="tabular-nums">{formatLempiras(totalCents)}</strong>
          </p>
          <Field
            idPrefix={idPrefix}
            name="paidOn"
            label="Día en que se recibió"
            type="date"
            max={today}
            required
            state={state}
            defaultValue={state.values?.paidOn ?? today}
          />
          <Field
            idPrefix={idPrefix}
            name="note"
            label="Nota (opcional)"
            placeholder="Transferencia, depósito, número de recibo…"
            maxLength={300}
            state={state}
          />
          <p className="text-xs text-slate-500">
            «Anular el cobro» lo borra para volver a registrarlo con la matrícula y el precio de hoy.
          </p>
        </div>
      )}
    />
  );
}

function RegisterButton({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={compact ? "text-xs font-semibold text-brand-700 hover:underline" : "btn-primary"}
    >
      {pending ? "Registrando…" : children}
    </button>
  );
}

/** Registrar el cobro del mes: de todos los colegios con precio, o de uno (`schoolId`). */
export function RegisterCharges({
  period,
  schoolId,
  label,
}: {
  period: string;
  schoolId?: string;
  label: string;
}) {
  const [state, action] = useActionState(toastOnSuccess(registerChargesAction), initialFormState);
  return (
    <form action={action} className={schoolId ? "inline" : "space-y-2"}>
      <input type="hidden" name="period" value={period} />
      {schoolId && <input type="hidden" name="id" value={schoolId} />}
      <RegisterButton compact={Boolean(schoolId)}>{label}</RegisterButton>
      {state.error && <FormAlert state={state} />}
    </form>
  );
}
