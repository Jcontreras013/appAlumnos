import type { Route } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";

/** Enlace al formulario de avisos ya listo para la familia de un alumno. */
export function familyNoticeHref(studentId: string, name: string, kind: "aviso" | "cita" = "aviso"): Route {
  const params = new URLSearchParams({ alumno: studentId, nombre: name });
  if (kind === "cita") params.set("tipo", "cita");
  return `/panel/avisos?${params}` as Route;
}

/**
 * Junto a un alumno que necesita atención: escribirle a su familia o pedirle una cita sin buscarla.
 * Los dos abren el formulario de avisos listo para esa familia (la cita pide que respondan si asisten).
 */
export function FamilyActions({ studentId, name }: { studentId: string; name: string }) {
  return (
    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
      <Link
        href={familyNoticeHref(studentId, name)}
        className="inline-flex items-center gap-1 text-brand-700 hover:underline"
      >
        <Icon name="megaphone" className="size-3.5" />
        Avisar a la familia
      </Link>
      <Link
        href={familyNoticeHref(studentId, name, "cita")}
        className="inline-flex items-center gap-1 text-brand-700 hover:underline"
      >
        <Icon name="calendar" className="size-3.5" />
        Pedir cita
      </Link>
    </span>
  );
}
