import { describe, expect, it } from "vitest";
import { platformReceiptNumber, schoolHealth, whatsappLink } from "./platform-schools";

const NOW = new Date("2026-11-10T16:00:00Z");
const base = {
  now: NOW,
  active: true,
  lastActiveAt: "2026-11-10T14:00:00Z",
  inClassPeriod: true,
  sections: 10,
  sectionsWithAttendance7d: 9,
  teachers: 8,
  teachersActive7d: 7,
  owedMonths: 0,
};

describe("salud del colegio", () => {
  it("un colegio que usa CONECTA y está al día sale bien", () => {
    expect(schoolHealth(base)).toEqual({ level: "bien", reasons: [] });
  });

  it("sin entrar 7 días es revisar; 14 o más, en riesgo; nunca, en riesgo", () => {
    expect(schoolHealth({ ...base, lastActiveAt: "2026-11-02T16:00:00Z" }).level).toBe("atencion");
    expect(schoolHealth({ ...base, lastActiveAt: "2026-10-20T16:00:00Z" })).toMatchObject({
      level: "riesgo",
      reasons: ["Nadie entra desde hace 21 días"],
    });
    expect(schoolHealth({ ...base, lastActiveAt: null }).level).toBe("riesgo");
  });

  it("en clases cuenta la asistencia y los maestros; en vacaciones no", () => {
    expect(schoolHealth({ ...base, sectionsWithAttendance7d: 0 }).level).toBe("riesgo");
    expect(schoolHealth({ ...base, sectionsWithAttendance7d: 4 }).reasons).toEqual([
      "Solo 4 de 10 secciones tomaron asistencia esta semana",
    ]);
    expect(schoolHealth({ ...base, teachersActive7d: 2 }).level).toBe("atencion");
    expect(
      schoolHealth({ ...base, inClassPeriod: false, sectionsWithAttendance7d: 0, teachersActive7d: 0 }).level,
    ).toBe("bien");
  });

  it("los meses atrasados suben el nivel", () => {
    expect(schoolHealth({ ...base, owedMonths: 2 }).level).toBe("atencion");
    expect(schoolHealth({ ...base, owedMonths: 3 }).level).toBe("riesgo");
  });
});

describe("enlaces y números", () => {
  it("WhatsApp con el código de Honduras", () => {
    expect(whatsappLink("9988-7766", "Hola")).toBe("https://wa.me/50499887766?text=Hola");
    expect(whatsappLink("+1 305 555 0100", "a b")).toBe("https://wa.me/13055550100?text=a%20b");
  });

  it("número de recibo con el mes y el cobro", () => {
    expect(platformReceiptNumber({ id: "a1b2c3d4-0000-4000-8000-000000000000", period: "2026-12" })).toBe(
      "JC-202612-A1B2C3",
    );
  });
});
