import { describe, expect, it } from "vitest";
import {
  compararPagamento,
  jurosImplicitos,
  mesApertado,
  vereditoPagamento,
  valorPresenteParcelas,
} from "@/lib/comparar-pagamento";
import type { MesSimulado } from "@/lib/simulacao";

describe("valorPresenteParcelas", () => {
  it("desconta cada parcela a 1% a.m., com a 1ª no mês da compra", () => {
    expect(valorPresenteParcelas(100, 12, 0.01)).toBeCloseTo(1136.76, 2);
  });

  it("sem rendimento, vale a soma das parcelas", () => {
    expect(valorPresenteParcelas(100, 12, 0)).toBe(1200);
  });

  it("1 parcela vale ela mesma", () => {
    expect(valorPresenteParcelas(500, 1, 0.01)).toBe(500);
  });
});

describe("jurosImplicitos", () => {
  it("1000 à vista contra 12x de 100 cobra cerca de 3,5% ao mês", () => {
    // 1000 = Σ 100/(1+i)^k, k = 0..11 → i ≈ 0,03503
    expect(jurosImplicitos(1000, 100, 12)).toBeCloseTo(0.03503, 4);
  });

  it("sem juros quando o total parcelado não passa do à vista", () => {
    expect(jurosImplicitos(1200, 100, 12)).toBeNull();
    expect(jurosImplicitos(1300, 100, 12)).toBeNull();
  });

  it("não trava quando a 1ª parcela já custa mais que o à vista", () => {
    expect(jurosImplicitos(100, 150, 3)).toBeNull();
  });

  it("sem juros com 1 parcela ou valores vazios", () => {
    expect(jurosImplicitos(90, 100, 1)).toBeNull();
    expect(jurosImplicitos(0, 100, 12)).toBeNull();
  });
});

describe("compararPagamento", () => {
  it("1200 à vista contra 12x de 100 a 1%: parcelado mais barato em ~63,24", () => {
    const r = compararPagamento({ aVista: 1200, parcela: 100, parcelas: 12, taxa: 0.01 });
    expect(r.valorPresente).toBeCloseTo(1136.76, 2);
    expect(r.totalParcelado).toBe(1200);
    expect(r.maisBarato).toBe("parcelado");
    expect(r.diferenca).toBeCloseTo(63.24, 2);
    expect(r.juros).toBeNull();
  });

  it("1000 à vista contra 12x de 100: à vista mais barato e mostra os juros", () => {
    const r = compararPagamento({ aVista: 1000, parcela: 100, parcelas: 12, taxa: 0.01 });
    expect(r.maisBarato).toBe("avista");
    expect(r.diferenca).toBeCloseTo(136.76, 2);
    expect(r.juros).toBeCloseTo(0.03503, 4);
  });

  it("empate quando a diferença some no arredondamento", () => {
    const r = compararPagamento({ aVista: 1200, parcela: 100, parcelas: 12, taxa: 0 });
    expect(r.maisBarato).toBe("empate");
    expect(r.diferenca).toBe(0);
  });
});

const m = (parte: Partial<MesSimulado>): MesSimulado =>
  ({ mes: "2027-01", numeroParcela: 1, passaDoLimite: false, sobra: 100, ...parte }) as MesSimulado;

describe("mesApertado", () => {
  it("primeiro mês da compra que passa do limite ou fica com sobra negativa", () => {
    expect(
      mesApertado([m({ mes: "2027-01" }), m({ mes: "2027-02", sobra: -5 }), m({ mes: "2027-03", passaDoLimite: true })])
    ).toBe("2027-02");
  });

  it("ignora o mês de alívio (sem parcela)", () => {
    expect(mesApertado([m({}), m({ mes: "2027-02", numeroParcela: 0, sobra: -1 })])).toBeNull();
  });
});

describe("vereditoPagamento", () => {
  const parcelado = compararPagamento({ aVista: 1200, parcela: 100, parcelas: 12, taxa: 0.01 });
  const avista = compararPagamento({ aVista: 1000, parcela: 100, parcelas: 12, taxa: 0.01 });

  it("diz qual é mais barato e quanto", () => {
    expect(vereditoPagamento(parcelado, null, null)).toEqual({
      vencedor: "parcelado",
      texto: "Parcelado é R$ 63,24 mais barato.",
      alerta: false,
    });
  });

  it("avisa quando a opção mais barata não cabe e a outra cabe", () => {
    expect(vereditoPagamento(avista, "2026-12", null).alerta).toBe(true);
    expect(vereditoPagamento(avista, "2026-12", null).texto).toBe(
      "À vista é R$ 136,76 mais barato, mas passa do limite em dez/26; parcelado cabe."
    );
  });

  it("avisa quando nenhuma das duas cabe", () => {
    expect(vereditoPagamento(avista, "2026-12", "2027-01").texto).toBe(
      "À vista é R$ 136,76 mais barato, mas as duas opções passam do limite (à vista em dez/26, parcelado em jan/27)."
    );
  });

  it("empate", () => {
    const empate = compararPagamento({ aVista: 1200, parcela: 100, parcelas: 12, taxa: 0 });
    expect(vereditoPagamento(empate, null, null).texto).toBe("Tanto faz: as duas opções custam o mesmo hoje.");
  });
});
