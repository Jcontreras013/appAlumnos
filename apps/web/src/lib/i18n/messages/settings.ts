import { defineMessages } from "../define";

/** «Configuración»: todos los ajustes de la persona (y, en la oficina, los del centro) en una pantalla. */
export const settings = defineMessages(
  {
    intro: "Todos tus ajustes en un solo lugar. Toca el que quieras cambiar.",
    back: "Configuración",
    account: "Tu cuenta",
    seeAll: "Ver todo en Mi cuenta",
    school: "El centro",
    cards: {
      security: {
        title: "Contraseña y seguridad",
        about: "Cambia tu contraseña y activa la verificación en dos pasos.",
      },
      oidc: {
        title: "Entrar con Google o Microsoft",
        about: "Conecta tu cuenta y entra con un botón, sin escribir la contraseña.",
      },
      language: { title: "Idioma · Language", about: "Español o inglés en este teléfono o computadora." },
      appearance: { title: "Apariencia", about: "Modo claro, oscuro o como el teléfono o la computadora." },
      notifications: { title: "Avisos al teléfono", about: "De qué te avisamos y en qué horario." },
    },
  },
  {
    intro: "All your settings in one place. Tap the one you want to change.",
    back: "Settings",
    account: "Your account",
    seeAll: "See everything in My account",
    school: "The school",
    cards: {
      security: {
        title: "Password and security",
        about: "Change your password and turn on two-step verification.",
      },
      oidc: {
        title: "Sign in with Google or Microsoft",
        about: "Connect your account and sign in with one button, without typing your password.",
      },
      language: { title: "Language · Idioma", about: "English or Spanish on this phone or computer." },
      appearance: {
        title: "Appearance",
        about: "Light mode, dark mode or the same as your phone or computer.",
      },
      notifications: { title: "Phone notifications", about: "What we notify you about and when." },
    },
  },
);
