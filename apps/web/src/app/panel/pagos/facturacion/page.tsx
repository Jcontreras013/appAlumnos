import { type FiscalRangeStatus, formatDay } from "@escolar/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { retireFiscalRangeAction } from "../invoice-actions";
import { FiscalRangeForm, FiscalSettingsForm } from "../invoice-forms";

export const metadata: Metadata = { title: "Facturación" };

const STATUS: Record<FiscalRangeStatus, { label: string; tone: string }> = {
  activo: { label: "En uso", tone: "bg-emerald-50 text-emerald-800" },
  en_espera: { label: "Sigue después", tone: "bg-brand-50 text-brand-800" },
  agotado: { label: "Agotado", tone: "bg-slate-100 text-slate-600" },
  vencido: { label: "Vencido", tone: "bg-amber-50 text-amber-800" },
  retirado: { label: "Dado de baja", tone: "bg-slate-100 text-slate-500" },
};

/**
 * Facturación con CAI: los datos del centro como emisor y los rangos que autoriza la SAR. La dirección
 * los registra una vez; después cada pago sale con su factura.
 */
export default async function InvoicingSettingsPage() {
  const session = await requireRole("admin");
  const settings = await academic.fiscalSettings(session.accessToken);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/panel/pagos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Pagos
        </Link>
        <h1 className="titulo-pagina mt-2">Facturación con CAI</h1>
        <p className="mt-1 text-sm text-slate-500">
          Cada pago puede salir con su factura del Régimen de Facturación de la SAR: con el CAI, el rango
          autorizado, la fecha límite de emisión y el ISV separado.{" "}
          <Link href="/panel/pagos/facturas" className="font-semibold text-brand-700 hover:underline">
            Ver las facturas del mes
          </Link>
        </p>
      </div>

      {settings.warnings.map((w) => (
        <p
          key={w}
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {w}
        </p>
      ))}

      <section className="card space-y-3 p-5 text-sm text-slate-600">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Antes de empezar</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            En la Oficina Virtual de la SAR, el centro pide la autorización para emitir facturas con su
            sistema (como autoimpresor). La SAR da el <strong>CAI</strong>, el <strong>rango</strong> de
            números y la <strong>fecha límite de emisión</strong>.
          </li>
          <li>Escribe aquí los datos del centro tal como están en el RTN, y registra ese CAI.</li>
          <li>
            Cada cobro tiene su tratamiento del ISV: la matrícula y la colegiatura van{" "}
            <strong>exentas</strong> (servicios de enseñanza); lo que se vende, como uniformes o libros, puede
            ir <strong>gravado</strong>. Confírmalo con el contador del centro.
          </li>
          <li>
            Cuando se acerque el final del rango o la fecha límite, CONECTA avisa aquí para pedir el siguiente
            CAI a tiempo.
          </li>
        </ol>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Datos del emisor</h2>
        <FiscalSettingsForm settings={settings} />
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Rangos autorizados (CAI)</h2>
          <p className="text-sm text-slate-500">
            Las facturas usan los números en orden; con dos rangos vigentes, primero se termina el más
            antiguo.
          </p>
        </div>
        {settings.ranges.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {settings.ranges.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-3 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-mono text-xs text-slate-900">{r.cai}</p>
                  <p className="text-slate-700">{r.label}</p>
                  <p className="text-xs text-slate-500">
                    Fecha límite: {formatDay(r.deadline)} · Usadas {r.used} · Quedan {r.remaining} · Registró{" "}
                    {r.createdByName}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[r.status].tone}`}>
                    {STATUS[r.status].label}
                  </span>
                  {(r.status === "activo" || r.status === "en_espera") && (
                    <form action={retireFiscalRangeAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button
                        type="submit"
                        className="text-xs font-semibold text-slate-500 hover:text-red-700"
                      >
                        Dar de baja
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <FiscalRangeForm />
      </section>
    </div>
  );
}
