import { z } from "zod";
import { academicUrl } from "@/lib/config";
import { relayFile } from "@/lib/relay";

/** El comprobante de un pago; el servicio revisa quién lo puede ver (la oficina o esa familia). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response("No encontrado", { status: 404 });
  return relayFile(request, `${academicUrl()}/payments/${id}/proof`);
}
