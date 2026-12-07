import { randomUUID } from "node:crypto";
import { memoryFileStore } from "@escolar/service-kit";
import type { ShiftDto } from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, setupAcademic, type TestUser } from "./helpers";

/** Cada jornada tiene su color y su logo (lunes a viernes y domingo, mismo colegio). */

const TODAY = "2026-11-09";
const schoolId = randomUUID();
let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let teacher: TestUser;
let store: ReturnType<typeof memoryFileStore>;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(400, 9),
]);

beforeAll(async () => {
  store = memoryFileStore();
  ctx = await setupAcademic({ today: TODAY, files: store });
  director = await ctx.user("admin", schoolId, "Director lunes a viernes");
  secretary = await ctx.user("secretaria", schoolId, "Secretaria");
  teacher = await ctx.user("docente", schoolId);
});
afterAll(() => ctx.close());

const createShift = (name: string, classDays: number[]) =>
  ctx.call<ShiftDto>(director, "POST", "/shifts", { name, classDays });

const uploadLogo = (who: TestUser, id: string, body: Buffer, name: string, type: string) =>
  ctx.app.inject({
    method: "POST",
    url: `/shifts/${id}/logo`,
    headers: {
      authorization: `Bearer ${who.token}`,
      "content-type": type,
      "x-file-name": encodeURIComponent(name),
    },
    payload: body,
  });

describe("identidad de cada jornada", () => {
  it("cada jornada tiene su color y su logo; sin ellos, usa los del colegio", async () => {
    const semana = (await createShift("Lunes a viernes", [1, 2, 3, 4, 5])).body;
    const domingo = (await createShift("Domingo", [7])).body;
    expect(semana).toMatchObject({ brandColor: null, logoVersion: null });
    expect(domingo).toMatchObject({ brandColor: null, logoVersion: null });

    const color = await ctx.call<ShiftDto>(director, "PUT", `/shifts/${domingo.id}/brand-color`, {
      color: "azul",
    });
    expect(color.status).toBe(200);
    expect(color.body.brandColor).toBe("azul");
    expect(
      (await ctx.call<ShiftDto>(director, "PUT", `/shifts/${semana.id}/brand-color`, { color: "azul" })).body
        .brandColor,
    ).toBe("azul");
    // La otra jornada no cambia, y la dirección puede volver al color del colegio.
    const back = await ctx.call<ShiftDto>(director, "PUT", `/shifts/${semana.id}/brand-color`, {
      color: null,
    });
    expect(back.body.brandColor).toBeNull();
    expect(
      (await ctx.call(director, "PUT", `/shifts/${semana.id}/brand-color`, { color: "no-existe" })).status,
    ).toBe(400);
    expect(
      (await ctx.call(secretary, "PUT", `/shifts/${semana.id}/brand-color`, { color: "azul" })).status,
    ).toBe(403);

    const logo = await uploadLogo(director, domingo.id, PNG, "logo-domingo.png", "image/png");
    expect(logo.statusCode).toBe(201);
    expect(logo.json()).toMatchObject({ id: domingo.id, brandColor: "azul" });
    expect(typeof logo.json().logoVersion).toBe("number");
    const shown = await ctx.app.inject({
      method: "GET",
      url: `/shifts/${domingo.id}/logo`,
      headers: { authorization: `Bearer ${teacher.token}` },
    });
    expect(shown.statusCode).toBe(200);
    expect(shown.headers["content-type"]).toBe("image/png");
    expect(shown.rawPayload.equals(PNG)).toBe(true);
    // La otra jornada no tiene logo: responde 404 y el panel usa el del colegio.
    const none = await ctx.app.inject({
      method: "GET",
      url: `/shifts/${semana.id}/logo`,
      headers: { authorization: `Bearer ${teacher.token}` },
    });
    expect(none.statusCode).toBe(404);
  });

  it("solo acepta imágenes, y reemplazar el logo borra el anterior", async () => {
    const domingo = (await ctx.call<ShiftDto[]>(director, "GET", "/shifts")).body.find(
      (s) => s.name === "Domingo",
    ) as ShiftDto;
    const pdf = await uploadLogo(
      director,
      domingo.id,
      Buffer.from("%PDF-1.4 x"),
      "logo.pdf",
      "application/pdf",
    );
    expect(pdf.statusCode).toBe(415);

    const before = store.files.size;
    const nuevo = Buffer.concat([PNG, Buffer.alloc(10, 1)]);
    expect((await uploadLogo(director, domingo.id, nuevo, "nuevo.png", "image/png")).statusCode).toBe(201);
    expect(store.files.size).toBe(before);

    expect((await uploadLogo(teacher, domingo.id, PNG, "x.png", "image/png")).statusCode).toBe(403);
  });

  it("quitar el logo deja la jornada con el del colegio; borrar la jornada borra su logo", async () => {
    const domingo = (await ctx.call<ShiftDto[]>(director, "GET", "/shifts")).body.find(
      (s) => s.name === "Domingo",
    ) as ShiftDto;
    expect(
      (
        await ctx.app.inject({
          method: "DELETE",
          url: `/shifts/${domingo.id}/logo`,
          headers: { authorization: `Bearer ${director.token}` },
        })
      ).statusCode,
    ).toBe(204);
    const list = (await ctx.call<ShiftDto[]>(director, "GET", "/shifts")).body;
    expect(list.find((s) => s.id === domingo.id)?.logoVersion).toBeNull();

    await uploadLogo(director, domingo.id, PNG, "otra.png", "image/png");
    expect(store.files.size).toBeGreaterThan(0);
    expect((await ctx.call(director, "DELETE", `/shifts/${domingo.id}`)).status).toBe(204);
    expect([...store.files.keys()].some((k) => k.startsWith("jornadas/"))).toBe(false);
  });
});
