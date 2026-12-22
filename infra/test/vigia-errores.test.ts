import { describe, expect, it } from "vitest";
import {
  asciiSubject,
  buildAlertEmail,
  mask,
  parseInsightsTime,
  run,
  STEP_MS,
  summaryWindow,
  watchWindow,
} from "../lambda/vigia-errores/logic.mjs";

type Row = Record<string, string>;

/** Dependencias falsas: guardan lo que el vigía consultó y mandó. */
function fakeDeps(options: { count: number; rows?: Row[] }) {
  const sent: { subject: string; message: string }[] = [];
  const queries: { start: number; end: number }[] = [];
  return {
    sent,
    queries,
    deps: {
      stage: "prod",
      countErrors: async () => options.count,
      query: async (_q: string, start: number, end: number) => {
        queries.push({ start, end });
        return options.rows ?? [];
      },
      publish: async (subject: string, message: string) => {
        sent.push({ subject, message });
      },
    },
  };
}

const insights = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace("Z", "");

describe("vigía de errores: ventanas de tiempo", () => {
  it("cada corrida revisa los 5 minutos que terminaron hace 5, sin huecos entre corridas", () => {
    const a = watchWindow("2026-12-22T17:10:03Z");
    const b = watchWindow("2026-12-22T17:15:01Z");
    expect(new Date(a.start).toISOString()).toBe("2026-12-22T17:00:00.000Z");
    expect(new Date(a.end).toISOString()).toBe("2026-12-22T17:05:00.000Z");
    expect(b.start).toBe(a.end);
    expect(b.end - b.start).toBe(STEP_MS);
  });

  it("el resumen cubre las 24 horas hasta las 7 a. m. de Honduras", () => {
    const w = summaryWindow("2026-12-22T13:00:20Z");
    expect(new Date(w.start).toISOString()).toBe("2026-12-21T13:00:00.000Z");
    expect(new Date(w.end).toISOString()).toBe("2026-12-22T13:00:00.000Z");
  });

  it("entiende la hora de Logs Insights (UTC)", () => {
    expect(parseInsightsTime("2026-12-22 17:03:12.123")).toBe(Date.parse("2026-12-22T17:03:12.123Z"));
  });
});

describe("vigía de errores: avisos", () => {
  const event = { time: "2026-12-22T17:10:03Z" };
  const window = watchWindow(event.time);

  it("sin errores en la métrica no consulta los logs ni manda nada", async () => {
    const { deps, sent, queries } = fakeDeps({ count: 0 });
    await run(event, deps);
    expect(queries).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("avisa solo de los errores nuevos: no los que ya pasaron en la hora anterior", async () => {
    const { deps, sent, queries } = fakeDeps({
      count: 5,
      rows: [
        {
          grupo: "a1b2c3d4e5f6",
          veces: "3",
          centros: "1",
          primera: insights(window.start + 60_000),
          servicio: "academic",
          ruta: "POST /payments/:id/confirm",
          origen: "servidor",
          tipo: "TypeError",
          detalle: "Cannot read properties of undefined (reading 'amount')",
          referencia: "5fe765bc-0650-43e1-94a1-31e56ff030ac",
          cargo: "secretaria",
        },
        // Ya había pasado hace 40 minutos: se avisó entonces.
        { grupo: "viejo", veces: "2", primera: insights(window.start - 40 * 60_000), servicio: "identity" },
      ],
    });
    const result = await run(event, deps);
    expect(result).toEqual({ nuevos: 1 });
    // Consulta la ventana más la hora anterior, para saber qué ya se avisó.
    expect(queries[0]).toEqual({ start: window.start - 60 * 60_000, end: window.end });
    expect(sent).toHaveLength(1);
    const [email] = sent;
    expect(email?.subject).toBe("CONECTA prod: 1 error nuevo en academic POST /payments/:id/confirm");
    expect(email?.message).toContain("Qué pasó: TypeError: Cannot read properties of undefined");
    expect(email?.message).toContain("Veces: 3 · Centros: 1 · Cargo: secretaria · en el servidor");
    expect(email?.message).toContain("Referencia: 5fe765bc-0650-43e1-94a1-31e56ff030ac");
    expect(email?.message).toContain("«Buscar un error»");
    expect(email?.message).not.toContain("viejo");
  });

  it("varios errores nuevos van en un solo correo, el más repetido primero", () => {
    const base = { centros: 0, origen: "navegador", mensaje: "", tipo: "", referencia: "", cargo: "" };
    const { subject, message } = buildAlertEmail("dev", window, [
      {
        ...base,
        grupo: "a",
        veces: 9,
        primera: window.start,
        servicio: "web",
        ruta: "navegador /panel",
        detalle: "x",
      },
      { ...base, grupo: "b", veces: 1, primera: window.start, servicio: "web", ruta: "", detalle: "y" },
    ]);
    expect(subject).toBe("CONECTA dev: 2 errores nuevos en web navegador /panel");
    expect(message).toMatch(/1\) web · navegador \/panel[\s\S]*2\) web/);
    expect(message).toContain("en el navegador");
  });

  it("el correo no muestra correos, identidades ni los valores de las consultas a la base", () => {
    expect(
      mask("Failed query: insert into users values ($1, $2)\nparams: ana@colegio.hn,0801199912345"),
    ).toBe("Failed query: insert into users values ($1, $2)");
    expect(mask("Ya existe ana.lopez@colegio.hn con identidad 0801-1999-12345")).toBe(
      "Ya existe [correo] con identidad [identidad]",
    );
  });

  it("el asunto queda en ASCII y con menos de 100 caracteres (lo exige SNS)", () => {
    const subject = asciiSubject(`CONECTA prod: 1 error nuevo en academic ${"GET /sección/".repeat(20)}`);
    expect(subject).toMatch(/^[\x20-\x7e]+$/);
    expect(subject.length).toBeLessThan(100);
    expect(subject).toContain("/seccion/");
  });
});

describe("vigía de errores: resumen diario", () => {
  it("un martes sin errores no manda nada", async () => {
    const { deps, sent } = fakeDeps({ count: 0 });
    await run({ tipo: "resumen", time: "2026-12-22T13:00:05Z" }, deps);
    expect(sent).toHaveLength(0);
  });

  it("los lunes sin errores avisa que el vigía sigue funcionando", async () => {
    const { deps, sent, queries } = fakeDeps({ count: 0 });
    await run({ tipo: "resumen", time: "2026-12-21T13:00:05Z" }, deps);
    expect(queries).toHaveLength(0);
    expect(sent[0]?.subject).toBe("CONECTA prod: sin errores en las ultimas 24 horas");
    expect(sent[0]?.message).toContain("los lunes");
  });

  it("con errores manda el total y los más repetidos", async () => {
    const { deps, sent } = fakeDeps({
      count: 12,
      rows: [{ grupo: "a", veces: "10", servicio: "academic", ruta: "GET /grades", detalle: "timeout" }],
    });
    await run({ tipo: "resumen", time: "2026-12-22T13:00:05Z" }, deps);
    expect(sent[0]?.subject).toBe("CONECTA prod: resumen, 12 errores en 24 horas");
    expect(sent[0]?.message).toContain("1) academic · GET /grades");
  });
});
