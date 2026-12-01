import { createHash } from "node:crypto";

/*
 * Tilopay, página de pago (https://tilopay.com/developers, «Hosted Payment Page»):
 *
 * 1. CONECTA inicia sesión en la API con el API User y el API Password del centro (`/login`) y pide
 *    la página de pago de la orden (`/processPayment`). Tilopay responde con un enlace.
 * 2. La familia paga en la página de Tilopay (con 3D Secure) y vuelve a CONECTA por GET con `code`
 *    y `order` en la dirección.
 * 3. Lo que llega en la dirección lo puede escribir cualquiera, así que CONECTA no se fía de eso:
 *    pregunta a Tilopay por la orden (`/consult`) y solo confirma si Tilopay dice que se aprobó por
 *    el mismo monto y en lempiras.
 *
 * No hay un servidor aparte de pruebas: el modo de prueba se activa en la cuenta de Tilopay, y la
 * consulta dice `environment: "Test"` en esos pagos.
 */

export const TILOPAY_API = "https://app.tilopay.com/api/v1";
/** Lo que se manda como `platform` (el nombre de la plataforma que genera el cobro). */
const PLATFORM = "CONECTA";

export interface TilopayAccount {
  apiKey: string;
  apiUser: string;
  apiPassword: string;
}

export interface TilopayOrder {
  orderId: string;
  amountCents: number;
  firstName: string;
  lastName: string;
  email: string;
  /** Página pública de CONECTA a la que vuelve la familia (Tilopay le agrega `?code=…&order=…`). */
  redirectUrl: string;
}

export class TilopayError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TilopayError";
  }
}

const amount = (cents: number) => (cents / 100).toFixed(2);

/** Tilopay acepta solo letras y números en el número de orden. */
export const orderNumberOk = (orderId: string) => /^[A-Za-z0-9]{1,40}$/.test(orderId);

// ── Sesión de la API ──
// El token dura 24 horas y Tilopay no permite revocarlo: se guarda en memoria y se reusa, con una
// hora de margen. La llave del caché lleva un resumen de la contraseña para que, si la dirección la
// cambia, se pida un token nuevo.
const tokens = new Map<string, { token: string; until: number }>();
const cacheKey = (a: TilopayAccount) =>
  createHash("sha256").update([a.apiUser, a.apiPassword, a.apiKey].join("\u0000")).digest("hex");

/** Solo para las pruebas. */
export function forgetTilopayTokens() {
  tokens.clear();
}

async function call(path: string, body: unknown, token?: string): Promise<{ status: number; data: unknown }> {
  let res: Response;
  try {
    res = await fetch(`${TILOPAY_API}/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(token ? { authorization: `bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new TilopayError("No se pudo conectar con Tilopay");
  }
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

const messageOf = (data: unknown) =>
  data && typeof data === "object" && "message" in data && typeof data.message === "string" && data.message
    ? data.message
    : null;

async function login(account: TilopayAccount, fresh = false): Promise<string> {
  const key = cacheKey(account);
  const cached = tokens.get(key);
  if (!fresh && cached && cached.until > Date.now()) return cached.token;
  const { status, data } = await call("login", { apiuser: account.apiUser, password: account.apiPassword });
  const token =
    data && typeof data === "object" && "access_token" in data && typeof data.access_token === "string"
      ? data.access_token
      : null;
  if (status !== 200 || !token) {
    throw new TilopayError(
      "Tilopay no aceptó el API User o el API Password. Revísalos en Pagos · Pago con tarjeta.",
      status,
    );
  }
  const seconds =
    data && typeof data === "object" && "expires_in" in data && typeof data.expires_in === "number"
      ? data.expires_in
      : 86_400;
  tokens.set(key, { token, until: Date.now() + Math.max(60, seconds - 3600) * 1000 });
  return token;
}

/** Llama con el token guardado; si Tilopay lo rechaza (401), inicia sesión otra vez una sola vez. */
async function authed(account: TilopayAccount, path: string, body: unknown) {
  const first = await call(path, body, await login(account));
  if (first.status !== 401) return first;
  return call(path, body, await login(account, true));
}

/**
 * Pide a Tilopay la página de pago de la orden. Tilopay exige datos de facturación completos; de la
 * familia CONECTA solo tiene el nombre y el correo, así que el resto va con datos generales de Honduras.
 */
export async function createPaymentLink(account: TilopayAccount, order: TilopayOrder): Promise<string> {
  if (!orderNumberOk(order.orderId)) throw new TilopayError("Número de orden no válido");
  const { status, data } = await authed(account, "processPayment", {
    redirect: order.redirectUrl,
    key: account.apiKey,
    amount: amount(order.amountCents),
    currency: "HNL",
    orderNumber: order.orderId,
    capture: "1",
    billToFirstName: order.firstName,
    billToLastName: order.lastName,
    billToAddress: "Honduras",
    billToAddress2: "Honduras",
    billToCity: "Tegucigalpa",
    billToState: "HN-FM",
    billToZipPostCode: "11101",
    billToCountry: "HN",
    billToTelephone: "00000000",
    billToEmail: order.email,
    subscription: "0",
    platform: PLATFORM,
    token_version: "v2",
  });
  const url =
    data && typeof data === "object" && "url" in data && typeof data.url === "string" ? data.url : null;
  const type = data && typeof data === "object" && "type" in data ? String(data.type) : null;
  if (status !== 200 || type !== "100" || !url || !/^https:\/\/[a-z0-9.-]*tilopay\.com\//i.test(url)) {
    const detail = messageOf(data);
    throw new TilopayError(
      detail ? `Tilopay no abrió la página de pago: ${detail}` : "Tilopay no abrió la página de pago",
      status,
    );
  }
  return url;
}

export interface TilopayResult {
  /** Tilopay aprobó un cobro de esa orden por el monto exacto y en lempiras. */
  approved: boolean;
  /** El cobro aprobado se hizo con la cuenta en modo de prueba. */
  test: boolean;
  /** Número de la transacción en Tilopay (para buscarla en su panel). */
  transactionId: string | null;
  /** Hay transacciones de la orden y todas fueron rechazadas (por el banco o por la persona). */
  declined: boolean;
}

/** Pregunta a Tilopay cómo terminó la orden. Es lo único que confirma un pago. */
export async function consultOrder(
  account: TilopayAccount,
  orderId: string,
  amountCents: number,
): Promise<TilopayResult> {
  if (!orderNumberOk(orderId)) throw new TilopayError("Número de orden no válido");
  const { status, data } = await authed(account, "consult", {
    key: account.apiKey,
    orderNumber: orderId,
    merchantId: "",
  });
  if (status !== 200 || !data || typeof data !== "object") {
    throw new TilopayError(messageOf(data) ?? "Tilopay no respondió la consulta del pago", status);
  }
  const list = "response" in data && Array.isArray(data.response) ? (data.response as unknown[]) : [];
  const rows = list.filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object");
  const mine = rows.filter((r) => String(r.orderNumber ?? "") === orderId);
  const ok = mine.find(
    (r) =>
      String(r.code ?? "") === "1" &&
      String(r.type ?? "Payment").toLowerCase() === "payment" &&
      Math.round(Number(r.amount) * 100) === amountCents &&
      String(r.currency ?? "HNL").toUpperCase() === "HNL",
  );
  return {
    approved: Boolean(ok),
    test: String(ok?.environment ?? "").toLowerCase() === "test",
    transactionId: ok?.id_tilopay != null ? String(ok.id_tilopay) : null,
    declined: !ok && mine.length > 0 && mine.every((r) => String(r.code ?? "") !== "1"),
  };
}
