import { identityUrl } from "@/lib/config";

/** El logo del centro para su página pública (sin sesión; solo centros activos). */
export async function GET(_request: Request, { params }: RouteContext<"/admision/[slug]/logo">) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,63}$/.test(slug)) return new Response("No encontrado", { status: 404 });
  const res = await fetch(`${identityUrl()}/public/schools/${slug}/logo`, { cache: "no-store" });
  if (!res.ok) return new Response("No encontrado", { status: 404 });
  return new Response(res.body, {
    headers: {
      "content-type": res.headers.get("content-type") ?? "application/octet-stream",
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
