import {
  formatDate,
  formatLempiras,
  monthLabel,
  type PlatformChargeDto,
  type PlatformSchoolDetailDto,
  type PlatformSchoolSignalsDto,
  type PlatformUsageSummaryDto,
  type SchoolHealth,
  type SchoolHealthLevel,
  schoolHealth,
} from "@escolar/shared";

/** «hoy», «ayer», «hace 5 días» o la fecha si pasó más de un mes. */
export function sinceLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "Nunca";
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Hoy";
  if (days === 1) return "Ayer";
  if (days < 31) return `Hace ${days} días`;
  return formatDate(iso);
}

/** El semáforo de un colegio con lo que hay en la lista (uso de identity, señales de academic, deuda). */
export function healthOf(
  school: { active: boolean },
  usage: PlatformUsageSummaryDto | undefined,
  signals: PlatformSchoolSignalsDto | undefined,
  owedMonths: number,
  now = new Date(),
): SchoolHealth {
  return schoolHealth({
    now,
    active: school.active,
    lastActiveAt: usage?.lastActiveAt ?? null,
    inClassPeriod: signals?.inClassPeriod ?? false,
    sections: signals?.sections ?? 0,
    sectionsWithAttendance7d: signals?.sectionsWithAttendance7d ?? 0,
    teachers: usage?.teachers ?? 0,
    teachersActive7d: usage?.teachersActive7d ?? 0,
    owedMonths,
  });
}

/** Colores del semáforo (en modo oscuro la paleta ya los ajusta). */
export const HEALTH_PILL: Record<SchoolHealthLevel, string> = {
  bien: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  atencion: "bg-amber-50 text-amber-800 ring-amber-200",
  riesgo: "bg-red-50 text-red-700 ring-red-200",
};

export const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("es-HN")} ${n === 1 ? one : many}`;

/** Lo que el equipo le escribe al contacto del colegio por WhatsApp o correo. */
export function statementMessage(detail: PlatformSchoolDetailDto): string {
  const { school, contact, billing } = detail;
  const hello = contact?.contactName ? `Buen día, ${contact.contactName}.` : "Buen día.";
  const owed =
    billing.pendingMonths > 0
      ? ` Saldo pendiente: ${formatLempiras(billing.pendingCents)} (${plural(billing.pendingMonths, "mes", "meses")}).`
      : " Su cuenta está al día. ¡Gracias!";
  return `${hello} Le compartimos el estado de cuenta de ${school.name} en CONECTA.${owed} Le enviamos el PDF. Cualquier consulta, a la orden. Jc-System · WhatsApp +504 8776-4208`;
}

/** El mensaje que acompaña el recibo (pagado) o el aviso de cobro (pendiente) de un mes. */
export function chargeMessage(detail: PlatformSchoolDetailDto, charge: PlatformChargeDto): string {
  const name = detail.contact?.contactName;
  const hello = name ? `Buen día, ${name}.` : "Buen día.";
  const month = monthLabel(charge.period);
  const body =
    charge.status === "pagado"
      ? ` Le compartimos el recibo de pago de CONECTA de ${month} por ${formatLempiras(charge.totalCents)}. ¡Gracias por su pago!`
      : ` Le compartimos el aviso de cobro de CONECTA de ${month}: ${formatLempiras(charge.totalCents)} (${plural(charge.students, "alumno", "alumnos")} × ${formatLempiras(charge.priceCents)}).`;
  return `${hello}${body} Le enviamos el PDF. Cualquier consulta, a la orden. Jc-System · WhatsApp +504 8776-4208`;
}

/** Enlace de correo con asunto y mensaje escritos. */
export function mailtoLink(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
