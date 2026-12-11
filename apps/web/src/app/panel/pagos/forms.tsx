"use client";

import {
  BANK_PAYMENT_METHODS,
  type ChargeDto,
  classFileTypeOf,
  formatDay,
  formatFileSize,
  formatLempiras,
  HONDURAS_BANKS,
  isBankMethod,
  OFFICE_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentSettingsDto,
  TAX_KIND_LABELS,
  TAX_KINDS,
  todayInHonduras,
} from "@escolar/shared";
import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useActionState,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { Field, FormAlert, SelectField, SubmitButton, TextAreaField } from "@/components/form-controls";
import { type FormState, initialFormState } from "@/lib/form-state";
import { isPhoto, readyToUpload } from "@/lib/photo";
import { toast } from "@/lib/toast";
import { uploadError, uploadFile } from "@/lib/upload-client";
import {
  type CheckoutState,
  confirmReportAction,
  createFeeAction,
  type PaymentFormState,
  payOnlineAction,
  recordPaymentAction,
  rejectReportAction,
  reportPaymentAction,
  saveBankInfoAction,
  savePaymentRemindersAction,
  savePaymentSettingsAction,
  sendPaymentRemindersAction,
  voidPaymentAction,
} from "./actions";

type Option = { value: string; label: string };

const KeepPending = createContext(false);

/**
 * Formulario que conserva lo marcado y lo escrito si vuelve con un error. Con `<form action>`, React
 * vacía el formulario al terminar la acción: las casillas de los cobros y la forma de pago se veían
 * en blanco aunque el total seguía contando lo marcado.
 */
function KeepForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => void;
  className?: string;
  children: ReactNode;
}) {
  const [pending, start] = useTransition();
  return (
    <form
      className={className}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        start(() => action(formData));
      }}
    >
      <KeepPending.Provider value={pending}>{children}</KeepPending.Provider>
    </form>
  );
}

function KeepSubmit({ children, pendingText }: { children: ReactNode; pendingText: string }) {
  const pending = useContext(KeepPending);
  return (
    <button type="submit" className="btn-primary w-full sm:w-auto" disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

/** Nuevo cobro: para todo el centro, un grado o una sección (o un alumno, desde su estado de cuenta). */
export function FeeForm({
  grades,
  sections,
  studentId,
  invoicing = false,
}: {
  grades: Option[];
  sections: Option[];
  studentId?: string;
  /** El centro factura con CAI: se pregunta si el cobro lleva ISV. */
  invoicing?: boolean;
}) {
  const [state, action] = useActionState(createFeeAction, initialFormState);
  const [scope, setScope] = useState(studentId ? "alumno" : (state.values?.scope ?? "centro"));
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <Field name="name" label="Concepto" placeholder="Mensualidad de febrero" required state={state} />
      <div className="grid grid-cols-2 gap-3">
        <Field
          name="amount"
          label="Monto (L)"
          inputMode="decimal"
          placeholder="1,500.00"
          required
          state={state}
        />
        <Field name="dueOn" label="Vence" type="date" required state={state} />
      </div>
      {studentId ? (
        <>
          <input type="hidden" name="scope" value="alumno" />
          <input type="hidden" name="targetId" value={studentId} />
        </>
      ) : (
        <>
          <div>
            <label htmlFor="campo-scope" className="label">
              ¿A quiénes?
            </label>
            <select
              id="campo-scope"
              name="scope"
              className="input"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="centro">Todo el centro</option>
              <option value="grado">Un grado</option>
              <option value="seccion">Una sección</option>
            </select>
          </div>
          {scope === "grado" && (
            <SelectField name="gradeId" label="Grado" options={grades} placeholder="Elige…" state={state} />
          )}
          {scope === "seccion" && (
            <SelectField
              name="sectionId"
              label="Sección"
              options={sections}
              placeholder="Elige…"
              state={state}
            />
          )}
          {state.fields?.targetId && <p className="text-xs text-red-600">{state.fields.targetId}</p>}
        </>
      )}
      {invoicing && (
        <div>
          <SelectField
            name="taxKind"
            label="ISV en la factura"
            options={TAX_KINDS.map((k) => ({ value: k, label: TAX_KIND_LABELS[k] }))}
            defaultValue="exento"
            state={state}
          />
          <p className="mt-1 text-xs text-slate-500">
            La enseñanza va exenta. Útiles, uniformes o transporte pueden llevar ISV: confírmalo con el
            contador.
          </p>
        </div>
      )}
      <p className="text-xs text-slate-500">Se crea un cobro para cada alumno matriculado a quien aplique.</p>
      <SubmitButton pendingText="Creando…">Crear cobro</SubmitButton>
    </form>
  );
}

/** Lista de cobros pendientes con casillas (para pagar en la oficina o con tarjeta). */
function PendingCharges({
  charges,
  all = false,
  error,
}: {
  charges: ChargeDto[];
  /** Todos marcados al llegar (al avisar un depósito); si no, solo los vencidos. */
  all?: boolean;
  error?: string;
}) {
  const [picked, setPicked] = useState<string[]>(charges.filter((c) => all || c.overdue).map((c) => c.id));
  const total = charges.filter((c) => picked.includes(c.id)).reduce((sum, c) => sum + c.amountCents, 0);
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {charges.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
              <input
                type="checkbox"
                name="chargeIds"
                value={c.id}
                checked={picked.includes(c.id)}
                onChange={(e) =>
                  setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((id) => id !== c.id)))
                }
                className="size-4 accent-brand-600"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-slate-900">{c.name}</span>
                <span className={`text-xs ${c.overdue ? "text-amber-700" : "text-slate-500"}`}>
                  {c.overdue ? "Vencido el " : "Vence el "}
                  {formatDay(c.dueOn)}
                </span>
              </span>
              <span className="tabular-nums font-medium">{formatLempiras(c.amountCents)}</span>
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-right text-sm">
        Total: <strong className="tabular-nums">{formatLempiras(total)}</strong>
      </p>
    </div>
  );
}

