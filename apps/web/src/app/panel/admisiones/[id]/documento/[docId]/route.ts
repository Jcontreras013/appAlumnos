import { z } from "zod";
import { academicUrl } from "@/lib/config";
import { relayFile } from "@/lib/relay";

/** Un documento de la solicitud (solo dirección y secretaría; lo revisa el servicio). */
export async function GET(
  request: Request,
  { params }: RouteContext<"/panel/admisiones/[id]/documento/[docId]">,
) {
  const { id, docId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(docId).success)
    return new Response("No encontrado", { status: 404 });
  return relayFile(request, `${academicUrl()}/admissions/${id}/documents/${docId}`);
}
