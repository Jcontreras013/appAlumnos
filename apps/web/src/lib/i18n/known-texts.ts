import type { Locale } from "./locale";

/**
 * Mensajes que llegan en español de los servicios y de las validaciones comunes (packages/shared). Se
 * traducen al mostrarlos; uno que no esté aquí se ve en español.
 */
const EXACT: Record<string, string> = {
  "Revisa los campos marcados": "Please check the highlighted fields",
  "Escribe tu usuario, tu correo o tu número de identidad": "Type your username, email or ID number",
  "Escribe tu contraseña": "Type your password",
  "La verificación venció. Vuelve a escribir tu usuario y contraseña.":
    "The verification expired. Type your username and password again.",
  "La sesión se cerró por inactividad. Vuelve a entrar.":
    "You were signed out for inactivity. Please sign in again.",
  "No se pudo conectar con el servidor. Intenta de nuevo.": "We couldn't reach the server. Please try again.",
  "Marca al menos un cobro": "Select at least one charge",
  "Elige cómo pagó": "Choose how you paid",
  "Este alumno no tiene pagos pendientes": "This student has no pending payments",
  "Escribe un correo válido": "Enter a valid email address",
  "Correo inválido": "Invalid email address",
  "Campo requerido": "Required field",
  "Las contraseñas no coinciden": "The passwords don't match",
  "La contraseña actual no es correcta": "Your current password is not correct",
  "Listo: tu contraseña quedó cambiada.": "Done: your password was changed.",
  "Escribe tu contraseña actual": "Type your current password",
  "No coincide con la contraseña nueva": "It doesn't match the new password",
  "La contraseña debe tener al menos 10 caracteres": "The password must have at least 10 characters",
  "La contraseña es demasiado larga": "The password is too long",
  "La contraseña debe tener al menos una letra mayúscula y un número":
    "The password must have at least one uppercase letter and one number",
  "La contraseña debe tener al menos una letra mayúscula":
    "The password must have at least one uppercase letter",
  "La contraseña debe tener al menos un número": "The password must have at least one number",
  "La contraseña nueva debe ser distinta de la actual":
    "The new password must be different from the current one",
  "Listo: la justificación le llegó al maestro. Te avisaremos cuando la revise.":
    "Done: the teacher received the excuse. We'll let you know when it's reviewed.",
  "Aviso enviado. El centro lo revisa en el banco y te deja el recibo aquí.":
    "Notice sent. The school checks it with the bank and leaves your receipt here.",
  "Listo: apagaste todos los avisos al teléfono.": "Done: you turned off all phone notifications.",
  "Listo: guardamos tus avisos.": "Done: your notification settings were saved.",
  "Las facturas salen a «Consumidor final».": 'Invoices will be issued to "Final consumer".',
  "Fecha inválida": "Invalid date",
  "Cuenta brevemente el motivo (al menos 5 letras)": "Briefly explain the reason (at least 5 letters)",
  "El motivo es muy largo (máximo 600 letras)": "The reason is too long (600 letters max)",
  "La fecha final va después de la inicial": "The end date must be after the start date",
  "Marca lo que pagaste": "Select what you paid",
  "Elige si fue depósito o transferencia": "Choose whether it was a deposit or a transfer",
  "Elige la fecha en que pagaste": "Choose the date you paid",
  "Elige la fecha en que se hizo el depósito": "Choose the date of the deposit",
  "Escribe un correo válido para el comprobante": "Enter a valid email for the receipt",
  "Con RTN, escribe también el nombre": "With an RTN, also enter the name",
  "El RTN debe tener 14 dígitos": "The RTN must have 14 digits",
  "Elige a tu hijo": "Choose your child",
  "Elige a quién le escribes": "Choose who you're writing to",
  "Elige si es una pregunta o una cita": "Choose whether it's a question or a meeting request",
  "Elige el tema": "Choose the topic",
  "Escribe tu consulta": "Type your question",
  "Ese maestro no le da clases a tu hijo": "That teacher doesn't teach your child",
  "Elige uno de sus maestros": "Choose one of their teachers",
  "Esta consulta ya no se puede cancelar": "This question can no longer be cancelled",
  "Cita cancelada.": "Meeting cancelled.",
  "Consulta cancelada.": "Question cancelled.",
};

/** La dirección, como la nombran los mensajes del servicio de consultas. */
const direction = (name: string) =>
  name === "Dirección del centro" || name === "la dirección" ? "the principal's office" : name;

const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [
    /^Usuario o contraseña incorrectos\. Después de (\d+) intentos fallidos la cuenta se bloquea (\d+) minutos\.$/,
    (m) =>
      `Wrong username or password. After ${m[1]} failed attempts the account is locked for ${m[2]} minutes.`,
  ],
  [
    /^La cuenta está bloqueada (\d+) minutos por intentos fallidos\. Vuelve a intentarlo después\.$/,
    (m) => `The account is locked for ${m[1]} minutes after failed attempts. Please try again later.`,
  ],
  [/^Las facturas salen a nombre de (.+)\.$/, (m) => `Invoices will be issued to ${m[1]}.`],
  [
    /^Listo: le escribiste a (.+)\. Te avisaremos cuando responda\.$/,
    (m) => `Done: your question went to ${direction(m[1] ?? "")}. We'll let you know when it's answered.`,
  ],
  [
    /^Ya tienes (\d+) consultas sin responder con (.+)\. Espera su respuesta antes de escribir otra\.$/,
    (m) =>
      `You already have ${m[1]} unanswered questions with ${direction(m[2] ?? "")}. Please wait for an answer before writing another.`,
  ],
  [/^Mínimo (\d+) caracteres$/, (m) => `At least ${m[1]} characters`],
  [/^Máximo (\d+) caracteres$/, (m) => `At most ${m[1]} characters`],
];

export function translateKnown(locale: Locale, text: string): string {
  if (locale === "es") return text;
  const exact = EXACT[text];
  if (exact) return exact;
  for (const [pattern, render] of PATTERNS) {
    const match = text.match(pattern);
    if (match) return render(match);
  }
  return text;
}
