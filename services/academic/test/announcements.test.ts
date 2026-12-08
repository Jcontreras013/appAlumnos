import { randomUUID } from "node:crypto";
import { memoryFileStore } from "@escolar/service-kit";
import type {
  AnnouncementAcksDto,
  AnnouncementDto,
  PortalAccessDto,
  StudentDetailDto,
} from "@escolar/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AcademicTestContext, guardian, setupAcademic, type TestUser } from "./helpers";

/** Avisos del centro: quién los publica, quién los ve y cuándo vencen. */

const TODAY = "2026-11-09";
let ctx: AcademicTestContext;
let director: TestUser;
let secretary: TestUser;
let teacher: TestUser;
let mom: TestUser;
let luisId: string;
let structure: Awaited<ReturnType<AcademicTestContext["seedStructure"]>>;
const schoolId = randomUUID();
const store = memoryFileStore();

beforeAll(async () => {
  ctx = await setupAcademic({ today: TODAY, files: store });
  director = await ctx.user("admin", schoolId, "Directora");
  secretary = await ctx.user("secretaria", schoolId, "Secretaria Paz");
  teacher = await ctx.user("docente", schoolId);
  structure = await ctx.seedStructure(director);
  const kid = (
    await ctx.call<StudentDetailDto>(director, "POST", "/students", {
      firstNames: "Luis",
      lastNames: "Alumno",
      guardians: [guardian({ nationalId: "0801198000001" })],
      sectionId: structure.sectionA.id,
    })
  ).body;
  luisId = kid.id;
  const access = await ctx.call<PortalAccessDto>(
    secretary,
    "POST",
    `/guardians/${kid.guardians[0]?.id}/portal-access`,
    {},
  );
  mom = await ctx.user("padre", schoolId, "Mamá de Luis", access.body.userId);
});
afterAll(() => ctx.close());

const publish = (who: TestUser, body: object) =>
  ctx.call<AnnouncementDto & { error?: { message: string } }>(who, "POST", "/announcements", body);
const titles = async (who: TestUser, url = "/announcements") =>
  (await ctx.call<AnnouncementDto[]>(who, "GET", url)).body.map((a) => a.title);

describe("avisos del centro", () => {
  it("la secretaría publica; vence en 30 días si no se dice", async () => {
    const res = await publish(secretary, {
      title: "Entrega de boletas",
      body: "El viernes a las 8:00 am.",
      audience: "todos",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      authorName: "Secretaria Paz",
      expiresOn: "2026-12-09",
      sectionLabel: null,
    });
    await publish(director, { title: "Consejo de maestros", body: "Lunes 2 pm.", audience: "personal" });
    await publish(director, {
      title: "Excursión de Primer grado B",
      body: "Traer permiso firmado.",
      audience: "familias",
      sectionId: structure.sectionB.id,
    });
    await publish(director, {
      title: "Reunión de Primer grado A",
      body: "Jueves 3 pm.",
      audience: "familias",
      sectionId: structure.sectionA.id,
      expiresOn: "2026-11-12",
    });
  });

  it("cada quien ve lo suyo: docentes lo del personal, familias lo de su hijo", async () => {
    expect((await titles(teacher)).sort()).toEqual(["Consejo de maestros", "Entrega de boletas"]);
    expect((await titles(mom, "/family/announcements")).sort()).toEqual([
      "Entrega de boletas",
      "Reunión de Primer grado A",
    ]);
    expect(await titles(director)).toHaveLength(4);
  });

  it("los vencidos ya no se muestran a familias ni docentes", async () => {
    ctx.setToday("2026-11-13");
    expect(await titles(mom, "/family/announcements")).toEqual(["Entrega de boletas"]);
    expect(await titles(director)).toContain("Reunión de Primer grado A");
    ctx.setToday(TODAY);
  });

  it("valida y protege: docentes y familias no publican; solo autor o dirección quitan", async () => {
    expect((await publish(director, { title: "", body: "x", audience: "todos" })).status).toBe(400);
    expect(
      (
        await publish(director, {
          title: "Viejo",
          body: "Ya pasó",
          audience: "todos",
          expiresOn: "2026-11-01",
        })
      ).status,
    ).toBe(400);
    expect((await publish(teacher, { title: "Hola", body: "Aviso", audience: "todos" })).status).toBe(403);
    expect((await ctx.call(mom, "GET", "/announcements")).status).toBe(403);

    const all = (await ctx.call<AnnouncementDto[]>(secretary, "GET", "/announcements")).body;
    const fromDirector = all.find((a) => a.title === "Consejo de maestros") as AnnouncementDto;
    const fromSecretary = all.find((a) => a.title === "Entrega de boletas") as AnnouncementDto;
    expect((await ctx.call(secretary, "DELETE", `/announcements/${fromDirector.id}`)).status).toBe(403);
    expect((await ctx.call(director, "DELETE", `/announcements/${fromSecretary.id}`)).status).toBe(204);

    const other = await ctx.user("admin", randomUUID());
    expect(await titles(other)).toEqual([]);
    expect((await ctx.call(other, "DELETE", `/announcements/${fromDirector.id}`)).status).toBe(404);
    expect(
      (
        await publish(other, {
          title: "Intruso",
          body: "x x x",
          audience: "todos",
          sectionId: structure.sectionA.id,
        })
      ).status,
    ).toBe(404);
  });
});

