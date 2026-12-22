import { z } from "zod";
import type { SchoolRole } from "./roles";

/*
 * Mensajes entre el personal del centro: conversaciones de dos personas, como un chat. En esta
 * primera etapa entre maestros, dirección y secretaría; las familias quedan para más adelante.
 *
 * - Los mensajes no se borran: son el registro de lo que se habló.
 * - Cada persona ve si el otro ya leyó lo que le escribió ("visto").
 * - Avisos en el celular solo en horario de atención; lo que llega de noche o el fin de semana se
 *   avisa al empezar la jornada.
 */

/** Quiénes usan los mensajes. Agregar un cargo aquí lo habilita en el panel y en el servicio. */
export const MESSAGING_ROLES = ["admin", "secretaria", "docente"] as const satisfies readonly SchoolRole[];
export type MessagingRole = (typeof MESSAGING_ROLES)[number];

export const MESSAGE_MAX_LENGTH = 2000;

export const messageInputSchema = z.object({
  body: z
    .string({ error: "Escribe el mensaje" })
    .trim()
    .min(1, { error: "Escribe el mensaje" })
    .max(MESSAGE_MAX_LENGTH, { error: `Máximo ${MESSAGE_MAX_LENGTH} caracteres` }),
});
export type MessageInput = z.infer<typeof messageInputSchema>;

export const startConversationSchema = z.object({ userId: z.uuid({ error: "Elige a una persona" }) });

/** Persona del centro a la que se le puede escribir. */
export interface MessageContactDto {
  userId: string;
  name: string;
  role: MessagingRole;
}

export interface ConversationPersonDto {
  userId: string;
  name: string;
  /** null si ya no trabaja en el centro. */
  role: MessagingRole | null;
}

export interface ConversationSummaryDto {
  id: string;
  other: ConversationPersonDto;
  lastMessage: {
    body: string;
    sentAt: string;
    mine: boolean;
    /** Si el último fue una foto, un video o un documento. */
    attachment: { kind: AttachmentKind; name: string } | null;
  } | null;
  /** Mensajes del otro que todavía no leí. */
  unread: number;
}

export interface MessageDto {
  id: string;
  /** Vacío en los mensajes que son solo un adjunto. */
  body: string;
  sentAt: string;
  mine: boolean;
  /** En los míos: si el otro ya lo leyó. */
  seen: boolean;
  attachment: AttachmentDto | null;
}

// ───────────────────────────── Fotos, videos y documentos ─────────────────────────────

/**
 * Cada adjunto viaja en su propio mensaje (como en WhatsApp). Igual que el texto, no se borra: queda
 * como registro de la conversación. Las fotos se achican en el celular antes de enviarse.
 */
export const ATTACHMENT_KINDS = ["foto", "video", "archivo"] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

const MB = 1024 * 1024;
/** Tamaño máximo por adjunto. */
export const ATTACHMENT_MAX_BYTES: Record<AttachmentKind, number> = {
  foto: 10 * MB,
  video: 50 * MB,
  archivo: 10 * MB,
};
/** Videos cortos: el panel no deja enviar uno más largo (el tamaño lo revisa también el servicio). */
export const VIDEO_MAX_SECONDS = 60;
/** Cuántos adjuntos se eligen de una vez. */
export const ATTACHMENTS_PER_SEND = 5;
/** Las fotos se achican a este lado mayor (en píxeles) antes de enviarse. */
export const PHOTO_MAX_SIDE = 1600;

