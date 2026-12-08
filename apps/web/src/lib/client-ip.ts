import "server-only";
import { headers } from "next/headers";

/**
 * La IP de quien visita, para frenar envíos en masa en las páginas sin sesión. La última de
 * x-forwarded-for es la que agregó el balanceador; las anteriores las puede escribir cualquiera.
 */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h
    .get("x-forwarded-for")
    ?.split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  return forwarded?.at(-1) ?? h.get("x-real-ip") ?? null;
}
