import type { DepartmentDto, TransferTargetDto } from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type IdentityTestContext, PASSWORD, SUPERADMIN, setupIdentity } from "./helpers";

let ctx: IdentityTestContext;
let directorA: string;

beforeAll(async () => {
  ctx = await setupIdentity();
  const root = await ctx.tokenFor(SUPERADMIN.email, SUPERADMIN.password);
  const post = (url: string, payload: object) =>
    ctx.app.inject({ method: "POST", url, headers: ctx.auth(root), payload }).then((r) => r.json());
  const ihb = (await post("/departments", { code: "11", name: "Islas de la Bahía" })) as DepartmentDto;
  const fm = (await post("/departments", { code: "08", name: "Francisco Morazán" })) as DepartmentDto;
  const roatan = await post(`/departments/${ihb.id}/districts`, { name: "Roatán" });
  const utila = await post(`/departments/${ihb.id}/districts`, { name: "Utila" });
  const tegus = await post(`/departments/${fm.id}/districts`, { name: "Distrito Central" });
  for (const [slug, districtId] of [
    ["escuela-a", roatan.id],
    ["escuela-b", utila.id],
    ["escuela-tegus", tegus.id],
  ]) {
    await post("/schools", {
      name: slug,
      slug,
      sector: "publico",
      districtId,
      admin: { name: `Dirección ${slug}`, email: `director@${slug}.hn`, password: PASSWORD },
    });
  }
  directorA = await ctx.tokenFor("director@escuela-a.hn");
});
afterAll(() => ctx.close());

describe("centros a los que se puede trasladar", () => {
  const targets = async (token: string) =>
    (
      await ctx.app.inject({ method: "GET", url: "/schools/transfer-targets", headers: ctx.auth(token) })
    ).json<TransferTargetDto[]>();

  it("son todos los activos sin el propio, primero los del mismo departamento", async () => {
    expect((await targets(directorA)).map((s) => [s.name, s.departmentName, s.sameDepartment])).toEqual([
      ["escuela-b", "Islas de la Bahía", true],
      ["escuela-tegus", "Francisco Morazán", false],
    ]);
  });

  it("un colegio privado sin distrito también puede trasladar", async () => {
    const root = await ctx.tokenFor(SUPERADMIN.email, SUPERADMIN.password);
    await ctx.app.inject({
      method: "POST",
      url: "/schools",
      headers: ctx.auth(root),
      payload: {
        name: "colegio-privado",
        slug: "colegio-privado",
        sector: "privado",
        admin: { name: "Dirección privada", email: "director@colegio-privado.hn", password: PASSWORD },
      },
    });
    const director = await ctx.tokenFor("director@colegio-privado.hn");
    const list = await targets(director);
    expect(list.map((s) => s.name).sort()).toEqual(["escuela-a", "escuela-b", "escuela-tegus"]);
    expect(list.every((s) => s.sameDepartment === false)).toBe(true);
    // Y a él lo ven los demás (sin distrito ni departamento).
    expect((await targets(directorA)).find((s) => s.name === "colegio-privado")).toMatchObject({
      districtName: null,
      departmentName: null,
    });
  });
});
