import { describe, expect, it } from "vitest";
import { preverMes } from "@/lib/previsao";

// Outubro tem 31 dias. Renda 5000 => limite 3000 (60%).
const base = { mes: "2026-10", renda: 5000, gastosCertos: 1000, limite: 3000 };

describe("previsão do mês com estimativa de gastos variáveis", () => {
  it("estimativa sem compras: entra uma vez só, não é multiplicada pelo ritmo", () => {
    // Antes: (1500 / 5) * 31 + 1000 = 10.300 (206% da renda)
    const p = preverMes({ ...base, diaAtual: 5, estimativaVariaveis: 1500, compras: 0 })!;

    expect(p).not.toBeNull();
    expect(p.projetado).toBe(2500);
    expect(p.percentual).toBeCloseTo(50, 5);
    expect(p.passaDoLimite).toBe(false);
    expect(p.diaDoEstouro).toBeNull();
  });

  it("compras abaixo da estimativa: vale a estimativa (não soma as duas)", () => {
    // ritmo: 200 em 10 dias = 20/dia => 620 no mês, menor que a estimativa de 1500
    const p = preverMes({ ...base, diaAtual: 10, estimativaVariaveis: 1500, compras: 200 })!;

    expect(p.projetado).toBe(2500);
  });

  it("compras acima da estimativa: vale a projeção pelo ritmo das compras", () => {
    // ritmo: 600 em 10 dias = 60/dia => 1860 no mês, maior que a estimativa de 1500
    const p = preverMes({ ...base, diaAtual: 10, estimativaVariaveis: 1500, compras: 600 })!;

    expect(p.projetado).toBe(2860);
    expect(p.passaDoLimite).toBe(false);
  });

  it("compras em ritmo de estourar: avisa o dia pelo ritmo das compras", () => {
    // 1000 em 10 dias = 100/dia; projetado = 1000 + 3100 = 4100 > 3000; estoura no dia 20
    const p = preverMes({ ...base, diaAtual: 10, estimativaVariaveis: 500, compras: 1000 })!;

    expect(p.projetado).toBe(4100);
    expect(p.passaDoLimite).toBe(true);
    expect(p.diaDoEstouro).toBe(20);
    // ainda dá para lançar 3000 - 1000 - 1000 = 1000 em compras nos 21 dias restantes
    expect(p.porDiaParaSegurar).toBeCloseTo(47.62, 2);
  });

  it("estimativa sozinha já passa do limite: estoura desde já e não sobra folga", () => {
    const p = preverMes({ ...base, diaAtual: 5, estimativaVariaveis: 2500, compras: 0 })!;

    expect(p.projetado).toBe(3500);
    expect(p.passaDoLimite).toBe(true);
    expect(p.diaDoEstouro).toBe(5);
    expect(p.porDiaParaSegurar).toBe(0);
  });

  it("renda 0: não prevê", () => {
    expect(preverMes({ ...base, renda: 0, diaAtual: 10, estimativaVariaveis: 1500, compras: 300 })).toBeNull();
  });

  it("poucos dias de dados: não prevê, mesmo com estimativa", () => {
    expect(preverMes({ ...base, diaAtual: 2, estimativaVariaveis: 1500, compras: 0 })).toBeNull();
  });

  it("sem estimativa e sem compras: não prevê", () => {
    expect(preverMes({ ...base, diaAtual: 10, estimativaVariaveis: 0, compras: 0 })).toBeNull();
  });
});
