import Link from "next/link";

/** «← Configuración»: vuelve a la pantalla con todos los ajustes (las pantallas de ajustes la llevan arriba). */
export function SettingsBack({ label = "Configuración" }: { label?: string }) {
  return (
    <Link href="/panel/configuracion" className="text-sm text-slate-500 hover:text-slate-900 print:hidden">
      ← {label}
    </Link>
  );
}
