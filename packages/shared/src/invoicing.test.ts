import { describe, expect, it } from "vitest";
import {
  amountInWords,
  billingInputSchema,
  caiSchema,
  fiscalRangeInputSchema,
  invoiceNumber,
  invoiceTotals,
  numberToWords,
  splitTax,
} from "./invoicing";
import { rtnSchema } from "./schemas";

describe("factura con CAI", () => {
  it("arma el número de 16 dígitos: establecimiento, punto de emisión, tipo y correlativo", () => {
    expect(invoiceNumber("001", "001", 25)).toBe("001-001-01-00000025");
    expect(invoiceNumber("002", "010", 99_999_999)).toBe("002-010-01-99999999");
  });

  it("acepta el CAI en minúsculas o con espacios y rechaza uno incompleto", () => {
    expect(caiSchema.parse(" a1b2c3-d4e5f6-a7b8c9-d0e1f2-a3b4c5-d6 ")).toBe(
      "A1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5-D6",
    );
    expect(caiSchema.safeParse("A1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5").success).toBe(false);
  });

  it("el RTN tiene 14 dígitos (se pueden escribir guiones)", () => {
    expect(rtnSchema.parse("0801-1990-123456")).toBe("08011990123456");
    expect(rtnSchema.safeParse("0801199012345").success).toBe(false);
  });

  it("el rango va de menor a mayor y el siguiente número cae dentro", () => {
    const base = {
      cai: "A1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5-D6",
      establishment: "1",
      emissionPoint: "001",
      rangeFrom: 1,
      rangeTo: 500,
      deadline: "2027-06-30",
    };
    expect(fiscalRangeInputSchema.parse(base).establishment).toBe("001");
    expect(fiscalRangeInputSchema.safeParse({ ...base, rangeTo: 0 }).success).toBe(false);
    expect(fiscalRangeInputSchema.safeParse({ ...base, nextNumber: 501 }).success).toBe(false);
    expect(fiscalRangeInputSchema.parse({ ...base, nextNumber: "120" }).nextNumber).toBe(120);
  });

  it("con RTN, la factura pide también el nombre", () => {
    expect(billingInputSchema.safeParse({ rtn: "08011990123456" }).success).toBe(false);
    expect(billingInputSchema.parse({ name: "", rtn: "" })).toEqual({});
  });
});

describe("importes e ISV", () => {
  it("separa la base y el ISV de un monto que ya lo incluye, sin perder centavos", () => {
    expect(splitTax(115_00, "gravado15")).toEqual({ base: 100_00, tax: 15_00 });
    expect(splitTax(118_00, "gravado18")).toEqual({ base: 100_00, tax: 18_00 });
    const odd = splitTax(99_99, "gravado15");
    expect(odd.base + odd.tax).toBe(99_99);
    expect(odd.base).toBe(86_95);
    expect(splitTax(1500_00, "exento")).toEqual({ base: 1500_00, tax: 0 });
  });

  it("suma cada importe por tasa y el total es lo pagado", () => {
    const line = (taxKind: "exento" | "gravado15", totalCents: number) => ({
      description: "x",
      quantity: 1,
      unitCents: totalCents,
      discountCents: 0,
      taxKind,
      totalCents,
    });
    const totals = invoiceTotals([
      line("exento", 2500_00),
      line("gravado15", 575_00),
      line("gravado15", 57_50),
    ]);
    expect(totals).toMatchObject({
      exemptCents: 2500_00,
      taxed15Cents: 550_00,
      isv15Cents: 82_50,
      taxed18Cents: 0,
      isv18Cents: 0,
      totalCents: 3132_50,
    });
  });
});

describe("el total en letras", () => {
  it("escribe los números como en una factura", () => {
    expect(numberToWords(0)).toBe("cero");
    expect(numberToWords(21)).toBe("veintiuno");
    expect(numberToWords(21, true)).toBe("veintiún");
    expect(numberToWords(100)).toBe("cien");
    expect(numberToWords(101)).toBe("ciento uno");
    expect(numberToWords(1000)).toBe("mil");
    expect(numberToWords(1501)).toBe("mil quinientos uno");
    expect(numberToWords(21_000)).toBe("veintiún mil");
    expect(numberToWords(101_031, true)).toBe("ciento un mil treinta y un");
    expect(numberToWords(1_000_000)).toBe("un millón");
    expect(numberToWords(2_350_000)).toBe("dos millones trescientos cincuenta mil");
  });

  it("en lempiras con los centavos sobre 100", () => {
    expect(amountInWords(1500_50)).toBe("Mil quinientos lempiras con 50/100");
    expect(amountInWords(1_00)).toBe("Un lempira con 00/100");
    expect(amountInWords(21_00)).toBe("Veintiún lempiras con 00/100");
    expect(amountInWords(0)).toBe("Cero lempiras con 00/100");
  });
});
