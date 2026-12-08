import { z } from "zod";
import { academicUrl } from "@/lib/config";
import { relayUpload } from "@/lib/relay";

/** La familia sube la foto o el PDF de la constancia de una justificación que acaba de mandar. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success)
    return Response.json({ error: { message: "No encontrado" } }, { status: 404 });
  return relayUpload(request, `${academicUrl()}/family/excuses/${id}/file`);
}
