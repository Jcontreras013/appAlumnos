import type { AdmissionStatus } from "@escolar/shared";

export const STATUS_TONE: Record<AdmissionStatus, string> = {
  recibida: "bg-sky-100 text-sky-800",
  en_revision: "bg-indigo-100 text-indigo-800",
  aceptada: "bg-emerald-100 text-emerald-800",
  en_espera: "bg-amber-100 text-amber-800",
  rechazada: "bg-slate-200 text-slate-700",
  matriculada: "bg-emerald-600 text-white",
};
