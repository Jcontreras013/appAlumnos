"use client";

import type { BillingDto, FiscalSettingsDto } from "@escolar/shared";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/components/form-controls";
import { type FormState, initialFormState } from "@/lib/form-state";
import { useT } from "@/lib/i18n/client";
import {
  addFiscalRangeAction,
  type IssueState,
  issueInvoiceAction,
  saveBillingAction,
  saveFiscalSettingsAction,
  voidInvoiceAction,
} from "./invoice-actions";

function Check({
  name,
  label,
  hint,
  defaultChecked,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4" />
      <span>
        <span className="font-medium text-slate-900">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

const checked = (state: FormState, name: string, fallback: boolean) =>
  state.values ? state.values[name] === "on" : fallback;

/** Los datos del centro como emisor (van impresos en cada factura). */
export function FiscalSettingsForm({ settings }: { settings: FiscalSettingsDto }) {
  const [state, action] = useActionState(saveFiscalSettingsAction, initialFormState);
  const v = (name: keyof FiscalSettingsDto) => state.values?.[name] ?? String(settings[name] ?? "");
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          name="legalName"
          label="Razón social"
          defaultValue={v("legalName")}
          placeholder="Instituto … S. de R.L."
          required
          state={state}
        />
        <Field
          name="rtn"
          label="RTN del centro"
          defaultValue={v("rtn")}
          inputMode="numeric"
          required
          state={state}
        />
        <Field
          name="tradeName"
          label="Nombre comercial (opcional)"
          defaultValue={v("tradeName")}
          state={state}
        />
        <Field name="phone" label="Teléfono" defaultValue={v("phone")} required state={state} />
        <div className="sm:col-span-2">
          <Field name="address" label="Dirección" defaultValue={v("address")} required state={state} />
        </div>
        <Field name="email" label="Correo (opcional)" type="email" defaultValue={v("email")} state={state} />
      </div>
      <div className="space-y-3 rounded-lg bg-slate-50 p-3">
        <Check
          name="enabled"
          label="Emitir facturas con CAI"
          hint="Apagado, los pagos salen solo con su recibo."
          defaultChecked={checked(state, "enabled", settings.enabled)}
        />
        <Check
          name="autoIssue"
          label="Emitir la factura sola al confirmar cada pago"
          hint="A «Consumidor final» o a nombre de quien la familia dejó guardado. Si lo apagas, la oficina la emite desde el recibo."
          defaultChecked={checked(state, "autoIssue", settings.autoIssue)}
        />
      </div>
      <SubmitButton pendingText="Guardando…">Guardar datos del emisor</SubmitButton>
    </form>
  );
}

/** Registrar el rango que autorizó la SAR (lo que dice la constancia del CAI). */
export function FiscalRangeForm() {
  const [state, action] = useActionState(addFiscalRangeAction, initialFormState);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.ok) setOpen(false);
  }, [state]);
  if (!open)
    return (
      <div className="space-y-2">
        <FormAlert state={state} />
        <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
          Registrar un CAI
        </button>
      </div>
    );
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <Field
        name="cai"
        label="CAI"
        placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XX"
        autoCapitalize="characters"
        required
        state={state}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          name="establishment"
          label="Establecimiento"
          placeholder="001"
          inputMode="numeric"
          defaultValue={state.values?.establishment ?? "001"}
          state={state}
        />
        <Field
          name="emissionPoint"
          label="Punto de emisión"
          placeholder="001"
          inputMode="numeric"
          defaultValue={state.values?.emissionPoint ?? "001"}
          state={state}
        />
        <Field
          name="rangeFrom"
          label="Rango: desde el número"
          inputMode="numeric"
          placeholder="1"
          required
          state={state}
        />
        <Field
          name="rangeTo"
          label="Hasta el número"
          inputMode="numeric"
          placeholder="500"
          required
          state={state}
        />
        <Field name="deadline" label="Fecha límite de emisión" type="date" required state={state} />
        <Field
          name="nextNumber"
          label="Siguiente número a usar (opcional)"
          inputMode="numeric"
          hint="Solo si ya usaste parte de este rango en otro sistema."
          state={state}
        />
      </div>
      <p className="text-xs text-slate-500">
        Escribe solo el correlativo (los últimos 8 dígitos sin los ceros de la izquierda): si la SAR autorizó
        del 001-001-01-00000001 al 001-001-01-00000500, escribe 1 y 500.
      </p>
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingText="Registrando…">Registrar rango</SubmitButton>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Emitir la factura de un pago que no la tiene (o volver a emitirla tras anular la anterior). */
export function IssueInvoiceForm({ paymentId, billing }: { paymentId: string; billing: string }) {
  const [state, action] = useActionState<IssueState, FormData>(issueInvoiceAction, initialFormState);
  const [other, setOther] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (state.ok && state.invoiceId) router.push(`/panel/pagos/factura/${state.invoiceId}` as Route);
  }, [state, router]);
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="paymentId" value={paymentId} />
      {other ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field name="buyerName" label="A nombre de" required state={state} />
          <Field name="buyerRtn" label="RTN (opcional)" inputMode="numeric" state={state} />
          <Field name="exemptOrder" label="N.º orden de compra exenta (opcional)" state={state} />
          <Field
            name="exoneratedRecord"
            label="N.º constancia de registro de exonerado (opcional)"
            state={state}
          />
          <Field name="sagRecord" label="N.º de registro de la SAG (opcional)" state={state} />
        </div>
      ) : (
        <p className="text-sm text-slate-600">
          Sale a nombre de <strong>{billing}</strong>.{" "}
          <button
            type="button"
            className="font-semibold text-brand-700 hover:underline"
            onClick={() => setOther(true)}
          >
            Otro nombre o RTN
          </button>
        </p>
      )}
      <SubmitButton pendingText="Emitiendo…">Emitir factura</SubmitButton>
    </form>
  );
}

