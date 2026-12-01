import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { academic } from "@/lib/academic";
import { requireRole } from "@/lib/dal";

export const metadata: Metadata = { title: "Pago" };

/**
 * Regreso desde Tilopay con sesión (`?code=…&order=…`). El servicio académico le pregunta a Tilopay cómo
 * terminó la orden: aprobada → recibo; rechazada o cancelada → se avisa que no se cobró.
 */
export default async function PaymentReturnPage({ searchParams }: PageProps<"/panel/pagos/volver">) {
  const session = await requireRole("padre", "estudiante", "admin", "secretaria");
  // El alumno que responde por sí mismo vuelve a «Mis pagos»; la familia, a «Pagos».
  const home = session.user.role === "estudiante" ? "/panel/pagos/mis-pagos" : "/panel/pagos/familia";
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const orderId = one(q.order);
  const code = one(q.code).slice(0, 10);
  if (!/^[A-Za-z0-9]{4,40}$/.test(orderId)) redirect("/panel");
  const result = await academic
    .completeOnline(session.accessToken, { orderId, code: code || undefined })
    .catch(() => null);
  if (result?.status === "confirmado") redirect(`/panel/pagos/recibo/${result.paymentId}?nuevo=1`);
  if (result?.status === "cancelado") redirect(`${home}?cancelado=1`);

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">No pudimos confirmar el pago todavía</h1>
      <p className="text-sm text-slate-600">
        Si Tilopay te mostró el pago como aprobado, espera un momento y vuelve a abrir esta página. Si no, no
        se hizo ningún cobro.
      </p>
      <Link href={home} className="btn-primary">
        Volver a Pagos
      </Link>
    </div>
  );
}
