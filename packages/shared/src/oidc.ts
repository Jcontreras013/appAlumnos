import { z } from "zod";

/**
 * Entrar con Google o Microsoft (OpenID Connect). La persona ya tiene su cuenta en CONECTA: la
 * conecta una vez con su cuenta de Google o Microsoft y desde ahí entra con un botón. No crea cuentas
 * nuevas: quién entra y con qué cargo lo sigue decidiendo el centro.
 */
export const OIDC_PROVIDERS = ["google", "microsoft"] as const;
export type OidcProvider = (typeof OIDC_PROVIDERS)[number];

export const OIDC_PROVIDER_LABELS: Record<OidcProvider, string> = {
  google: "Google",
  microsoft: "Microsoft",
};

export const oidcProviderSchema = z.enum(OIDC_PROVIDERS);

/** Lo que la web necesita para mandar a la persona a la página de Google o Microsoft. */
export interface OidcProviderDto {
  id: OidcProvider;
  authorizeUrl: string;
  clientId: string;
}

export interface OidcProvidersDto {
  providers: OidcProviderDto[];
}

/**
 * El regreso de Google o Microsoft: el código de un solo uso, el verificador PKCE y el nonce que la
 * web guardó al salir, y la dirección de regreso exacta (el proveedor la vuelve a comparar).
 */
export const oidcCallbackInputSchema = z.object({
  code: z.string().min(1).max(4096),
  codeVerifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
  nonce: z.string().min(16).max(256),
  redirectUri: z.url().max(500),
});
export type OidcCallbackInput = z.infer<typeof oidcCallbackInputSchema>;

/** Una cuenta de Google o Microsoft conectada a la cuenta de CONECTA. */
export interface LinkedAccountDto {
  provider: OidcProvider;
  /** El correo de esa cuenta (para reconocerla); puede faltar en Microsoft. */
  email: string | null;
  linkedAt: string;
  lastUsedAt: string | null;
}