/** Tipos que se aceptan, con su clase y la extensión con la que se descargan. */
export const ATTACHMENT_TYPES: Record<string, { kind: AttachmentKind; ext: string }> = {
  "image/jpeg": { kind: "foto", ext: "jpg" },
  "image/png": { kind: "foto", ext: "png" },
  "image/webp": { kind: "foto", ext: "webp" },
  "video/mp4": { kind: "video", ext: "mp4" },
  "video/quicktime": { kind: "video", ext: "mov" },
  "video/webm": { kind: "video", ext: "webm" },
  "video/3gpp": { kind: "video", ext: "3gp" },
  "application/pdf": { kind: "archivo", ext: "pdf" },
  "application/msword": { kind: "archivo", ext: "doc" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { kind: "archivo", ext: "docx" },
  "application/vnd.ms-excel": { kind: "archivo", ext: "xls" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { kind: "archivo", ext: "xlsx" },
  "application/vnd.ms-powerpoint": { kind: "archivo", ext: "ppt" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    kind: "archivo",
    ext: "pptx",
  },
};

/** El tipo de un archivo por su extensión (algunos celulares no lo dicen al elegirlo). */
export function attachmentTypeOf(fileName: string, declared?: string): string | null {
  if (declared && ATTACHMENT_TYPES[declared]) return declared;
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "jpeg") return "image/jpeg";
  const found = Object.entries(ATTACHMENT_TYPES).find(([, t]) => t.ext === ext);
  return found ? found[0] : null;
}

/** Nombre seguro para guardar y descargar: sin rutas ni caracteres de control, y no muy largo. */
export function cleanFileName(name: string, fallbackExt: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = [...base]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127 && !'"<>|:*?'.includes(ch);
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return `adjunto.${fallbackExt}`;
  if (cleaned.length <= 120) return cleaned;
  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, 120 - ext.length) + ext;
}

export interface AttachmentDto {
  id: string;
  kind: AttachmentKind;
  name: string;
  contentType: string;
  /** En bytes. */
  size: number;
}