const PROOF_MAX = 10 * 1024 * 1024;
const PROOF_ACCEPT = "image/*,.pdf,application/pdf";

/**
 * Sube la foto o el PDF del comprobante de un pago (la foto, achicada antes en el teléfono).
 * Devuelve el mensaje de error, o null si subió.
 */
async function sendProof(paymentId: string, picked: File): Promise<string | null> {
  const file = await readyToUpload(picked);
  const problem = proofProblem(file, true);
  if (problem) return problem;
  const type = classFileTypeOf(file.name, file.type);
  if (!type) return "El comprobante debe ser una foto o un PDF.";
  const res = await uploadFile(`/api/pagos/${paymentId}/comprobante`, file, type);
  return res.status === 201 ? null : uploadError(res);
}

/**
 * Revisa el archivo elegido antes de enviar (tipo y peso). Una foto pesada no es problema: se achica
 * antes de subirla, así que su peso se mira después (`shrunk`).
 */
function proofProblem(file: File | undefined, shrunk = false): string | null {
  if (!file) return null;
  const type = classFileTypeOf(file.name, file.type);
  if (!type || !(type.startsWith("image/") || type === "application/pdf"))
    return `«${file.name}» no sirve: sube una foto o un PDF del comprobante.`;
  if (file.size > PROOF_MAX && (shrunk || !isPhoto(file)))
    return `«${file.name}» pesa ${formatFileSize(file.size)}: el máximo es ${formatFileSize(PROOF_MAX)}.`;
  return null;
}

/**
 * Foto o PDF del comprobante. El campo no tiene `name`: el archivo no va con el formulario (las
 * acciones del servidor tienen tope de tamaño), se sube aparte cuando el pago ya existe.
 */
