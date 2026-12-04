import { describe, expect, it } from "vitest";
import { canonicalBank, officePaymentInputSchema, paymentReportInputSchema } from "./payments";

const id = "6f1c2b9e-1d1a-4a51-9c3e-2f6f3b0b8a11";

describe("depósitos y transferencias", () => {
  it("los bancos conocidos se guardan siempre igual (mayúsculas, tildes y espacios)", () => {
    expect(canonicalBank("banco atlantida")).toBe("Banco Atlántida");
    expect(canonicalBank("  BAC   credomatic ")).toBe("BAC Credomatic");
    expect(canonicalBank("Occidente")).toBe("Banco de Occidente");
    expect(canonicalBank("Caja Rural  San Pedro")).toBe("Caja Rural San Pedro");
  });

  it("en la oficina, el efectivo no pide banco; depósito y transferencia sí piden banco y referencia", () => {
    expect(
      officePaymentInputSchema.safeParse({ studentId: id, chargeIds: [id], method: "efectivo" }).success,
    ).toBe(true);
    const missing = officePaymentInputSchema.safeParse({
      studentId: id,
      chargeIds: [id],
      method: "deposito",
    });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues.map((i) => i.path.join("."))).toEqual(["bank", "reference"]);
    const ok = officePaymentInputSchema.parse({
      studentId: id,
      chargeIds: [id],
      method: "transferencia",
      bank: "ficohsa",
      reference: "  TR-1  ",
      paidOn: "",
    });
    expect(ok).toMatchObject({ bank: "Banco Ficohsa", reference: "TR-1", paidOn: undefined });
  });

  it("la familia avisa con fecha obligatoria y solo por depósito o transferencia", () => {
    const base = { chargeIds: [id], bank: "Banpaís", reference: "123456" };
    expect(paymentReportInputSchema.safeParse({ ...base, method: "deposito" }).success).toBe(false);
    expect(
      paymentReportInputSchema.safeParse({ ...base, method: "efectivo", paidOn: "2026-12-01" }).success,
    ).toBe(false);
    expect(
      paymentReportInputSchema.parse({ ...base, bank: "banpais", method: "deposito", paidOn: "2026-12-01" })
        .bank,
    ).toBe("Banpaís");
  });
});
