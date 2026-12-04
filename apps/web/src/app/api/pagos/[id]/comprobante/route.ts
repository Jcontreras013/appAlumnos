import { z } from "zod";
import { academicUrl } from "@/lib/config";
import { relayUpload } from "@/lib/relay";

/** Foto o PDF del comprobante de un depósito o transferencia (la familia al avisar, o la oficina). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success)
    return Response.json({ error: { message: "No encontrado" } }, { status: 404 });
  return relayUpload(request, `${academicUrl()}/payments/${id}/proof`);
}
