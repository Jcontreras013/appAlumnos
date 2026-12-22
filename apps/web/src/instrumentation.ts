import { errorFingerprint, routePattern } from "@escolar/shared";
import type { Instrumentation } from "next";
import { sessionContext, writeErrorLog } from "./lib/error-log";

/**
 * Errores del servidor de la web (páginas, acciones y rutas de /api). Next ya los imprime como texto;
 * aquí se suma una línea JSON con la huella, para que el vigía de errores avise por correo, y con la
 * referencia que la pantalla muestra («Ref: …»), para encontrarla con «Buscar un error».
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const err = error instanceof Error ? error : new Error(String(error));
  const digest =
    typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  const ruta = `${request.method} ${context.routePath || routePattern(request.path)}`;
  writeErrorLog("Error en el servidor de la web", {
    err: { type: err.name, message: err.message, stack: err.stack },
    reqId: digest,
    pagina: routePattern(request.path),
    tipo: context.routeType,
    huella: errorFingerprint(ruta, err.name, err.message),
    ruta,
    origen: "servidor",
    ...sessionContext(request.headers.cookie),
  });
};
