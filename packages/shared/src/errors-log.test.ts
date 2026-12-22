import { describe, expect, it } from "vitest";
import { errorFingerprint, normalizeErrorText, routePattern } from "./errors-log";

describe("huella de errores", () => {
  it("quita ids, números y correos para agrupar el mismo error", () => {
    expect(
      normalizeErrorText(
        "No existe 3f2b8c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e  para ana.lopez@colegio.hn ni 0801199912345",
      ),
    ).toBe("No existe :id para <correo> ni #");
  });

  it("da la misma huella aunque cambien los datos, y otra si cambia el error", () => {
    const a = errorFingerprint("GET /alumnos/:id", "TypeError", "Falta la sección 12");
    const b = errorFingerprint("GET /alumnos/:id", "TypeError", "Falta la sección 40");
    const c = errorFingerprint("GET /alumnos/:id", "TypeError", "Falta el grado 12");
    expect(a).toMatch(/^[0-9a-f]{12}$/);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it("convierte una ruta concreta en patrón, sin la consulta", () => {
    expect(routePattern("/panel/alumnos/3f2b8c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e/notas/2?q=0801")).toBe(
      "/panel/alumnos/:id/notas/:n",
    );
  });
});
