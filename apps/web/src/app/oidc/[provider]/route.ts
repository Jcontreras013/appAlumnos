import { oidcProviderSchema } from "@escolar/shared";
import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { identity } from "@/lib/identity";
import {
  callbackUrl,
  codeChallenge,
  newPending,
  OIDC_COOKIE,
  pendingCookieOptions,
  publicOrigin,
} from "@/lib/oidc";
import { parseAccount } from "@/lib/session-cookies";

/**
 * Salida a la página de Google o Microsoft. `?cuenta=N` dice el lugar de la pestaña; `?para=conectar`,
 * que se viene de «Mi cuenta» a conectar la cuenta (si no, es para entrar).
 */
export async function GET(request: Request, { params }: RouteContext<"/oidc/[provider]">) {
  const parsed = oidcProviderSchema.safeParse((await params).provider);
  if (!parsed.success) return new Response("No encontrado", { status: 404 });
  const provider = parsed.data;
  const query = new URL(request.url).searchParams;
  const intent = query.get("para") === "conectar" ? "link" : "login";
  const { providers } = await identity.oidcProviders().catch(() => ({ providers: [] }));
  const config = providers.find((p) => p.id === provider);
  if (!config) redirect(intent === "link" ? "/panel/cuenta?conectar=no_activo" : "/login?oidc=no_activo");

  const pending = newPending(provider, parseAccount(query.get("cuenta")), intent);
  (await cookies()).set(OIDC_COOKIE, JSON.stringify(pending), pendingCookieOptions());

  const url = new URL(config.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    scope: "openid email profile",
    redirect_uri: callbackUrl(await publicOrigin(), provider),
    state: pending.s,
    nonce: pending.n,
    code_challenge: codeChallenge(pending.v),
    code_challenge_method: "S256",
    // Que elija la cuenta: en una computadora compartida puede haber otra abierta.
    prompt: "select_account",
  }).toString();
  redirect(url.toString() as Route);
}
