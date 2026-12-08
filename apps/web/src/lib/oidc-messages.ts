import { OIDC_PROVIDER_LABELS, type OidcProvider, oidcProviderSchema } from "@escolar/shared";

/** Qué pasó al volver de Google o Microsoft (la razón viene en la dirección: ?oidc= o ?conectar=). */
export function oidcMessage(reason: unknown, provider: unknown): string | null {
  if (typeof reason !== "string") return null;
  const parsed = oidcProviderSchema.safeParse(provider);
  const label = parsed.success ? OIDC_PROVIDER_LABELS[parsed.data as OidcProvider] : "Google o Microsoft";
  switch (reason) {
    case "sin_conectar":
      return `Tu cuenta de ${label} todavía no está conectada a CONECTA. Entra con tu usuario y contraseña y conéctala en «Mi cuenta» → «Entrar con Google o Microsoft».`;
    case "cancelado":
      return `No se completó la entrada con ${label}. Vuelve a intentarlo cuando quieras.`;
    case "vencido":
      return `La página de ${label} tardó demasiado o se abrió en otra pestaña. Vuelve a intentarlo.`;
    case "bloqueada":
      return "La cuenta está bloqueada 15 minutos por intentos fallidos. Vuelve a intentarlo después.";
    case "sin_acceso":
      return "Tu cuenta no tiene acceso activo a ningún centro. Comunícate con la dirección.";
    case "en_uso":
      return `Esa cuenta de ${label} ya está conectada a otra persona, o ya tienes otra cuenta de ${label} conectada (quítala primero).`;
    case "sesion":
      return "Tu sesión venció mientras conectabas la cuenta. Vuelve a intentarlo.";
    case "no_activo":
      return `Entrar con ${label} no está activado en esta instalación de CONECTA.`;
    case "fallo":
      return `No se pudo comprobar tu cuenta de ${label}. Vuelve a intentarlo.`;
    default:
      return null;
  }
}
