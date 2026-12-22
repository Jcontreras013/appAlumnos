import { describe, expect, it } from "vitest";
import { attendanceStreak } from "../src/lib/evaluation";

const WEEK = [1, 2, 3, 4, 5];

describe("racha de asistencia", () => {
  // El martes 22 de diciembre de 2026: el lunes 21 y el viernes 18 son los días de clase anteriores.
  it("cuenta los días de clase seguidos; el fin de semana no la corta", () => {
    const taken = new Set(["2026-12-21", "2026-12-18", "2026-12-17"]);
    expect(attendanceStreak("2026-12-22", taken, WEEK, [])).toBe(3);
  });

  it("un día de clase sin asistencia la corta", () => {
    const taken = new Set(["2026-12-21", "2026-12-17", "2026-12-16"]);
    expect(attendanceStreak("2026-12-22", taken, WEEK, [])).toBe(1);
  });

  it("los feriados y las vacaciones no la cortan", () => {
    const taken = new Set(["2026-12-21", "2026-12-17"]);
    const feriado = [{ startsOn: "2026-12-18", endsOn: "2026-12-18" }];
    expect(attendanceStreak("2026-12-22", taken, WEEK, feriado)).toBe(2);
  });

  it("la jornada de fin de semana solo cuenta sus sábados", () => {
    const taken = new Set(["2026-12-19", "2026-12-12"]);
    expect(attendanceStreak("2026-12-26", taken, [6], [])).toBe(2);
  });

  it("sin asistencia antes, la racha es cero", () => {
    expect(attendanceStreak("2026-12-22", new Set(), WEEK, [])).toBe(0);
  });
});
