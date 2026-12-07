import { z } from "zod";
import { academicUrl } from "@/lib/config";
import { relayUpload } from "@/lib/relay";

/** Quien publicó el aviso le adjunta una foto o un archivo (la circular, la foto del evento). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success)
    return Response.json({ error: { message: "No encontrado" } }, { status: 404 });
  return relayUpload(request, `${academicUrl()}/announcements/${id}/files`);
}
