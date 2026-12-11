import { z } from "zod";

/**
 * Consultas de las familias: una pregunta al maestro (o a la dirección) que se responde una vez, o el
 * pedido de una cita. No es un chat: cada consulta se cierra con su respuesta; para otra cosa, otra
 * consulta. Así el maestro ve una lista ordenada de pendientes y la familia sabe qué esperar.
 */

export const INQUIRY_KINDS = ["pregunta", "cita"] as const;
export type InquiryKind = (typeof INQUIRY_KINDS)[number];
export const INQUIRY_KIND_LABELS: Record<InquiryKind, string> = {
  pregunta: "Pregunta",
  cita: "Pedido de cita",
};

export const INQUIRY_TOPICS = ["notas", "tareas", "asistencia", "conducta", "otro"] as const;
export type InquiryTopic = (typeof INQUIRY_TOPICS)[number];
export const INQUIRY_TOPIC_LABELS: Record<InquiryTopic, string> = {
  notas: "Notas",
  tareas: "Tareas",
  asistencia: "Asistencia",
  conducta: "Conducta",
  otro: "Otro tema",
};

export const INQUIRY_STATUSES = ["pendiente", "respondida", "cancelada"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const MEETING_PLACES = ["centro", "llamada", "videollamada"] as const;
export type MeetingPlace = (typeof MEETING_PLACES)[number];
export const MEETING_PLACE_LABELS: Record<MeetingPlace, string> = {
  centro: "En el centro",
  llamada: "Por llamada",
  videollamada: "Por videollamada",
};

/** Destinatario «la dirección» (en vez del id de una clase). */
export const INQUIRY_TO_DIRECTION = "direccion";
/** Días hábiles en que se promete responder (se le dice a la familia al escribir). */
export const INQUIRY_REPLY_DAYS = 2;
/** Consultas sin responder que una familia puede tener con un mismo destinatario. */
export const MAX_OPEN_INQUIRIES = 3;
/** Hasta cuántos días adelante se puede poner una cita. */
export const MAX_MEETING_DAYS_AHEAD = 60;

const blankToUndefined = (v: unknown) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v;

export const inquiryInputSchema = z.object({
  studentId: z.uuid({ error: "Elige a tu hijo" }),
  /** El id de la clase (maestro y materia) o «direccion». */
  to: z.union([z.literal(INQUIRY_TO_DIRECTION), z.uuid({ error: "Elige a quién le escribes" })], {
    error: "Elige a quién le escribes",
  }),
  kind: z.enum(INQUIRY_KINDS, { error: "Elige si es una pregunta o una cita" }),
  topic: z.enum(INQUIRY_TOPICS, { error: "Elige el tema" }),
  body: z
    .string({ error: "Escribe tu consulta" })
    .trim()
    .min(5, { error: "Escribe tu consulta" })
    .max(1500, { error: "Máximo 1500 caracteres" }),
});
export type InquiryInput = z.infer<typeof inquiryInputSchema>;

export const inquiryAnswerSchema = z
  .object({
    answer: z
      .string({ error: "Escribe la respuesta" })
      .trim()
      .min(2, { error: "Escribe la respuesta" })
      .max(1500, { error: "Máximo 1500 caracteres" }),
    /** Cita: día y hora de Honduras (AAAA-MM-DD y HH:MM). Vacío = respuesta sin cita. */
    meetingDate: z.preprocess(
      blankToUndefined,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Fecha inválida" })
        .optional(),
    ),
    meetingTime: z.preprocess(
      blankToUndefined,
      z
        .string()
        .regex(/^\d{2}:\d{2}$/, { error: "Hora inválida" })
        .optional(),
    ),
    meetingPlace: z.preprocess(blankToUndefined, z.enum(MEETING_PLACES).optional()),
  })
  .superRefine((v, ctx) => {
    const any = v.meetingDate || v.meetingTime || v.meetingPlace;
    if (!any) return;
    if (!v.meetingDate) ctx.addIssue({ code: "custom", path: ["meetingDate"], message: "Elige el día" });
    if (!v.meetingTime) ctx.addIssue({ code: "custom", path: ["meetingTime"], message: "Elige la hora" });
    if (!v.meetingPlace) ctx.addIssue({ code: "custom", path: ["meetingPlace"], message: "Elige dónde" });
  });
export type InquiryAnswerInput = z.infer<typeof inquiryAnswerSchema>;

export const inquiryForwardSchema = z.object({
  note: z.preprocess(
    blankToUndefined,
    z.string().trim().max(500, { error: "Máximo 500 caracteres" }).optional(),
  ),
});
export type InquiryForwardInput = z.infer<typeof inquiryForwardSchema>;

export const inquiryCancelSchema = z.object({
  reason: z.preprocess(
    blankToUndefined,
    z.string().trim().max(300, { error: "Máximo 300 caracteres" }).optional(),
  ),
});
export type InquiryCancelInput = z.infer<typeof inquiryCancelSchema>;

export interface InquiryDto {
  id: string;
  kind: InquiryKind;
  topic: InquiryTopic;
  body: string;
  status: InquiryStatus;
  createdAt: string;
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  familyName: string;
  /** A quién se escribió: «Lucía Paz» o «Dirección del centro». */
  toName: string;
  subjectName: string | null;
  /** La tiene la dirección (la familia le escribió a ella o el maestro se la pasó). */
  withDirection: boolean;
  forwardedByName: string | null;
  forwardNote: string | null;
  answer: string | null;
  answeredByName: string | null;
  answeredAt: string | null;
  /** Instante de la cita (ISO), si se puso una. */
  meetingAt: string | null;
  meetingPlace: MeetingPlace | null;
  cancelReason: string | null;
  cancelledByFamily: boolean;
  /** Para la familia: la respuesta llegó y todavía no la ha visto. */
  isNew: boolean;
  canAnswer: boolean;
  canForward: boolean;
  canCancel: boolean;
}

/** A quién le puede escribir una familia por cada hijo: sus maestros (por materia) y la dirección. */
export interface InquiryTargetsDto {
  studentId: string;
  studentName: string;
  sectionLabel: string | null;
  teachers: Array<{ value: string; label: string }>;
}

export interface InquiryCountDto {
  /** Personal: consultas que esperan su respuesta. Familia: respuestas que no ha visto. */
  count: number;
}

/** Quién confirmó «Enterado» de un aviso (para quien lo publicó). */
export interface AnnouncementAcksDto {
  acked: Array<{ name: string; students: string[]; at: string; answer: boolean | null; note: string | null }>;
  pending: Array<{ name: string; students: string[] }>;
}