describe("autorizaciones y avisos para una sola familia", () => {
  it("la familia autoriza o no, con nota, y puede cambiar; la dirección ve el conteo y la lista", async () => {
    const res = await publish(director, {
      title: "Excursión al museo",
      body: "Viernes 8 am. Costo L 50.",
      audience: "familias",
      sectionId: structure.sectionA.id,
      requiresAck: true,
      responseKind: "autorizacion",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ responseKind: "autorizacion", ackStats: { acked: 0, yes: 0, no: 0 } });
    const id = res.body.id;
    const ack = (body?: object) => ctx.call(mom, "POST", `/family/announcements/${id}/ack`, body);
    expect((await ack()).status).toBe(400);
    expect((await ack({ answer: "no", note: "Ese día tiene cita médica" })).status).toBe(204);
    let mine = (await ctx.call<AnnouncementDto[]>(mom, "GET", "/family/announcements")).body.find(
      (a) => a.id === id,
    );
    expect(mine).toMatchObject({ acked: true, answer: false });
    expect((await ack({ answer: "si" })).status).toBe(204);
    mine = (await ctx.call<AnnouncementDto[]>(mom, "GET", "/family/announcements")).body.find(
      (a) => a.id === id,
    );
    expect(mine?.answer).toBe(true);
    const stats = (await ctx.call<AnnouncementDto[]>(director, "GET", "/announcements")).body.find(
      (a) => a.id === id,
    );
    expect(stats?.ackStats).toEqual({ acked: 1, expected: 1, yes: 1, no: 0 });
    const acks = (await ctx.call<AnnouncementAcksDto>(director, "GET", `/announcements/${id}/acks`)).body;
    expect(acks.acked).toMatchObject([{ students: ["Luis Alumno"], answer: true, note: null }]);
  });

  it("un aviso para la familia de un alumno solo lo ve esa familia", async () => {
    const other = (
      await ctx.call<StudentDetailDto>(director, "POST", "/students", {
        firstNames: "Ana",
        lastNames: "Compañera",
        guardians: [guardian({ nationalId: "0801198000077", fullName: "Papá de Ana" })],
        sectionId: structure.sectionA.id,
      })
    ).body;
    const access = await ctx.call<PortalAccessDto>(
      secretary,
      "POST",
      `/guardians/${other.guardians[0]?.id}/portal-access`,
      {},
    );
    const dad = await ctx.user("padre", schoolId, "Papá de Ana", access.body.userId);
    const res = await publish(director, {
      title: "Cita con la dirección",
      body: "Martes 10 am, para hablar de las notas de Luis.",
      audience: "todos",
      studentId: luisId,
      requiresAck: true,
      responseKind: "asistencia",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      audience: "familias",
      sectionId: structure.sectionA.id,
      studentName: "Luis Alumno",
      ackStats: { expected: 1 },
    });
    expect(await titles(mom, "/family/announcements")).toContain("Cita con la dirección");
    expect(await titles(dad, "/family/announcements")).not.toContain("Cita con la dirección");
    expect(
      (await ctx.call(dad, "POST", `/family/announcements/${res.body.id}/ack`, { answer: "si" })).status,
    ).toBe(404);
    expect(
      (
        await ctx.call(mom, "POST", `/family/announcements/${res.body.id}/ack`, {
          answer: "no",
          note: "¿El jueves?",
        })
      ).status,
    ).toBe(204);
    // Un maestro solo puede escribirle a la familia de un alumno de sus secciones.
    expect(
      (await publish(teacher, { title: "Hola", body: "Aviso", audience: "familias", studentId: luisId }))
        .status,
    ).toBe(403);
  });
});

