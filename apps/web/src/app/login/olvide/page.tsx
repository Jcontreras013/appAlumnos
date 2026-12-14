import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/brand";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT()).auth.forgotTitle };
}

/**
 * Muchas cuentas (familias y personal de escuelas públicas) no tienen correo: la contraseña la
 * restablece quien está a cargo, con una temporal que se cambia al entrar.
 */
export default async function ForgotPasswordPage() {
  const t = (await getT()).auth;
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="card w-full max-w-lg space-y-5 p-6 sm:p-8">
        <div>
          <p className="text-sm font-semibold text-brand-700">{APP_NAME}</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{t.forgotTitle}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.forgotText}</p>
        </div>
        <ul className="space-y-3 text-sm">
          <li className="rounded-lg bg-slate-50 p-3">
            <strong className="text-slate-900">{t.forgotFamilies}</strong> {t.forgotFamiliesText}
          </li>
          <li className="rounded-lg bg-slate-50 p-3">
            <strong className="text-slate-900">{t.forgotStaff}</strong> {t.forgotStaffText}
          </li>
          <li className="rounded-lg bg-slate-50 p-3">
            <strong className="text-slate-900">{t.forgotDirectors}</strong> {t.forgotDirectorsText}
          </li>
        </ul>
        <p className="text-xs text-slate-500">{t.forgotLocked}</p>
        <Link href="/login" className="btn-secondary">
          {t.backToLogin}
        </Link>
      </div>
    </main>
  );
}
