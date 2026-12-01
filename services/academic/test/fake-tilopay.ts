import { vi } from "vitest";
import { forgetTilopayTokens, TILOPAY_API } from "../src/lib/tilopay";

/** Credenciales de prueba (inventadas) que usa la cuenta simulada. */
export const TEST_TILOPAY = {
  apiKey: "KEY-PRUEBA-1234",
  apiUser: "usuario-api",
  apiPassword: "clave-de-prueba",
};

interface Order {
  amount: string;
  currency: string;
  redirect: string;
  email: string;
  firstName: string;
  lastName: string;
}

interface Transaction {
  orderNumber: string;
  amount: string;
  currency: string;
  code: string;
  environment: "Test" | "Production";
}

/**
 * Tilopay simulado: responde `/login`, `/processPayment` y `/consult` como dice su documentación, y
 * deja «pagar» una orden desde la prueba. Lo demás pasa al `fetch` de verdad.
 */
export function fakeTilopay() {
  const orders = new Map<string, Order>();
  const transactions: Transaction[] = [];
  let logins = 0;
  let validToken = "token-1";
  const real = globalThis.fetch;

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(TILOPAY_API)) return real(input, init);
    const path = url.slice(TILOPAY_API.length + 1);
    const body = JSON.parse(String(init?.body ?? "{}"));
    const auth = new Headers(init?.headers).get("authorization");
    if (path === "login") {
      if (body.apiuser !== TEST_TILOPAY.apiUser || body.password !== TEST_TILOPAY.apiPassword)
        return json(401, { message: "Unauthorized" });
      logins += 1;
      return json(200, { access_token: validToken, token_type: "bearer", expires_in: 86400 });
    }
    if (auth !== `bearer ${validToken}`) return json(401, { message: "Unauthenticated." });
    if (body.key !== TEST_TILOPAY.apiKey) return json(403, { type: "403", message: "Invalid key" });
    if (path === "processPayment") {
      for (const field of ["redirect", "amount", "currency", "orderNumber", "billToEmail", "billToCountry"]) {
        if (!body[field]) return json(400, { type: "400", message: `Missing ${field}` });
      }
      orders.set(body.orderNumber, {
        amount: body.amount,
        currency: body.currency,
        redirect: body.redirect,
        email: body.billToEmail,
        firstName: body.billToFirstName,
        lastName: body.billToLastName,
      });
      return json(200, {
        type: "100",
        html: "Use url redirect",
        url: `https://secure.tilopay.com/htmls/${body.orderNumber}_prueba.html`,
      });
    }
    if (path === "consult") {
      const response = transactions
        .filter((t) => t.orderNumber === body.orderNumber)
        .map((t, i) => ({
          id_tilopay: 1000 + i,
          orderNumber: t.orderNumber,
          amount: t.amount,
          currency: t.currency,
          code: t.code,
          response: t.code === "1" ? "Transacción aprobada" : "Transacción denegada",
          environment: t.environment,
          type: "Payment",
        }));
      return json(200, { type: "200", message: "", response });
    }
    return json(404, { message: "Not found" });
  });
  vi.stubGlobal("fetch", fetchMock);

  return {
    orders,
    get logins() {
      return logins;
    },
    /** La familia paga la orden en la página de Tilopay. */
    pay(
      orderNumber: string,
      options: { code?: string; amount?: string; environment?: "Test" | "Production" } = {},
    ) {
      const order = orders.get(orderNumber);
      if (!order) throw new Error(`Tilopay no conoce la orden ${orderNumber}`);
      transactions.push({
        orderNumber,
        amount: options.amount ?? order.amount,
        currency: order.currency,
        code: options.code ?? "1",
        environment: options.environment ?? "Test",
      });
    },
    /** Tilopay vence el token (la siguiente llamada recibe 401 y CONECTA debe volver a entrar). */
    expireToken() {
      validToken = `token-${logins + 1}`;
    },
    restore() {
      vi.unstubAllGlobals();
      forgetTilopayTokens();
    },
  };
}
