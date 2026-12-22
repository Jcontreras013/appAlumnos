import { NOTICE_TOPIC_LABELS } from "@escolar/shared";
import { defineMessages } from "../define";

const hourEs = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "a. m." : "p. m."}`;
const hourEn = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;

/** «Mi cuenta»: cómo entra, idioma, apariencia, avisos al teléfono y verificación en dos pasos. */
export const account = defineMessages(
  {
    signInWith: "Entras con",
    oidcTitle: "Entrar con Google o Microsoft",
    oidcIntro:
      "Conecta tu cuenta una vez y desde ahí entra con un botón, sin escribir la contraseña. Tu contraseña de CONECTA sigue sirviendo.",
    linked: (provider: string) =>
      `Listo: la próxima vez toca «Continuar con ${provider}» en la pantalla de entrada.`,
    connected: "Conectada",
    since: (day: string) => `desde ${day}`,
    notConnected: "Sin conectar",
    connect: "Conectar",
    remove: "Quitar",
    language: "Idioma",
    languageHeading: "Idioma · Language",
    languageIntro:
      "CONECTA se ve en el idioma que elijas en este teléfono o computadora. Los avisos y mensajes llegan como los escribe el centro.",
    appearance: "Apariencia",
    appearanceIntro:
      "El modo oscuro cansa menos la vista de noche y gasta menos batería. Se recuerda en este navegador; al imprimir siempre sale en claro.",
    notifications: "Avisos al teléfono",
    notificationsIntro:
      "Elige qué te avisamos y en qué horario. Los avisos no dicen nombres ni detalles: se pueden leer con el teléfono bloqueado.",
    pushAbout: "de lo que marques abajo",
    changePassword: "Cambiar contraseña",
    mfa: {
      title: "Verificación en dos pasos",
      on: "Activada",
      onText: (left: number) =>
        `Al entrar te pedimos el código de la app de tu teléfono. Te quedan ${left} códigos de recuperación${
          left <= 3
            ? ": si se te acaban y pierdes el teléfono, pide al equipo de la plataforma que la restablezca"
            : ""
        }.`,
      offText:
        "Opcional para tu cargo: además de la contraseña, al entrar te pediremos un código de tu teléfono. Así nadie entra a tu cuenta aunque conozca tu contraseña.",
      verifying: "Verificando…",
      activate: "Activar",
      done: "Listo: la verificación en dos pasos está activada. Desde ahora, al entrar te pedirá el código de la app.",
      codesTitle: "Tus códigos de recuperación",
      codesIntro:
        "Si pierdes el teléfono, cada código sirve una vez para entrar. Imprímelos o anótalos y guárdalos en un lugar seguro:",
      codesOnce: "no se vuelven a mostrar",
      print: "Imprimir",
      saved: "Ya los guardé",
      continue: "Continuar",
      step1:
        "Instala en tu teléfono una app de autenticación: Google Authenticator o Microsoft Authenticator (gratis).",
      step2: "Escanea con ella el código QR que te mostramos.",
      step3: "Escribe el código de 6 dígitos que aparece en la app.",
      preparing: "Preparando…",
      showQr: "Mostrar el código QR",
      qrAria: "Código QR para la app de autenticación",
      cantScan: "¿No puedes escanear? En la app elige «Ingresar clave» y escribe:",
      code: "Código de la app",
    },
    push: {
      title: "Avisos en este teléfono",
      defaultAbout: "cuando te escriban",
      hours:
        "en tu horario de avisos (de fábrica, de 6:00 a. m. a 7:00 p. m., de lunes a viernes, y también sábado y domingo si tu centro tiene jornada de fin de semana; lo cambias en Configuración)",
      on: (about: string, hours: string) =>
        `Activados. Te avisamos ${about}, ${hours}. Lo que llegue fuera de ese horario te lo avisamos al empezar la jornada.`,
      iphone: {
        before: "En iPhone, primero toca ",
        share: "Compartir",
        middle: " y luego ",
        add: "Agregar a inicio",
        after: ". Abre CONECTA desde ese ícono y activa los avisos ahí.",
      },
      blockedApp:
        "Los avisos de CONECTA están apagados en el teléfono. Actívalos en Ajustes → Apps → CONECTA → Notificaciones y vuelve a esta página.",
      blockedSite:
        "Los avisos están bloqueados para este sitio. Actívalos en la configuración del navegador (el candado junto a la dirección → Notificaciones → Permitir) y vuelve a esta página.",
      unavailable:
        "Este navegador no permite avisos. En Android usa Chrome; en iPhone, agrega CONECTA a la pantalla de inicio.",
      off: (about: string, hours: string) =>
        `Que el teléfono te avise ${about}, ${hours}. El aviso no muestra el texto del mensaje.`,
      failed: "No se pudieron activar los avisos",
      appFailed: "La app no pudo activar los avisos. Revisa la conexión e intenta de nuevo.",
      browserFailed: "Este navegador no permitió activar los avisos. Intenta de nuevo o usa Chrome.",
      disable: "Desactivar",
      enabling: "Activando…",
      enable: "Activar avisos",
    },
    prefs: {
      legend: "Qué avisos recibir",
      hours: "Horario en que te avisamos",
      from: "Desde",
      to: "Hasta",
      between: "a",
      hoursNote: (from: string, to: string) =>
        `Dentro del horario de avisos del centro (${from} a ${to}). Lo que llegue fuera de tu horario te lo avisamos cuando empiece; lo que apagues no suena, pero igual lo ves en CONECTA.`,
      hour: hourEs,
      saving: "Guardando…",
      save: "Guardar preferencias",
      topics: NOTICE_TOPIC_LABELS,
    },
  },
  {
    signInWith: "You sign in with",
    oidcTitle: "Sign in with Google or Microsoft",
    oidcIntro:
      "Connect your account once and then sign in with one tap, without typing your password. Your CONECTA password still works.",
    linked: (provider) => `Done: next time tap "Continue with ${provider}" on the sign-in screen.`,
    connected: "Connected",
    since: (day) => `since ${day}`,
    notConnected: "Not connected",
    connect: "Connect",
    remove: "Remove",
    language: "Language",
    languageHeading: "Language · Idioma",
    languageIntro:
      "CONECTA shows in the language you choose on this phone or computer. Notices and messages arrive as the school writes them.",
    appearance: "Appearance",
    appearanceIntro:
      "Dark mode is easier on your eyes at night and saves battery. It's remembered in this browser; printing always uses light mode.",
    notifications: "Phone notifications",
    notificationsIntro:
      "Choose what we notify you about and when. Notifications don't show names or details, so they're safe on a locked phone.",
    pushAbout: "about what you check below",
    changePassword: "Change password",
    mfa: {
      title: "Two-step verification",
      on: "On",
      onText: (left) =>
        `When you sign in we ask for the code from the app on your phone. You have ${left} recovery codes left${
          left <= 3 ? ": if you run out and lose your phone, ask the platform team to reset it" : ""
        }.`,
      offText:
        "Optional for your role: besides your password, we'll ask for a code from your phone when you sign in. That way nobody can get into your account even if they know your password.",
      verifying: "Verifying…",
      activate: "Turn on",
      done: "Done: two-step verification is on. From now on, signing in will ask for the code from the app.",
      codesTitle: "Your recovery codes",
      codesIntro:
        "If you lose your phone, each code works once to sign in. Print them or write them down and keep them somewhere safe:",
      codesOnce: "they won't be shown again",
      print: "Print",
      saved: "I've saved them",
      continue: "Continue",
      step1:
        "Install an authenticator app on your phone: Google Authenticator or Microsoft Authenticator (free).",
      step2: "Scan the QR code we show you with it.",
      step3: "Type the 6-digit code shown in the app.",
      preparing: "Preparing…",
      showQr: "Show the QR code",
      qrAria: "QR code for the authenticator app",
      cantScan: 'Can\'t scan it? In the app choose "Enter a setup key" and type:',
      code: "Code from the app",
    },
    push: {
      title: "Notifications on this phone",
      defaultAbout: "when someone writes to you",
      hours:
        "during your notification hours (by default 6:00 AM to 7:00 PM, Monday to Friday, plus Saturday and Sunday if your school has weekend classes; you can change this in Settings)",
      on: (about, hours) =>
        `On. We'll notify you ${about}, ${hours}. Anything that arrives outside those hours is sent when they start.`,
      iphone: {
        before: "On iPhone, first tap ",
        share: "Share",
        middle: " and then ",
        add: "Add to Home Screen",
        after: ". Open CONECTA from that icon and turn on notifications there.",
      },
      blockedApp:
        "CONECTA notifications are turned off on this phone. Turn them on in Settings → Apps → CONECTA → Notifications and come back to this page.",
      blockedSite:
        "Notifications are blocked for this site. Allow them in your browser settings (the lock next to the address → Notifications → Allow) and come back to this page.",
      unavailable:
        "This browser doesn't support notifications. On Android use Chrome; on iPhone, add CONECTA to your home screen.",
      off: (about, hours) =>
        `Get a notification on your phone ${about}, ${hours}. The notification doesn't show the text of the message.`,
      failed: "Couldn't turn on notifications",
      appFailed: "The app couldn't turn on notifications. Check your connection and try again.",
      browserFailed: "This browser didn't allow notifications. Try again or use Chrome.",
      disable: "Turn off",
      enabling: "Turning on…",
      enable: "Turn on notifications",
    },
    prefs: {
      legend: "Which notifications to receive",
      hours: "Hours when we notify you",
      from: "From",
      to: "To",
      between: "to",
      hoursNote: (from, to) =>
        `Within the school's notification hours (${from} to ${to}). Anything outside your hours is sent when they start; anything you turn off won't alert you, but you'll still see it in CONECTA.`,
      hour: hourEn,
      saving: "Saving…",
      save: "Save preferences",
      topics: {
        mensajes: {
          label: "Messages",
          staff: "When a colleague writes to you.",
          family: "When someone writes to you.",
        },
        consultas: {
          label: "Questions and appointments",
          staff: "When a family writes to you or cancels an appointment.",
          family: "When the teacher or the principal's office answers your question.",
        },
        justificaciones: {
          label: "Absence excuses",
          staff: "When a family excuses an absence of one of your students.",
          family: "When the excuse you sent is reviewed.",
        },
        avisos: {
          label: "School notices",
          staff: "When the principal's office publishes a notice.",
          family: "When the school publishes a notice for you.",
        },
        salud: {
          label: "Nurse and counseling",
          staff: "When a teacher refers a student to counseling.",
          family: "When your child visits the nurse's office.",
        },
        resumen: {
          label: "Weekly summary",
          staff: "",
          family: "Every Friday afternoon: attendance, homework, grades and the next payment.",
        },
        pagos: {
          label: "Payment reminders",
          staff: "",
          family: "When a payment is about to be due or is overdue.",
        },
        aula: {
          label: "Virtual classroom",
          staff: "When your teacher opens a discussion in a class forum.",
          family: "When your teacher opens a discussion in a class forum.",
        },
      },
    },
  },
);