function ProofPicker({
  fileRef,
  label,
}: {
  fileRef: React.RefObject<HTMLInputElement | null>;
  label: string;
}) {
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      <label htmlFor={`${id}-comprobante`} className="label">
        {label}
      </label>
      <input
        ref={fileRef}
        id={`${id}-comprobante`}
        type="file"
        accept={PROOF_ACCEPT}
        className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-medium file:text-brand-700"
        onChange={(e) => {
          const p = proofProblem(e.target.files?.[0]);
          setProblem(p);
          if (p) e.target.value = "";
        }}
      />
      {problem ? (
        <p role="alert" className="text-xs text-red-700">
          {problem}
        </p>
      ) : (
        <p className="text-xs text-slate-500">
          Foto de la boleta o captura de la transferencia. Las fotos se achican solas; un PDF, hasta{" "}
          {formatFileSize(PROOF_MAX)}.
        </p>
      )}
    </div>
  );
}

/** Banco, número de referencia y fecha (solo en depósito o transferencia). */
function BankFields({ state, show }: { state: PaymentFormState; show: boolean }) {
  const id = useId();
  if (!show) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div>
        <Field
          idPrefix={id}
          name="bank"
          label="Banco"
          list={`${id}-bancos`}
          placeholder="Banco Atlántida"
          autoComplete="off"
          required
          state={state}
        />
        <datalist id={`${id}-bancos`}>
          {HONDURAS_BANKS.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </div>
      <Field
        idPrefix={id}
        name="reference"
        label="Número de referencia o boleta"
        autoComplete="off"
        required
        state={state}
      />
      <Field
        idPrefix={id}
        name="paidOn"
        label="Fecha del depósito"
        type="date"
        max={todayInHonduras()}
        defaultValue={state.values?.paidOn || todayInHonduras()}
        required
        state={state}
      />
    </div>
  );
}

/**
 * Envía el formulario y, si el pago quedó guardado, sube el comprobante elegido en el mismo paso (el
 * formulario puede desaparecer al guardarse: los cobros ya no están pendientes). `proofError` dice por
 * qué no subió la foto; el pago queda igual.
 */
type ProofState = PaymentFormState & { proofError?: string };

function withProof(
  action: (prev: PaymentFormState, formData: FormData) => Promise<PaymentFormState>,
  fileRef: React.RefObject<HTMLInputElement | null>,
  /** Al terminar de subir (por ejemplo, volver a pedir la página para ver «Ver comprobante»). */
  after?: () => void,
) {
  return async (prev: PaymentFormState, formData: FormData): Promise<ProofState> => {
    const file = fileRef.current?.files?.[0];
    const result = await action(prev, formData);
    if (!result.paymentId || !file) return result;
    const proofError = await sendProof(result.paymentId, file);
    if (fileRef.current) fileRef.current.value = "";
    after?.();
    return proofError ? { ...result, proofError } : result;
  };
}

/** La oficina registra un pago en efectivo, depósito o transferencia. */
export function RecordPaymentForm({ studentId, charges }: { studentId: string; charges: ChargeDto[] }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [state, action] = useActionState<ProofState, FormData>(
    withProof(recordPaymentAction, fileRef),
    initialFormState,
  );
  const [method, setMethod] = useState(state.values?.method || "efectivo");
  const router = useRouter();
  // Guardado: se abre el recibo (avisando si la foto no subió, para subirla ahí).
  useEffect(() => {
    if (state.paymentId)
      router.push(`/panel/pagos/recibo/${state.paymentId}?nuevo=1${state.proofError ? "&sinfoto=1" : ""}`);
  }, [state.paymentId, state.proofError, router]);
  const free = charges.filter((c) => !c.inReview);
  const inReview = charges.filter((c) => c.inReview);
  return (
    <KeepForm action={action} className="space-y-3">
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={studentId} />
      {inReview.length > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          La familia avisó que ya pagó {inReview.map((c) => c.name).join(", ")}: revísalo en «Pagos por
          confirmar».
        </p>
      )}
      {free.length === 0 ? (
        <p className="text-sm text-slate-500">Todo lo pendiente está en revisión.</p>
      ) : (
        <>
          <PendingCharges charges={free} error={state.fields?.chargeIds} />
          <div>
            <label htmlFor="campo-method" className="label">
              Cómo pagó
            </label>
            <select
              id="campo-method"
              name="method"
              className="input"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {OFFICE_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <BankFields state={state} show={isBankMethod(method)} />
          {isBankMethod(method) && <ProofPicker fileRef={fileRef} label="Foto del comprobante (opcional)" />}
          <KeepSubmit pendingText="Registrando…">Registrar pago y ver recibo</KeepSubmit>
        </>
      )}
    </KeepForm>
  );
}

