import { describe, expect, it } from "vitest";
import { interpretarFatura, lerValor } from "@/lib/fatura";

describe("lerValor", () => {
  it("continua lendo os formatos de sempre", () => {
    expect(lerValor("123.45")).toBe(123.45);
    expect(lerValor("1.234,56")).toBe(1234.56);
    expect(lerValor("1,234.56")).toBe(1234.56);
    expect(lerValor("R$ 12,30")).toBe(12.3);
    expect(lerValor("-50")).toBe(-50);
    expect(lerValor("12,3")).toBe(12.3);
    expect(lerValor("12.30")).toBe(12.3);
    expect(lerValor("1.5")).toBe(1.5);
    expect(lerValor("1234")).toBe(1234);
    expect(lerValor("abc")).toBeNaN();
  });

  it("um separador só, seguido de exatamente 3 dígitos, é de milhar", () => {
    expect(lerValor("1.234")).toBe(1234);
    expect(lerValor("1,234")).toBe(1234);
    expect(lerValor("-1.234")).toBe(-1234);
    expect(lerValor("R$ 12.500")).toBe(12500);
  });

  it("o mesmo separador repetido é de milhar", () => {
    expect(lerValor("1.234.567")).toBe(1234567);
    expect(lerValor("1,234,567")).toBe(1234567);
    expect(lerValor("1.234.567,89")).toBe(1234567.89);
  });

  it("com 1, 2 ou 4 dígitos depois, ou zero antes, o separador é decimal", () => {
    expect(lerValor("1.2345")).toBe(1.2345);
    expect(lerValor("0,500")).toBe(0.5);
    expect(lerValor("0.123")).toBe(0.123);
  });

  it("valor entre parênteses é negativo (formato contábil)", () => {
    expect(lerValor("(12,30)")).toBe(-12.3);
    expect(lerValor("(R$ 1.234,56)")).toBe(-1234.56);
    expect(lerValor(" (50) ")).toBe(-50);
  });
});

const fatura = (...linhas: string[]) => ["date,title,amount", ...linhas].join("\n");
const nomes = (texto: string, existentes: { nome: string; valor: number }[] = []) =>
  interpretarFatura(texto, existentes).linhas.map((l) => l.nome);

describe("interpretarFatura: estornos anulam a compra", () => {
  it("compra de 200 e estorno de 200: nenhuma linha, as duas contam como ignoradas", () => {
    const r = interpretarFatura(fatura("2026-10-02,Amazon,200.00", "2026-10-05,Estorno de compra,-200.00"));

    expect(r.linhas).toEqual([]);
    expect(r.ignoradas).toBe(2);
  });

  it("estorno de outro valor não anula nada: a compra de 200 fica", () => {
    const r = interpretarFatura(fatura("2026-10-02,Amazon,200.00", "2026-10-05,Estorno - Netshoes,-50.00"));

    expect(r.linhas.map((l) => [l.nome, l.valor])).toEqual([["Amazon", 200]]);
    expect(r.ignoradas).toBe(1);
  });

  it("prefere a compra cujo nome aparece no título do estorno", () => {
    const csv = fatura("2026-10-02,Loja A,80.00", "2026-10-03,Amazon,80.00", "2026-10-05,Estorno Amazon,-80.00");

    expect(nomes(csv)).toEqual(["Loja A"]);
  });

  it("sem nome parecido, anula a primeira compra de mesmo valor", () => {
    const csv = fatura("2026-10-02,Loja A,80.00", "2026-10-03,Loja B,80.00", "2026-10-05,Estorno de compra,-80.00");

    expect(nomes(csv)).toEqual(["Loja B"]);
  });

  it("um estorno anula uma compra só", () => {
    const csv = fatura("2026-10-02,Uber,10.00", "2026-10-03,Uber,10.00", "2026-10-05,Estorno Uber,-10.00");

    expect(nomes(csv)).toEqual(["Uber"]);
  });

  it("vale com qualquer sinal, com 'Crédito de' e com o estorno antes da compra", () => {
    expect(nomes(fatura("2026-10-02,Amazon,120.00", "2026-10-05,Estorno Amazon,120.00"))).toEqual([]);
    expect(nomes(fatura("2026-10-02,Amazon,35.50", "2026-10-05,Crédito de Amazon,-35.50"))).toEqual([]);
    expect(nomes(fatura("2026-10-01,Estorno Amazon,-99.90", "2026-10-02,Amazon,99.90"))).toEqual([]);
  });

  it("pagamento da fatura continua só ignorado, sem anular compra", () => {
    const r = interpretarFatura(fatura("2026-10-02,Loja,500.00", "2026-10-06,Pagamento recebido,-500.00"));

    expect(r.linhas.map((l) => l.nome)).toEqual(["Loja"]);
    expect(r.ignoradas).toBe(1);
  });

  it("a compra anulada não gasta a marcação de 'já lançada' e as linhas mantêm a posição", () => {
    const csv = fatura("2026-10-02,Uber,10.00", "2026-10-03,Uber,10.00", "2026-10-05,Estorno Uber,-10.00");
    const r = interpretarFatura(csv, [{ nome: "uber", valor: 10 }]);

    expect(r.linhas.map((l) => [l.id, l.jaLancada])).toEqual([[1, true]]);
  });
});
