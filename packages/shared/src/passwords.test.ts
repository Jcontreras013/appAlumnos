import { describe, expect, it } from "vitest";
import { passwordReason } from "./passwords";
import { changePasswordInputSchema, createUserInputSchema, passwordSchema } from "./schemas";

describe("regla de contraseña (igual para todas las cuentas)", () => {
  it.each([
    "Honduras2026",
    "Contraseña123",
    "1234567890A",
    "AAAAAAAAA1",
    "Olimpia1912",
    "Mi perro 7 come",
    "ÑANDÚ-12345",
    "Demo-colegio-2026",
  ])("acepta %s: 10 caracteres, una mayúscula y un número", (pw) => {
    expect(passwordReason(pw)).toBeNull();
    expect(passwordSchema.safeParse(pw).success).toBe(true);
  });

  it.each([
    ["Corta1", "al menos 10 caracteres"],
    ["nueva-clave-segura", "una letra mayúscula y un número"],
    ["Nueva-clave-segura", "al menos un número"],
    ["nueva-clave-2026", "al menos una letra mayúscula"],
    ["1234567890", "una letra mayúscula"],
  ])("rechaza %s y dice qué le falta", (pw, message) => {
    const r = passwordSchema.safeParse(pw);
    expect(r.success).toBe(false);
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]?.message).toContain(message);
  });

  it("al cambiarla, la nueva sigue la regla y no puede ser la misma", () => {
    const ok = { currentPassword: "Ceiba-4821-Coral", newPassword: "Honduras2026" };
    expect(changePasswordInputSchema.safeParse(ok).success).toBe(true);
    const same = changePasswordInputSchema.safeParse({ ...ok, newPassword: ok.currentPassword });
    expect(same.error?.issues[0]?.message).toContain("distinta de la actual");
  });

  it("al crear una cuenta con contraseña se usa la misma regla, sea del personal o de una familia", () => {
    const base = { name: "María López", nationalId: "0801198501234", password: "Honduras2026" };
    expect(createUserInputSchema.safeParse({ ...base, role: "padre" }).success).toBe(true);
    expect(createUserInputSchema.safeParse({ ...base, role: "docente" }).success).toBe(true);
    const weak = createUserInputSchema.safeParse({ ...base, password: "clave-sin-nada", role: "docente" });
    expect(weak.error?.issues[0]).toMatchObject({ path: ["password"] });
    expect(weak.error?.issues[0]?.message).toContain("una letra mayúscula y un número");
    expect(createUserInputSchema.safeParse({ ...base, password: "", role: "padre" }).success).toBe(true);
  });
});
