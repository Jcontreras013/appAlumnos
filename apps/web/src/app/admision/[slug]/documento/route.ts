import { academicUrl } from "@/lib/config";
import { findPublicSchool } from "../school";

/**
 * Sube un documento de la solicitud (foto o PDF) tal como llega, sin juntarlo en memoria. No hay
 * sesión: lo que da permiso es el que recibió la familia al enviar o consultar su solicitud.
 */
export async function POST(request: Request, { params }: RouteContext<"/admision/[slug]/documento">) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin")
    return Response.json({ error: { message: "Origen no permitido" } }, { status: 403 });
  const { slug } = await params;
  const school = await findPublicSchool(slug);
  if (!school) return Response.json({ error: { message: "Centro no encontrado" } }, { status: 404 });
  const url = new URL(request.url);
  const code = (url.searchParams.get("codigo") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const kind = url.searchParams.get("tipo") ?? "otro";
  const length = request.headers.get("content-length");
  if (!length || !request.body) {
    return Response.json({ error: { message: "Falta el archivo" } }, { status: 411 });
  }
  const res = await fetch(
    `${academicUrl()}/public/admissions/${school.id}/applications/${code}/documents?${new URLSearchParams({ kind })}`,
    {
      method: "POST",
      headers: {
        "content-type": request.headers.get("content-type") ?? "application/octet-stream",
        "content-length": length,
        "x-file-name": request.headers.get("x-file-name") ?? "",
        "x-admission-token": request.headers.get("x-admission-token") ?? "",
      },
      body: request.body,
      duplex: "half",
      cache: "no-store",
    } as RequestInit & { duplex: "half" },
  );
  return new Response(res.body, {
    status: res.status,
    headers: {
      "content-type": res.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    },
  });
}