/**
 * La familia (o el alumno que responde por sí mismo) avisa que ya pagó en el banco. Los cobros quedan
 * «en revisión» hasta que la oficina lo confirma con el estado de cuenta del banco.
 */
export function ReportPaymentForm({
  studentId,
  charges,
  bankInfo,
}: {
  studentId: string;
  charges: ChargeDto[];
  bankInfo: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [state, action] = useActionState<ProofState, FormData>(
    withProof(reportPaymentAction, fileRef, () => router.refresh()),
    initialFormState,
  );
  // Al guardarse, el formulario suele desaparecer (los cobros pasan a «en revisión») y el aviso se ve
  // en «Avisos de pago», con «Subir comprobante» si la foto no subió.
  return (
    <KeepForm action={action} className="space-y-3">
      <FormAlert state={state} />
      {bankInfo && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cuentas del centro</p>
          <p className="whitespace-pre-line">{bankInfo}</p>
        </div>
      )}
      <input type="hidden" name="studentId" value={studentId} />
      <PendingCharges charges={charges} all error={state.fields?.chargeIds} />
      <SelectField
        name="method"
        label="¿Cómo pagaste?"
        defaultValue="deposito"
        options={BANK_PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
        state={state}
      />
      <BankFields state={state} show />
      <ProofPicker fileRef={fileRef} label="Foto o captura del comprobante" />
      <KeepSubmit pendingText="Enviando…">Avisar al centro que ya pagué</KeepSubmit>
      <p className="text-xs text-slate-500">
        La secretaría revisa el depósito en el banco y te deja el recibo aquí. Mientras tanto, esos cobros
        quedan «en revisión».
      </p>
    </KeepForm>
  );
}

/** Subir o cambiar el comprobante de un aviso en revisión (o la oficina, de un pago ya registrado). */
export function ProofUpload({ paymentId, label }: { paymentId: string; label: string }) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    const problem = proofProblem(file);
    if (problem || !file) {
      setError(problem);
      input.value = "";
      return;
    }
    setBusy(true);
    setError(await sendProof(paymentId, file));
    setBusy(false);
    input.value = "";
    router.refresh();
  }
  return (
    <div className="space-y-1">
      <label
        htmlFor={`${id}-subir`}
        className="cursor-pointer text-xs font-semibold text-brand-700 hover:underline"
      >
        {busy ? "Subiendo…" : label}
      </label>
      <input
        id={`${id}-subir`}
        type="file"
        accept={PROOF_ACCEPT}
        disabled={busy}
        className="sr-only"
        onChange={(e) => void pick(e.target)}
      />
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** La oficina confirma el aviso (encontró el dinero) o lo rechaza diciendo por qué. */
export function ReviewReportForms({ id }: { id: string }) {
  // Al confirmar o rechazar, la tarjeta sale de la lista: el aviso flotante se lanza aquí mismo.
  const announce =
    (act: (prev: FormState, formData: FormData) => Promise<FormState>) =>
    async (prev: FormState, formData: FormData) => {
      const result = await act(prev, formData);
      if (result.ok && result.message) toast(result.message, "ok");
      return result.ok ? { ...result, message: undefined } : result;
    };
  const [confirmState, confirm] = useActionState(announce(confirmReportAction), initialFormState);
  const [rejectState, reject] = useActionState(announce(rejectReportAction), initialFormState);
  const [rejecting, setRejecting] = useState(false);
  const fieldId = useId();
  return (
    <div className="space-y-2">
      <FormAlert state={confirmState} />
      <FormAlert state={rejectState} />
      {!rejecting ? (
        <div className="flex flex-wrap gap-2">
          <form action={confirm}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton pendingText="Confirmando…">✓ Ya está en el banco: confirmar</SubmitButton>
          </form>
          <button type="button" className="btn-secondary" onClick={() => setRejecting(true)}>
            No aparece: rechazar
          </button>
        </div>
      ) : (
        <form action={reject} className="space-y-2" noValidate>
          <input type="hidden" name="id" value={id} />
          <Field
            idPrefix={fieldId}
            name="reason"
            label="Por qué no se confirma (lo ve la familia)"
            placeholder="No aparece en el estado de cuenta del banco"
            required
            state={rejectState}
          />
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingText="Rechazando…">Rechazar aviso</SubmitButton>
            <button type="button" className="btn-secondary" onClick={() => setRejecting(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** La dirección escribe las cuentas del centro donde las familias depositan o transfieren. */
export function BankInfoForm({ bankInfo }: { bankInfo: string }) {
  const [state, action] = useActionState(saveBankInfoAction, initialFormState);
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormAlert state={state} />
      <TextAreaField
        name="bankInfo"
        label="Cuentas para depósitos y transferencias"
        rows={4}
        defaultValue={state.values?.bankInfo ?? bankInfo}
        placeholder={"BAC Credomatic · cuenta de ahorro 123456789\nA nombre de: Centro Educativo …"}
        hint="Las familias lo ven cuando avisan que ya pagaron. No escribas contraseñas ni datos de acceso."
        state={state}
      />
      <SubmitButton pendingText="Guardando…">Guardar cuentas</SubmitButton>
    </form>
  );
}

export function VoidPaymentForm({ id }: { id: string }) {
  const [state, action] = useActionState(voidPaymentAction, initialFormState);
  const [open, setOpen] = useState(false);
  if (state.ok) return <FormAlert state={state} />;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-slate-500 hover:text-red-700"
      >
        Anular
      </button>
    );
  }
  return (
    <form action={action} className="mt-2 space-y-2" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="id" value={id} />
      <Field name="reason" label="Por qué se anula" required state={state} />
      <p className="text-xs text-slate-500">
        Si fue con tarjeta, anularlo aquí no devuelve el dinero: la devolución se hace en Tilopay.
      </p>
      <SubmitButton pendingText="Anulando…">Anular pago</SubmitButton>
    </form>
  );
}

/** La familia elige qué pagar y va a la página segura de Tilopay. */
export function PayOnlineForm({
  studentId,
  charges,
  email,
}: {
  studentId: string;
  charges: ChargeDto[];
  email: string;
}) {
  const [state, action] = useActionState<CheckoutState, FormData>(payOnlineAction, initialFormState);
  const shown = { ...state, values: { email, ...state.values } };
  const router = useRouter();
  // Con el enlace de Tilopay listo se abre su página segura de pago. En la app de Android se abre en el
  // navegador del teléfono, donde la verificación del banco funciona completa; al volver a la app se
  // actualiza el estado de cuenta.
  const url = state.checkout?.url ?? null;
  useEffect(() => {
    if (!url) return;
    window.location.assign(url);
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [url, router]);
  if (url) {
    return (
      <div className="space-y-2 text-sm text-slate-600">
        <p>
          Se abrió la página segura de Tilopay. Cuando termines de pagar, vuelve aquí: tu pago aparecerá en
          tus recibos.
        </p>
        <a href={url} className="btn-primary inline-flex" rel="noopener">
          Abrir la página de pago
        </a>
      </div>
    );
  }
  return (
    <KeepForm action={action} className="space-y-3">
      <FormAlert state={state} />
      <input type="hidden" name="studentId" value={studentId} />
      <PendingCharges charges={charges} />
      <Field
        name="email"
        label="Correo para el comprobante"
        type="email"
        autoComplete="email"
        required
        state={shown}
      />
      <KeepSubmit pendingText="Abriendo el pago seguro…">Pagar con tarjeta</KeepSubmit>
      <p className="text-xs text-slate-500">
        Pagas en la página segura de Tilopay (Visa y Mastercard, con verificación de tu banco). CONECTA no ve
        los datos de tu tarjeta.
      </p>
    </KeepForm>
  );
}

/** La dirección conecta la cuenta de Tilopay del centro. */
export function PaymentSettingsForm({ settings }: { settings: PaymentSettingsDto }) {
  const [state, action] = useActionState(savePaymentSettingsAction, initialFormState);
  const v = { apiKey: settings.apiKey, apiUser: settings.apiUser, mode: settings.mode, ...state.values };
  return (
    <form action={action} className="space-y-4" noValidate autoComplete="off">
      <FormAlert state={state} />
      <label className="flex items-center gap-3 text-sm font-medium text-slate-900">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={settings.enabled}
          className="size-4 accent-brand-600"
        />
        Las familias pueden pagar con tarjeta en línea
      </label>
      <SelectField
        name="mode"
        label="¿Cómo está la cuenta de Tilopay?"
        defaultValue={v.mode}
        options={[
          { value: "sandbox", label: "En modo de prueba: no se cobra de verdad" },
          { value: "produccion", label: "En producción: cobros reales" },
        ]}
        state={state}
      />
      <Field name="apiKey" label="API Key" required autoComplete="off" state={{ ...state, values: v }} />
      <Field name="apiUser" label="API User" required autoComplete="off" state={{ ...state, values: v }} />
      <Field
        name="apiPassword"
        label="API Password"
        type="password"
        autoComplete="new-password"
        hint={
          settings.hasPassword
            ? "Ya hay una guardada (no se muestra). Escribe otra solo si quieres cambiarla."
            : "Se guarda cifrada y nunca se vuelve a mostrar."
        }
        state={state}
      />
      <SubmitButton pendingText="Guardando…">Guardar</SubmitButton>
    </form>
  );
}

/** La dirección enciende o apaga los recordatorios automáticos y elige cuántos días antes salen. */
export function PaymentRemindersForm({ reminders }: { reminders: PaymentSettingsDto["reminders"] }) {
  const [state, action] = useActionState(savePaymentRemindersAction, initialFormState);
  const values = { daysBefore: String(reminders.daysBefore), ...state.values };
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <label className="flex items-center gap-3 text-sm font-medium text-slate-900">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={state.values ? state.values.enabled === "on" : reminders.enabled}
          className="size-4 accent-brand-600"
        />
        Recordar los pagos a las familias automáticamente
      </label>
      <Field
        name="daysBefore"
        label="¿Cuántos días antes de que venza?"
        type="number"
        inputMode="numeric"
        min={1}
        max={10}
        hint="Entre 1 y 10 días. El aviso sale una vez, entre 9 de la mañana y 7 de la noche."
        state={{ ...state, values }}
      />
      <SubmitButton pendingText="Guardando…">Guardar recordatorios</SubmitButton>
    </form>
  );
}

/** «Recordar»: avisa al teléfono de la familia que tiene un pago pendiente (una vez al día). */
export function RemindButton({ studentId, reachable }: { studentId: string; reachable: boolean }) {
  const [pending, start] = useTransition();
  if (!reachable) {
    return (
      <span
        className="shrink-0 text-xs text-slate-400"
        title="Nadie de su familia tiene cuenta en CONECTA: dale acceso desde su ficha."
      >
        Sin cuenta
      </span>
    );
  }
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await sendPaymentRemindersAction(studentId);
          toast(res.message, res.ok ? "ok" : "error");
        })
      }
      className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50"
    >
      {pending ? "Enviando…" : "Recordar"}
    </button>
  );
}

/** Recordar de una vez a todas las familias con saldo vencido (las que tienen cuenta en CONECTA). */
export function RemindAllButton({ families }: { families: number }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const who = `${families} ${families === 1 ? "familia" : "familias"}`;
        if (!window.confirm(`¿Recordar el pago a ${who} con saldo vencido? Les llega un aviso al teléfono.`))
          return;
        start(async () => {
          const res = await sendPaymentRemindersAction();
          toast(res.message, res.ok ? "ok" : "error");
        });
      }}
      className="btn-secondary"
    >
      {pending ? "Enviando…" : "Recordar a quienes tienen saldo vencido"}
    </button>
  );
}
