import { z } from "zod";
import { academicUrl } from "@/lib/config";
import { relayUpload } from "@/lib/relay";

/** La secretaría o la dirección sube la foto de un alumno (el servicio la recorta y la achica). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success)
    return Response.json({ error: { message: "No encontrado" } }, { status: 404 });
  return relayUpload(request, `${academicUrl()}/students/${id}/photo`, "PUT");
}
