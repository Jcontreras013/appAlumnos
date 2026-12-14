import { describe, expect, it } from "vitest";
import { familyPasswordReason, passwordPolicyFor, weakPasswordReason } from "./passwords";
import {
  changePasswordInputSchema,
  createUserInputSchema,
  familyPasswordSchema,
  passwordSchema,
} from "./schemas";

describe("contraseñas fáciles de adivinar", () => {
  it.each([
    "1234567890",
    "0801199012345",
    "9988-7766-55",
    "aaaaaaaaaaaa",
    "1212121212",
    "abcdefghijk",
    "qwertyuiop",
    "1q2w3e4r5t",
    "Honduras2026",
    "honduras.2026!",
    "2026Honduras",
    "Contraseña123",
    "P@ssw0rd2026",
    "p4ssw0rd!!!",
    "Admin-12345",
    "Escuela2026",
    "Bienvenido1",
    "Olimpia1912",
  ])("rechaza %s", (pw) => {
    expect(weakPasswordReason(pw)).not.toBeNull();
    expect(passwordSchema.safeParse(pw).success).toBe(false);
  });

  it.each([
    "Demo-colegio-2026",
    "contraseña-de-prueba-1",
    "Ceiba-4821-Coral",
    "mango-río-4821-tarde",
    "superadmin-segura-123",
    "nueva-clave-segura",
    "mi perro come mangos",
    "Honduras-y-sus-pinos-26",
  ])("acepta %s", (pw) => {
    expect(weakPasswordReason(pw)).toBeNull();
    expect(passwordSchema.safeParse(pw).success).toBe(true);
  });

  it("el mensaje explica qué hacer", () => {
    const r = passwordSchema.safeParse("Honduras2026");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/más usadas/);
  });
});

describe("contraseñas de las familias (solo padre o madre)", () => {
  it("solo quien únicamente es padre o madre usa la regla de familias", () => {
    expect(passwordPolicyFor(["padre"])).toBe("familia");
    expect(passwordPolicyFor(["padre", "padre"])).toBe("familia");
    expect(passwordPolicyFor(["padre", "docente"])).toBe("general");
    expect(passwordPolicyFor(["estudiante"])).toBe("general");
    expect(passwordPolicyFor([])).toBe("general");
  });

  it.each([
    "Honduras2026",
    "Contraseña123",
    "1234567890A",
    "AAAAAAAAA1",
    "Olimpia1912",
    "Mi perro 7 come",
    "ÑANDÚ-12345",
  ])("acepta %s", (pw) => {
    expect(familyPasswordReason(pw)).toBeNull();
    expect(familyPasswordSchema.safeParse(pw).success).toBe(true);
  });

  it.each([
    ["Corta1", "al menos 10 caracteres"],
    ["nueva-clave-segura", "una letra mayúscula y un número"],
    ["Nueva-clave-segura", "al menos un número"],
    ["nueva-clave-2026", "al menos una letra mayúscula"],
    ["1234567890", "una letra mayúscula"],
  ])("rechaza %s", (pw, message) => {
    const r = familyPasswordSchema.safeParse(pw);
    expect(r.success).toBe(false);
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]?.message).toContain(message);
  });

  it("al cambiarla, la regla depende de quién es", () => {
    const input = { currentPassword: "Temporal-1234-Ola", newPassword: "Honduras2026" };
    expect(changePasswordInputSchema("familia").safeParse(input).success).toBe(true);
    expect(changePasswordInputSchema("general").safeParse(input).success).toBe(false);
  });

  it("al crear una cuenta de padre con contraseña, se usa la regla de familias", () => {
    const base = { name: "María López", nationalId: "0801198501234", password: "Honduras2026" };
    expect(createUserInputSchema.safeParse({ ...base, role: "padre" }).success).toBe(true);
    const staff = createUserInputSchema.safeParse({ ...base, role: "docente" });
    expect(staff.error?.issues[0]).toMatchObject({ path: ["password"] });
    const weak = createUserInputSchema.safeParse({ ...base, password: "clave-sin-nada", role: "padre" });
    expect(weak.error?.issues[0]?.message).toContain("una letra mayúscula y un número");
    expect(createUserInputSchema.safeParse({ ...base, password: "", role: "padre" }).success).toBe(true);
  });
});
