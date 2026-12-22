import { errorFingerprint, routePattern } from "@escolar/shared";
import { z } from "zod";
import { sessionContext, writeErrorLog } from "@/lib/error-log";
import { isNoiseError } from "@/lib/report-error";

/*
 * Recibe los errores del navegador (ver lib/report-error.ts) y los deja en los logs con la huella,
 * para que el vigía de errores avise por correo. Funciona sin sesión (la pantalla de inicio también
 * puede fallar), por eso tiene freno por IP y un tope por tarea.
 */

const schema = z.object({
  tipo: z.enum(["error", "promesa", "pantalla"]),
  nombre: z.string().max(100),
  mensaje: z.string().min(1).max(1000),
  pila: z.string().max(8000).optional(),
  referencia: z.uuid(),
  pagina: z.string().max(500),
});

const MAX_BODY_BYTES = 16_384;
const WINDOW_MS = 60_000;
const MAX_PER_IP = 20;
const MAX_PER_TASK = 300;

const perIp = new Map<string, { count: number; until: number }>();
let perTask = { count: 0, until: 0 };

function allowed(ip: string, now: number): boolean {
  if (now > perTask.until) perTask = { count: 0, until: now + WINDOW_MS };
  if (++perTask.count > MAX_PER_TASK) return false;
  if (perIp.size > 5_000) {
    for (const [key, entry] of perIp) if (now > entry.until) perIp.delete(key);
  }
  const entry = perIp.get(ip);
  if (!entry || now > entry.until) {
    perIp.set(ip, { count: 1, until: now + WINDOW_MS });
    return true;
  }
  return ++entry.count <= MAX_PER_IP;
}

const noContent = (status = 204) => new Response(null, { status });

export async function POST(request: Request) {
  // Solo desde las páginas de CONECTA (el navegador manda este encabezado y no se puede falsificar
  // desde otra página).
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return noContent(403);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return noContent(413);
  // La última IP de x-forwarded-for es la que agregó el balanceador.
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
  if (!allowed(ip, Date.now())) return noContent(429);

  let report: z.infer<typeof schema>;
  try {
    report = schema.parse(JSON.parse(text));
  } catch {
    return noContent(400);
  }
  if (isNoiseError(report.mensaje, report.pila)) return noContent();

  const pagina = routePattern(report.pagina);
  const ruta = `navegador ${pagina}`;
  writeErrorLog("Error en el navegador", {
    err: { type: report.nombre, message: report.mensaje, stack: report.pila },
    reqId: report.referencia,
    pagina,
    tipo: report.tipo,
    navegador: (request.headers.get("user-agent") ?? "").slice(0, 200),
    huella: errorFingerprint(ruta, report.nombre, report.mensaje),
    ruta,
    origen: "navegador",
    ...sessionContext(request.headers.get("cookie")),
  });
  return noContent();
}