/** "2.4 MB", "830 KB" */
export function formatFileSize(bytes: number): string {
  if (bytes >= MB) return `${(bytes / MB).toFixed(1).replace(/\.0$/, "")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const ATTACHMENT_LABELS: Record<AttachmentKind, string> = {
  foto: "Foto",
  video: "Video",
  archivo: "Documento",
};

export interface ConversationDto {
  id: string;
  other: ConversationPersonDto;
  /** Los más recientes, del más viejo al más nuevo. */
  messages: MessageDto[];
  /** Hay mensajes más viejos que estos (se piden con `antes`). */
  hasOlder: boolean;
  /** Se puede escribir mientras la otra persona siga en el centro. */
  canSend: boolean;
}

export interface UnreadMessagesDto {
  /** Conversaciones con mensajes sin leer. */
  conversations: number;
}

// ───────────────────────────── Avisos en el celular ─────────────────────────────

/**
 * Horario de atención (hora de Honduras): lunes a viernes de 6:00 a 19:00, y también sábado y domingo
 * en los centros con jornada de fin de semana. Fuera de ese horario los mensajes llegan, pero el
 * teléfono no avisa hasta que empieza la jornada.
 */
export const NOTIFY_HOURS = { from: 6, to: 19, weekdays: [1, 2, 3, 4, 5], weekend: [0, 6] } as const;

/** Honduras no cambia de horario: siempre UTC-6. */
const HONDURAS_OFFSET_MS = 6 * 60 * 60 * 1000;

/** ¿Es sábado o domingo en Honduras? */
export function isWeekendInHonduras(at: Date): boolean {
  const local = new Date(at.getTime() - HONDURAS_OFFSET_MS);
  return (NOTIFY_HOURS.weekend as readonly number[]).includes(local.getUTCDay());
}

/** `weekends`: el centro tiene clases sábado o domingo, así que esos días también se avisa. */
export function withinNotifyHours(at: Date, options: { weekends?: boolean } = {}): boolean {
  const local = new Date(at.getTime() - HONDURAS_OFFSET_MS);
  const hour = local.getUTCHours();
  const days: readonly number[] = options.weekends
    ? [...NOTIFY_HOURS.weekdays, ...NOTIFY_HOURS.weekend]
    : NOTIFY_HOURS.weekdays;
  return days.includes(local.getUTCDay()) && hour >= NOTIFY_HOURS.from && hour < NOTIFY_HOURS.to;
}

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .url({ error: "Suscripción inválida" })
    .max(1000)
    .refine((url) => url.startsWith("https://"), { error: "Suscripción inválida" }),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

export const pushEndpointSchema = z.object({ endpoint: z.string().min(1).max(1000) });

export interface PushKeyDto {
  /** Llave pública para suscribirse; null si la instalación no tiene avisos configurados. */
  publicKey: string | null;
  /** ¿La instalación manda avisos a la app de Android (Firebase)? */
  nativeAvailable: boolean;
}

/** El teléfono con la app de Android, para avisarle por Firebase (el identificador que da Firebase). */
export const pushDeviceSchema = z.object({
  token: z
    .string()
    .min(20)
    .max(4096)
    .regex(/^[\w:.-]+$/, { error: "Identificador inválido" }),
  platform: z.literal("android"),
});
export type PushDeviceInput = z.infer<typeof pushDeviceSchema>;

export const pushDeviceTokenSchema = z.object({ token: z.string().min(1).max(4096) });

/** Lo que recibe el service worker para mostrar el aviso. Nunca lleva el texto del mensaje. */
export interface PushPayload {
  title: string;
  body: string;
  /** A dónde lleva al tocar el aviso. */
  url: string;
  /** Avisos con la misma etiqueta se reemplazan en vez de amontonarse. */
  tag: string;
}

/**
 * Quiénes pueden activar los avisos en el teléfono: los que usan los mensajes y, para las consultas y
 * los avisos del centro, la coordinación y las familias.
 */
export const PUSH_ROLES = [
  ...MESSAGING_ROLES,
  "coordinador",
  "enfermeria",
  "psicologia",
  "padre",
  // Los alumnos con cuenta reciben los avisos del aula virtual (discusión nueva en el foro).
  "estudiante",
] as const satisfies readonly SchoolRole[];

/**
 * Avisos al teléfono que pide el servicio académico (consultas de familias y avisos del centro). El
 * texto es siempre el mismo y no dice nombres ni detalles: se lee en la pantalla bloqueada.
 */
export const NOTICE_KINDS = [
  "consulta_nueva",
  "consulta_respondida",
  "cita_cancelada",
  "aviso",
  "justificacion_nueva",
  "justificacion_revisada",
  "resumen_semanal",
  "enfermeria_visita",
  "derivacion_nueva",
  "pago_proximo",
  "pago_vencido",
  "foro_nuevo",
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const NOTICE_TEXTS: Record<NoticeKind, Omit<PushPayload, "tag">> = {
  consulta_nueva: {
    title: "Consulta de una familia",
    body: "Una familia te escribió. Respóndele en CONECTA.",
    url: "/panel/consultas",
  },
  consulta_respondida: {
    title: "Te respondieron",
    body: "Tu consulta ya tiene respuesta. Ábrela en CONECTA.",
    url: "/panel/consultas",
  },
  cita_cancelada: {
    title: "Cita cancelada",
    body: "Una familia canceló una cita. Mira los detalles en CONECTA.",
    url: "/panel/consultas",
  },
  aviso: {
    title: "Aviso del centro",
    body: "Tienes un aviso nuevo. Ábrelo en CONECTA.",
    url: "/panel/familia",
  },
  justificacion_nueva: {
    title: "Justificación de una falta",
    body: "Una familia justificó una ausencia. Revísala en CONECTA.",
    url: "/panel/justificaciones",
  },
  justificacion_revisada: {
    title: "Justificación revisada",
    body: "Ya revisaron la justificación que enviaste. Mírala en CONECTA.",
    url: "/panel/familia",
  },
  resumen_semanal: {
    title: "Resumen de la semana",
    body: "Mira cómo les fue esta semana: asistencia, tareas, notas y pagos.",
    url: "/panel/familia",
  },
  enfermeria_visita: {
    title: "Visita a enfermería",
    body: "Tu hijo o hija pasó por enfermería. Mira los detalles en CONECTA.",
    url: "/panel/familia",
  },
  derivacion_nueva: {
    title: "Derivación a psicología",
    body: "Un maestro derivó a un alumno. Revísalo en CONECTA.",
    url: "/panel/psicologia",
  },
  // Sin montos ni nombres: el aviso se lee en la pantalla bloqueada.
  pago_proximo: {
    title: "Pago por vencer",
    body: "Tienes un pago que vence pronto. Míralo en CONECTA.",
    url: "/panel/pagos/familia",
  },
  pago_vencido: {
    title: "Pago vencido",
    body: "Tienes un pago pendiente que ya venció. Míralo en CONECTA.",
    url: "/panel/pagos/familia",
  },
  foro_nuevo: {
    title: "Discusión nueva",
    body: "Tu maestro abrió una discusión en el foro de la clase. Participa en CONECTA.",
    url: "/panel/aula",
  },
};

/** Quién puede pedir cada aviso (lo revisa identity). */
export const NOTICE_SENDERS: Record<NoticeKind, readonly SchoolRole[]> = {
  consulta_nueva: ["padre", "docente"],
  consulta_respondida: ["admin", "coordinador", "docente"],
  cita_cancelada: ["padre"],
  aviso: ["admin", "coordinador", "secretaria", "docente"],
  justificacion_nueva: ["padre"],
  justificacion_revisada: ["admin", "coordinador", "secretaria", "docente"],
  // Lo manda el propio servicio de identidad cada viernes, nadie lo pide.
  resumen_semanal: [],
  enfermeria_visita: ["enfermeria", "admin", "coordinador", "secretaria"],
  derivacion_nueva: ["admin", "coordinador", "secretaria", "docente", "enfermeria"],
  // La oficina los manda a mano; los automáticos los pide academic por la ruta interna.
  pago_proximo: ["admin", "secretaria"],
  pago_vencido: ["admin", "secretaria"],
  foro_nuevo: ["admin", "coordinador", "docente"],
};

/** Avisos que academic puede pedir solo (sin una persona con sesión): los recordatorios de pago. */
export const SYSTEM_NOTICE_KINDS = ["pago_proximo", "pago_vencido"] as const satisfies readonly NoticeKind[];
export type SystemNoticeKind = (typeof SYSTEM_NOTICE_KINDS)[number];

/**
 * Preferencias de avisos al teléfono: cada persona elige qué temas le avisan y en qué horario (dentro
 * del horario de atención del centro). Lo que llega fuera de su horario se le avisa al empezar.
 */
export const NOTICE_TOPICS = [
  "mensajes",
  "consultas",
  "justificaciones",
  "avisos",
  "salud",
  "resumen",
  "pagos",
  "aula",
] as const;
export type NoticeTopic = (typeof NOTICE_TOPICS)[number];

export const NOTICE_TOPIC_OF: Record<NoticeKind, NoticeTopic> = {
  consulta_nueva: "consultas",
  consulta_respondida: "consultas",
  cita_cancelada: "consultas",
  aviso: "avisos",
  justificacion_nueva: "justificaciones",
  justificacion_revisada: "justificaciones",
  resumen_semanal: "resumen",
  enfermeria_visita: "salud",
  derivacion_nueva: "salud",
  pago_proximo: "pagos",
  pago_vencido: "pagos",
  foro_nuevo: "aula",
};

export const NOTICE_TOPIC_LABELS: Record<NoticeTopic, { label: string; staff: string; family: string }> = {
  mensajes: {
    label: "Mensajes",
    staff: "Cuando un compañero te escribe.",
    family: "Cuando te escriben.",
  },
  consultas: {
    label: "Consultas y citas",
    staff: "Cuando una familia te escribe o cancela una cita.",
    family: "Cuando el maestro o la dirección responde tu consulta.",
  },
  justificaciones: {
    label: "Justificaciones de faltas",
    staff: "Cuando una familia justifica una ausencia de tus alumnos.",
    family: "Cuando revisan la justificación que enviaste.",
  },
  avisos: {
    label: "Avisos del centro",
    staff: "Cuando la dirección publica un aviso.",
    family: "Cuando el centro publica un aviso para ti.",
  },
  salud: {
    label: "Enfermería y psicología",
    staff: "Cuando un maestro deriva a un alumno a psicología.",
    family: "Cuando tu hijo o hija pasa por enfermería.",
  },
  resumen: {
    label: "Resumen de la semana",
    staff: "",
    family: "Cada viernes en la tarde: asistencia, tareas, notas y el próximo pago.",
  },
  pagos: {
    label: "Recordatorios de pago",
    staff: "",
    family: "Cuando un pago está por vencer o ya venció.",
  },
  aula: {
    label: "Aula virtual",
    staff: "Cuando tu maestro abre una discusión en el foro de una clase.",
    family: "Cuando tu maestro abre una discusión en el foro de una clase.",
  },
};

/** Los temas que le tocan a cada rol (los demás no se muestran). */
export function noticeTopicsFor(role: SchoolRole): NoticeTopic[] {
  if (role === "padre") return ["avisos", "consultas", "justificaciones", "salud", "resumen", "pagos"];
  if (role === "secretaria") return ["mensajes", "avisos"];
  if (role === "enfermeria") return ["avisos"];
  if (role === "psicologia") return ["salud", "avisos"];
  if (role === "estudiante") return ["aula"];
  return ["mensajes", "consultas", "justificaciones", "avisos"];
}

export interface NotificationPreferencesDto {
  muted: NoticeTopic[];
  /** Hora en que empiezan los avisos (Honduras), entre 6 y 18. */
  fromHour: number;
  /** Hora en que terminan, entre 7 y 19. */
  toHour: number;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferencesDto = {
  muted: [],
  fromHour: NOTIFY_HOURS.from,
  toHour: NOTIFY_HOURS.to,
};

export const notificationPreferencesSchema = z
  .object({
    muted: z.array(z.enum(NOTICE_TOPICS)).max(NOTICE_TOPICS.length),
    fromHour: z.coerce
      .number()
      .int()
      .min(NOTIFY_HOURS.from)
      .max(NOTIFY_HOURS.to - 1),
    toHour: z.coerce
      .number()
      .int()
      .min(NOTIFY_HOURS.from + 1)
      .max(NOTIFY_HOURS.to),
  })
  .refine((v) => v.toHour > v.fromHour, {
    error: "La hora final va después de la inicial",
    path: ["toHour"],
  });

/** Hora (0 a 23) en Honduras. */
export function hondurasHour(at: Date): number {
  return new Date(at.getTime() - HONDURAS_OFFSET_MS).getUTCHours();
}

/** ¿Está dentro del horario que la persona eligió? */
export function withinPersonalHours(at: Date, prefs: { fromHour: number; toHour: number }): boolean {
  const hour = hondurasHour(at);
  return hour >= prefs.fromHour && hour < prefs.toHour;
}

/** El resumen semanal sale los viernes desde las 14:00 de Honduras. */
export function isWeeklyDigestTime(at: Date): boolean {
  const local = new Date(at.getTime() - HONDURAS_OFFSET_MS);
  return local.getUTCDay() === 5 && local.getUTCHours() >= 14 && local.getUTCHours() < NOTIFY_HOURS.to;
}

/** Máximo de personas por pedido (todas las familias de un centro grande). */
export const MAX_NOTICE_TARGETS = 3000;

export const noticeRequestSchema = z
  .object({
    kind: z.enum(NOTICE_KINDS),
    userIds: z.array(z.uuid()).max(MAX_NOTICE_TARGETS).default([]),
    /** Además (o en vez), a la dirección y la coordinación del centro. */
    direction: z.boolean().default(false),
    /** Además (o en vez), al personal de psicología y orientación del centro. */
    psychology: z.boolean().default(false),
  })
  .refine((v) => v.userIds.length > 0 || v.direction || v.psychology, { error: "¿A quién se avisa?" });
export type NoticeRequest = z.input<typeof noticeRequestSchema>;

/**
 * Lo que academic pide a identity por la ruta interna (con la llave entre servicios, sin sesión de
 * nadie): los recordatorios de pago a las familias de un centro. Identity solo avisa a cuentas de
 * familia activas de ese centro, con sus preferencias y su horario.
 */
export const internalNoticeRequestSchema = z.object({
  schoolId: z.uuid(),
  kind: z.enum(SYSTEM_NOTICE_KINDS),
  userIds: z.array(z.uuid()).min(1).max(MAX_NOTICE_TARGETS),
});
export type InternalNoticeRequest = z.infer<typeof internalNoticeRequestSchema>;

/** Los recordatorios automáticos de pago salen desde las 9:00 de Honduras (no al amanecer). */
export const PAYMENT_REMINDER_FROM_HOUR = 9;

/** ¿Ya es hora de revisar los recordatorios de pago? (de las 9:00 al cierre del horario de avisos). */
export function isPaymentReminderTime(at: Date): boolean {
  const hour = hondurasHour(at);
  return hour >= PAYMENT_REMINDER_FROM_HOUR && hour < NOTIFY_HOURS.to;
}
