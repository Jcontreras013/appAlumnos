import { OIDC_PROVIDER_LABELS, type OidcProvider, oidcProviderSchema } from "@escolar/shared";
import type { Messages } from "@/lib/i18n";

/** Qué pasó al volver de Google o Microsoft (la razón viene en la dirección: ?oidc= o ?conectar=). */
export function oidcMessage(t: Messages, reason: unknown, provider: unknown): string | null {
  if (typeof reason !== "string") return null;
  const m = t.auth.oidc;
  const parsed = oidcProviderSchema.safeParse(provider);
  const label = parsed.success ? OIDC_PROVIDER_LABELS[parsed.data as OidcProvider] : m.anyProvider;
  switch (reason) {
    case "sin_conectar":
      return m.notConnected(label);
    case "cancelado":
      return m.cancelled(label);
    case "vencido":
      return m.expired(label);
    case "bloqueada":
      return m.locked;
    case "sin_acceso":
      return m.noAccess;
    case "en_uso":
      return m.inUse(label);
    case "sesion":
      return m.session;
    case "no_activo":
      return m.disabled(label);
    case "fallo":
      return m.failed(label);
    default:
      return null;
  }
}