export function VoidInvoiceForm({ id }: { id: string }) {
  const [state, action] = useActionState(voidInvoiceAction, initialFormState);
  const [open, setOpen] = useState(false);
  if (state.ok) return <FormAlert state={state} />;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm font-semibold text-slate-500 hover:text-red-700"
      >
        Anular factura
      </button>
    );
  return (
    <form action={action} className="space-y-2" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="id" value={id} />
      <Field
        name="reason"
        label="Por qué se anula"
        placeholder="Salió con el RTN equivocado"
        required
        state={state}
      />
      <p className="text-xs text-slate-500">
        El pago sigue igual. La factura queda anulada con su número (no se vuelve a usar) y puedes emitir
        otra. Si ya la entregaste, recoge el original.
      </p>
      <SubmitButton pendingText="Anulando…">Anular factura</SubmitButton>
    </form>
  );
}

/** «Facturar a»: nombre y RTN para las facturas del alumno (vacío: Consumidor final). */
export function BillingForm({ studentId, billing }: { studentId: string; billing: BillingDto }) {
  const [state, action] = useActionState(saveBillingAction, initialFormState);
  const [open, setOpen] = useState(false);
  const all = useT();
  const t = all.pay.billing;
  useEffect(() => {
    if (state.ok) setOpen(false);
  }, [state]);
  const summary = billing.name
    ? `${billing.name}${billing.rtn ? ` · RTN ${billing.rtn}` : ""}`
    : t.finalConsumer;
  if (!open)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-slate-600">
          {t.billedTo} <strong className="text-slate-900">{summary}</strong>
        </p>
        <button
          type="button"
          className="font-semibold text-brand-700 hover:underline"
          onClick={() => setOpen(true)}
        >
          {t.change}
        </button>
      </div>
    );
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={studentId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          name="name"
          label={t.name}
          defaultValue={state.values?.name ?? billing.name ?? ""}
          state={state}
        />
        <Field
          name="rtn"
          label={t.rtn}
          inputMode="numeric"
          defaultValue={state.values?.rtn ?? billing.rtn ?? ""}
          state={state}
        />
      </div>
      <p className="text-xs text-slate-500">{t.blankHint}</p>
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingText={all.shell.common.saving}>{all.shell.common.save}</SubmitButton>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
          {all.shell.common.cancel}
        </button>
      </div>
    </form>
  );
}