const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(1000, 65), Buffer.from("\n%%EOF")]);
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(900, 7),
  Buffer.from([0xff, 0xd9]),
]);
const attach = (who: TestUser, id: string, body: Buffer, name: string, type = "application/octet-stream") =>
  ctx.app
    .inject({
      method: "POST",
      url: `/announcements/${id}/files`,
      headers: {
        authorization: `Bearer ${who.token}`,
        "content-type": type,
        "x-file-name": encodeURIComponent(name),
      },
      payload: body,
    })
    .then((res) => ({ status: res.statusCode, body: res.json() as { id: string; name: string } }));
const fetchFile = (who: TestUser, fileId: string) =>
  ctx.app.inject({
    method: "GET",
    url: `/announcement-files/${fileId}/file`,
    headers: { authorization: `Bearer ${who.token}` },
  });

describe("fotos y archivos en los avisos", () => {
  it("quien publica adjunta la circular y una foto; la familia los ve y los abre", async () => {
    const aviso = (
      await publish(director, {
        title: "Feria científica",
        body: "Vean la circular y la foto del año pasado.",
        audience: "familias",
        sectionId: structure.sectionA.id,
      })
    ).body;
    expect(aviso.files).toEqual([]);
    expect((await attach(director, aviso.id, PDF, "circular.pdf", "application/pdf")).status).toBe(201);
    expect((await attach(director, aviso.id, JPEG, "feria.jpg", "image/jpeg")).status).toBe(201);
    // Otro del personal no puede agregar archivos a un aviso que no es suyo.
    expect((await attach(teacher, aviso.id, PDF, "otro.pdf")).status).toBe(404);
    // Solo fotos, PDF y Office.
    expect((await attach(director, aviso.id, Buffer.from("hola"), "nota.txt", "text/plain")).status).toBe(
      415,
    );

    const seen = (await ctx.call<AnnouncementDto[]>(mom, "GET", "/family/announcements")).body.find(
      (a) => a.id === aviso.id,
    ) as AnnouncementDto;
    expect(seen.files.map((f) => [f.name, f.contentType])).toEqual([
      ["circular.pdf", "application/pdf"],
      ["feria.jpg", "image/jpeg"],
    ]);
    const pdf = seen.files[0]?.id as string;
    const res = await fetchFile(mom, pdf);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.equals(PDF)).toBe(true);
    // El aviso es para las familias: el maestro que no lo publicó no lo abre.
    expect((await fetchFile(teacher, pdf)).statusCode).toBe(404);
    const stranger = await ctx.user("padre", randomUUID());
    expect((await fetchFile(stranger, pdf)).statusCode).toBe(404);
  });

  it("hasta 5 por aviso; quitar un archivo o el aviso borra lo guardado", async () => {
    const aviso = (
      await publish(secretary, {
        title: "Galería del desfile",
        body: "Fotos del desfile.",
        audience: "todos",
      })
    ).body;
    const before = store.files.size;
    for (let i = 1; i <= 5; i++) {
      expect((await attach(secretary, aviso.id, JPEG, `foto${i}.jpg`, "image/jpeg")).status).toBe(201);
    }
    expect((await attach(secretary, aviso.id, JPEG, "foto6.jpg", "image/jpeg")).status).toBe(409);
    expect(store.files.size).toBe(before + 5);

    const first = (await ctx.call<AnnouncementDto[]>(secretary, "GET", "/announcements")).body.find(
      (a) => a.id === aviso.id,
    )?.files[0];
    expect((await ctx.call(teacher, "DELETE", `/announcement-files/${first?.id}`)).status).toBe(404);
    expect((await ctx.call(secretary, "DELETE", `/announcement-files/${first?.id}`)).status).toBe(204);
    expect(store.files.size).toBe(before + 4);
    // Es para todos: el personal también lo abre.
    const list = (await ctx.call<AnnouncementDto[]>(teacher, "GET", "/announcements")).body;
    const second = list.find((a) => a.id === aviso.id)?.files[0]?.id as string;
    expect((await fetchFile(teacher, second)).statusCode).toBe(200);

    expect((await ctx.call(secretary, "DELETE", `/announcements/${aviso.id}`)).status).toBe(204);
    expect(store.files.size).toBe(before);
  });
});
