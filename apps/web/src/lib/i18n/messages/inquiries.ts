import {
  INQUIRY_KIND_LABELS,
  INQUIRY_TOPIC_LABELS,
  type InquiryKind,
  type InquiryTopic,
  MEETING_PLACE_LABELS,
  type MeetingPlace,
} from "@escolar/shared";
import { defineMessages } from "../define";

/** Consultas y citas, del lado de la familia (el personal las ve siempre en español). */
export const inquiries = defineMessages(
  {
    title: "Consultas",
    intro:
      "Escribe a los maestros de tus hijos o a la dirección, o pide una cita. Cada consulta se responde una vez; si necesitas algo más, escribe otra.",
    write: "Escribir una consulta",
    pushAbout: "cuando te respondan o haya un aviso del centro",
    emptyTitle: "Todavía no has escrito",
    emptyText: "Usa el formulario para preguntarle algo a un maestro o pedir una cita.",
    open: "En curso",
    closed: "Anteriores",
    newTitle: "Nueva consulta",
    noEnrollment: "Tus hijos no tienen matrícula vigente en este centro. Comunícate con la secretaría.",
    form: {
      direction: "Dirección del centro",
      about: "Sobre",
      to: "Para",
      toPlaceholder: "Elige al maestro o la dirección",
      kind: "Es",
      topic: "Tema",
      body: "Tu consulta",
      bodyPlaceholder: "Escribe tu pregunta. Si pides una cita, di qué días y horas te quedan bien.",
      replyTime: (days: number) =>
        `Te responden en un máximo de ${days} días hábiles. Para algo urgente, llama al centro.`,
      sending: "Enviando…",
      send: "Enviar",
    },
    cancel: {
      meeting: "Cancelar la cita",
      inquiry: "Cancelar la consulta",
      reason: "Motivo (opcional)",
      reasonPlaceholder: "Me surgió un compromiso",
      confirm: "Sí, cancelar",
    },
    card: {
      to: (name: string) => `Para ${name}`,
      toDirection: "Para Dirección del centro",
      isNew: "Nueva",
      status: {
        withDirection: "La tiene la dirección",
        pending: "Sin responder",
        answered: "Respondida",
        cancelled: "Cancelada",
      },
      forwarded: (name: string) => `${name} la pasó a la dirección`,
      answerBy: (name: string) => `Respuesta de ${name}`,
      meeting: "Cita",
      cancelledByFamily: "La familia la canceló",
      cancelled: "Cancelada",
      quote: (text: string) => `«${text}»`,
    },
    labels: {
      kind: INQUIRY_KIND_LABELS as Record<InquiryKind, string>,
      topic: INQUIRY_TOPIC_LABELS as Record<InquiryTopic, string>,
      place: MEETING_PLACE_LABELS as Record<MeetingPlace, string>,
    },
  },
  {
    title: "Questions",
    intro:
      "Write to your children's teachers or to the school office, or ask for a meeting. Each question gets one answer; if you need something else, write a new one.",
    write: "Write a question",
    pushAbout: "when you get an answer or the school sends a notice",
    emptyTitle: "You haven't written yet",
    emptyText: "Use the form to ask a teacher something or to ask for a meeting.",
    open: "In progress",
    closed: "Earlier",
    newTitle: "New question",
    noEnrollment:
      "Your children are not currently enrolled at this school. Please contact the school office.",
    form: {
      direction: "Principal's office",
      about: "About",
      to: "To",
      toPlaceholder: "Choose who to write to",
      kind: "It is a",
      topic: "Topic",
      body: "Your question",
      bodyPlaceholder:
        "Type your question. If you're asking for a meeting, say which days and times work for you.",
      replyTime: (days: number) =>
        `You'll get an answer within ${days} business days. For anything urgent, call the school.`,
      sending: "Sending…",
      send: "Send",
    },
    cancel: {
      meeting: "Cancel the meeting",
      inquiry: "Cancel the question",
      reason: "Reason (optional)",
      reasonPlaceholder: "Something came up",
      confirm: "Yes, cancel",
    },
    card: {
      to: (name: string) => `To ${name}`,
      toDirection: "To the principal's office",
      isNew: "New",
      status: {
        withDirection: "With the principal's office",
        pending: "Not answered yet",
        answered: "Answered",
        cancelled: "Cancelled",
      },
      forwarded: (name: string) => `${name} passed it to the principal's office`,
      answerBy: (name: string) => `Answer from ${name}`,
      meeting: "Meeting",
      cancelledByFamily: "The family cancelled it",
      cancelled: "Cancelled",
      quote: (text: string) => `"${text}"`,
    },
    labels: {
      kind: { pregunta: "Question", cita: "Meeting request" },
      topic: {
        notas: "Grades",
        tareas: "Homework",
        asistencia: "Attendance",
        conducta: "Behavior",
        otro: "Other topic",
      },
      place: { centro: "At the school", llamada: "By phone call", videollamada: "By video call" },
    },
  },
);
