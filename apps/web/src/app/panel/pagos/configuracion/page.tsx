import type { Metadata } from "next";
import Link from "next/link";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";
import { BankInfoForm, PaymentRemindersForm, PaymentSettingsForm } from "../forms";

export const metadata: Metadata = { title: "Configurar pagos" };

/**
 * La dirección configura los recordatorios de pago, escribe las cuentas del centro para depósitos y
 * transferencias, y conecta la cuenta de Tilopay (el dinero de las tarjetas llega directo al centro).
 */
export default async function PaymentSettingsPage() {
  const session = await requireRole("admin");
  const settings = await academic.paymentSettings(session.accessToken);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/panel/pagos" className="text-sm text-slate-500 hover:text-slate-900">
          ← Pagos
        </Link>
        <h1 className="titulo-pagina mt-2">Configurar pagos</h1>
      </div>
      <section className="card space-y-3 p-5">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Recordatorios de pago</h2>
        <p className="text-sm text-slate-600">
          CONECTA le avisa al teléfono a la familia cuando un pago está por vencer y, si no paga, al día
          siguiente de vencer y luego cada semana (hasta tres veces). El aviso no dice montos: la familia abre
          CONECTA para ver su estado de cuenta. Solo lo reciben las familias con cuenta y con los avisos
          activados.
        </p>
        <PaymentRemindersForm reminders={settings.reminders} />
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Depósitos y transferencias</h2>
        <p className="text-sm text-slate-600">
          Las familias que depositan o transfieren avisan desde CONECTA con el número de referencia y la foto
          del comprobante. La secretaría lo confirma en «Pagos por confirmar» y se genera el recibo.
        </p>
        <BankInfoForm bankInfo={settings.bankInfo} />
      </section>
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Pago con tarjeta (Tilopay)</h2>
        <p className="mt-1 text-sm text-slate-500">
          Las familias pagan en la página segura de Tilopay y el dinero llega a la cuenta del centro. CONECTA
          no ve los datos de las tarjetas.
        </p>
      </div>
      <section className="card space-y-3 p-5 text-sm text-slate-600">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">Dónde están los datos</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Entra a tu cuenta de Tilopay (admin.tilopay.com) → <strong>Integraciones de plataforma</strong>.
          </li>
          <li>
            Copia el <strong>API Key</strong>, el <strong>API User</strong> y el <strong>API Password</strong>{" "}
            y escríbelos aquí. No los mandes por WhatsApp ni por correo a nadie.
          </li>
          <li>
            Mientras tu cuenta de Tilopay esté en modo de prueba, elige «En modo de prueba»: los pagos se
            hacen con las tarjetas de prueba de Tilopay y el recibo dice «PAGO DE PRUEBA».
          </li>
          <li>
            Cuando Tilopay active los cobros reales, cambia a «En producción». Desde ese momento CONECTA no
            acepta pagos de prueba.
          </li>
        </ol>
      </section>
      {!settings.canStoreSecrets && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Esta instalación todavía no tiene la llave para guardar contraseñas de la pasarela: el pago con
          tarjeta no se puede activar.
        </p>
      )}
      <section className="card p-5">
        <PaymentSettingsForm settings={settings} />
      </section>
    </div>
  );
}
