import { isMfaChallenge, type LoginResultDto, oidcProviderSchema } from "@escolar/shared";
import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { identity, ServiceError } from "@/lib/identity";
import {
  callbackUrl,
  OIDC_COOKIE,
  OIDC_COOKIE_PATH,
  parsePending,
  publicOrigin,
  sameState,
} from "@/lib/oidc";
import { setMfaChallenge, setSessionCookies } from "@/lib/session";
import { ACCESS_COOKIE, accountCookie } from "@/lib/session-cookies";

/** Por qué no se pudo, en una palabra que la pantalla de entrada o «Mi cuenta» explica. */
function reasonOf(err: unknown): string {
  if (!(err instanceof ServiceError)) return "fallo";
  if (err.status === 409) return "en_uso";
  if (err.status === 403) return "sin_acceso";
  if (err.status === 401 && /bloqueada/i.test(err.message)) return "bloqueada";
  if (err.status === 401 && /no está conectada/i.test(err.message)) return "sin_conectar";
  return "fallo";
}

/**
 * Regreso de Google o Microsoft. Se revisa que venga de la salida que hizo esta pestaña (state) y
 * identity cambia el código por la identidad de la persona: entra, o queda conectada su cuenta.
 */
export async function GET(request: Request, { params }: RouteContext<"/oidc/[provider]/callback">) {
  const parsed = oidcProviderSchema.safeParse((await params).provider);
  if (!parsed.success) return new Response("No encontrado", { status: 404 });
  const provider = parsed.data;
  const jar = await cookies();
  const pending = parsePending(jar.get(OIDC_COOKIE)?.value);
  jar.delete({ name: OIDC_COOKIE, path: OIDC_COOKIE_PATH });

  const query = new URL(request.url).searchParams;
  const code = query.get("code");
  const state = query.get("state");
  const back = (reason: string) =>
    (pending?.i === "link"
      ? `/panel/cuenta?conectar=${reason}&con=${provider}#entrar-con`
      : `/login?oidc=${reason}&con=${provider}`) as Route;

  if (!pending || pending.p !== provider) redirect(back("vencido"));
  // La persona canceló en la página de Google o Microsoft.
  if (query.get("error")) redirect(back("cancelado"));
  if (!code || !state || !sameState(state, pending.s)) redirect(back("vencido"));

  const input = {
    code,
    codeVerifier: pending.v,
    nonce: pending.n,
    redirectUri: callbackUrl(await publicOrigin(), provider),
  };

  if (pending.i === "link") {
    const token = jar.get(accountCookie(ACCESS_COOKIE, pending.a))?.value;
    if (!token) redirect(back("sesion"));
    let reason: string | null = null;
    try {
      await identity.oidcLink(token, provider, input);
    } catch (err) {
      reason =
        err instanceof ServiceError && err.status === 401 && !/comprobar/.test(err.message)
          ? "sesion"
          : reasonOf(err);
    }
    redirect(reason ? back(reason) : (`/panel/cuenta?conectada=${provider}#entrar-con` as Route));
  }

  let result: LoginResultDto | null = null;
  let reason = "fallo";
  try {
    result = await identity.oidcLogin(provider, input);
  } catch (err) {
    reason = reasonOf(err);
  }
  if (!result) redirect(back(reason));
  if (isMfaChallenge(result)) {
    await setMfaChallenge(result.challenge, pending.a);
    redirect("/login/verificar");
  }
  await setSessionCookies(result, pending.a);
  redirect("/panel");
}
