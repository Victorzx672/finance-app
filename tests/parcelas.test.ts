import { describe, expect, it } from "vitest";
import { MAX_COMPRAS_PARCELADAS, MES_REGEX, atingiuLimiteDeCompras, numeroDaParcela, somarMes } from "@/lib/parcelas";

describe("somarMes", () => {
  it("avança e volta meses, atravessando o ano", () => {
    expect(somarMes("2026-10", 1)).toBe("2026-11");
    expect(somarMes("2026-12", 1)).toBe("2027-01");
    expect(somarMes("2026-01", -1)).toBe("2025-12");
    expect(somarMes("2026-10", -3)).toBe("2026-07");
    expect(somarMes("2026-10", 0)).toBe("2026-10");
    expect(somarMes("2026-10", 27)).toBe("2029-01");
  });
});

describe("numeroDaParcela", () => {
  const compra = { mesInicio: "2026-07", totalParcelas: 6 };

  it("numera as parcelas do primeiro ao último mês", () => {
    expect(numeroDaParcela(compra, "2026-07")).toBe(1);
    expect(numeroDaParcela(compra, "2026-10")).toBe(4);
    expect(numeroDaParcela(compra, "2026-12")).toBe(6);
  });

  it("é nulo antes do início e depois do fim", () => {
    expect(numeroDaParcela(compra, "2026-06")).toBeNull();
    expect(numeroDaParcela(compra, "2027-01")).toBeNull();
  });

  it("funciona atravessando o ano", () => {
    const viagem = { mesInicio: "2026-11", totalParcelas: 4 };
    expect(numeroDaParcela(viagem, "2027-01")).toBe(3);
    expect(numeroDaParcela(viagem, "2027-02")).toBe(4);
    expect(numeroDaParcela(viagem, "2027-03")).toBeNull();
  });

  it("cadastrar a parcela 4/6 em outubro coloca o início em julho", () => {
    const inicio = somarMes("2026-10", -(4 - 1));
    expect(inicio).toBe("2026-07");
    expect(numeroDaParcela({ mesInicio: inicio, totalParcelas: 6 }, "2026-10")).toBe(4);
  });
});

describe("MES_REGEX", () => {
  it("aceita AAAA-MM válido e rejeita o resto", () => {
    expect(MES_REGEX.test("2026-10")).toBe(true);
    expect(MES_REGEX.test("2026-13")).toBe(false);
    expect(MES_REGEX.test("2026-00")).toBe(false);
    expect(MES_REGEX.test("26-10")).toBe(false);
    expect(MES_REGEX.test("2026-1")).toBe(false);
  });
});

describe("MES_REGEX: só anos de 2000 a 2100", () => {
  it("aceita as pontas 2000-01 e 2100-12", () => {
    expect(MES_REGEX.test("2000-01")).toBe(true);
    expect(MES_REGEX.test("2100-12")).toBe(true);
    expect(MES_REGEX.test("2099-07")).toBe(true);
  });

  it("recusa anos fora da faixa (0000-01 viraria -1-12 em somarMes)", () => {
    expect(MES_REGEX.test("0000-01")).toBe(false);
    expect(MES_REGEX.test("1999-12")).toBe(false);
    expect(MES_REGEX.test("2101-01")).toBe(false);
    expect(MES_REGEX.test("9999-12")).toBe(false);
  });
});

describe("limite de compras parceladas por conta", () => {
  it("é 300: com 299 ainda cabe uma, com 300 não", () => {
    expect(MAX_COMPRAS_PARCELADAS).toBe(300);
    expect(atingiuLimiteDeCompras(299)).toBe(false);
    expect(atingiuLimiteDeCompras(300)).toBe(true);
  });
});
