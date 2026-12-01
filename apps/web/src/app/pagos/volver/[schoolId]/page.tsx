import { formatLempiras } from "@escolar/shared";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { academic } from "@/lib/academic";
import { APP_MARK, APP_NAME } from "@/lib/brand";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/session-cookies";

export const metadata: Metadata = { title: "Pago con tarjeta" };

/**
 * Regreso desde Tilopay (agrega `?code=…&order=…`). Es pública a propósito: en la app de Android el pago
 * se hace en el navegador del teléfono, donde la persona no tiene la sesión de CONECTA. Lo que trae la
 * dirección no confirma nada: el servicio académico le pregunta a Tilopay, con las credenciales del
 * centro, cómo terminó la orden. Quien sí tiene sesión en este navegador pasa directo a su recibo.
 */
export default async function PaymentBackPage({
  params,
  searchParams,
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { schoolId } = await params;
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const orderId = one(q.order);
  const code = one(q.code).slice(0, 10);
  if (!/^[0-9a-f-]{36}$/i.test(schoolId) || !/^[A-Za-z0-9]{4,40}$/.test(orderId)) redirect("/");

  const result = await academic
    .returnOnline(schoolId, { orderId, code: code || undefined })
    .catch(() => null);
  const jar = await cookies();
  const signedIn = Boolean(jar.get(ACCESS_COOKIE) || jar.get(REFRESH_COOKIE));
  if (result?.status === "confirmado" && signedIn) {
    redirect(`/panel/pagos/recibo/${result.paymentId}?nuevo=1`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="card space-y-4 p-6 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-brand-600 text-lg font-semibold text-white">
          {APP_MARK}
        </span>
        {result?.status === "confirmado" ? (
          <>
            <h1 className="text-xl font-semibold text-slate-900">¡Pago recibido!</h1>
            <p className="text-sm text-slate-600">
              Se pagaron <strong>{formatLempiras(result.amountCents)}</strong>
              {result.receiptNumber ? ` · Recibo N.º ${result.receiptNumber}` : ""}. Tilopay también te envía
              el comprobante por correo.
            </p>
            {result.test && (
              <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
                Fue un pago de prueba: no se cobró dinero de verdad.
              </p>
            )}
            {result.duplicate && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Ese cobro ya estaba pagado: el centro revisará la devolución de este pago.
              </p>
            )}
          </>
        ) : result?.status === "cancelado" ? (
          <>
            <h1 className="text-xl font-semibold text-slate-900">No se hizo el cobro</h1>
            <p className="text-sm text-slate-600">
              {one(q.description)
                ? `Tilopay respondió: «${one(q.description).slice(0, 160)}». `
                : "Cancelaste el pago o el banco no lo aprobó. "}
              Puedes intentarlo de nuevo cuando quieras.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold text-slate-900">No pudimos confirmar el pago todavía</h1>
            <p className="text-sm text-slate-600">
              Si Tilopay te mostró el pago como aprobado, espera un momento y toca «Revisar otra vez». Si no,
              no se hizo ningún cobro.
            </p>
            <a
              href={`/pagos/volver/${schoolId}?${new URLSearchParams({ order: orderId, code })}`}
              className="btn-secondary inline-flex justify-center"
            >
              Revisar otra vez
            </a>
          </>
        )}
        <p className="text-sm text-slate-500">
          Si pagaste desde la app de {APP_NAME}, ya puedes cerrar esta página y volver a la app: tu pago
          aparece en «Pagos».
        </p>
        <Link href="/panel" className="btn-primary inline-flex justify-center">
          Ir a {APP_NAME}
        </Link>
      </div>
    </main>
  );
}
