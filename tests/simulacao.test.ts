import { describe, expect, it } from "vitest";
import { somarMes } from "@/lib/parcelas";
import { resumoDoMes, type MesSalvo } from "@/lib/resumo-mes";
import {
  basesDosMeses,
  MESES_SIMULACAO,
  simularCompra,
  valorDaParcela,
  type BaseMes,
} from "@/lib/simulacao";

const mes = (parte: Partial<MesSalvo & { concluido: boolean }> = {}) => ({
  mesReferencia: "2027-01",
  renda: 0,
  gastosFixos: 0,
  gastosVariaveis: 0,
  percentualInvestimento: 0,
  gastos: [] as { valor: number }[],
  concluido: false,
  ...parte,
});

const vazio = { meses: [], parcelamentos: [], contas: [], rendasFixas: [] };

/** Base pronta para testar só a simulação (sem passar pelo banco). */
const base = (parte: Partial<BaseMes> = {}): BaseMes => ({
  mes: "2027-01",
  renda: 5000,
  contasFixas: 0,
  outrosFixos: 0,
  variaveis: 0,
  parcelas: 0,
  totalGastos: 0,
  concluido: false,
  parcelasQueAcabam: [],
  ...parte,
});

/** `n` bases seguidas a partir de 2027-01, todas iguais. */
const bases = (n: number, parte: Partial<BaseMes> = {}) =>
  Array.from({ length: n }, (_, i) => base({ ...parte, mes: somarMes("2027-01", i) }));

describe("valorDaParcela", () => {
  it("arredonda para centavos, igual ao formulário de compra parcelada", () => {
    expect(valorDaParcela(100, 6)).toBe(16.67);
    expect(valorDaParcela(3600, 10)).toBe(360);
  });
});

describe("simularCompra: total registrado", () => {
  it("quando a divisão não é exata, o total registrado é parcela × n", () => {
    const r = simularCompra(bases(12), { valorTotal: 100, parcelas: 6, mesInicio: "2027-01", diaADia: 0 });

    expect(r.parcela).toBe(16.67);
    expect(r.totalRegistrado).toBe(100.02);
  });
});

describe("basesDosMeses", () => {
  it("sem compra, o percentual é o mesmo do painel (resumoDoMes)", () => {
    const salvo = mes({
      renda: 300,
      gastosFixos: 400,
      gastosVariaveis: 700,
      gastos: [{ valor: 120.5 }, { valor: 80 }],
    });
    const parcelamentos = [{ nome: "TV", valorParcela: 250, mesInicio: "2026-11", totalParcelas: 5 }];
    const contas = [{ valor: 1200, mesInicio: "2026-01", mesFim: null }];
    const rendasFixas = [{ valor: 4000, mesInicio: "2026-01", mesFim: null }];

    const [b] = basesDosMeses({ meses: [salvo], parcelamentos, contas, rendasFixas }, "2027-01", 1);
    const painel = resumoDoMes(salvo, parcelamentos, contas, rendasFixas);
    const [m] = simularCompra([b], { valorTotal: 0, parcelas: 1, mesInicio: "2027-01", diaADia: 0 }).meses;

    expect(b.totalGastos).toBe(painel.totalGastos);
    expect(b.renda).toBe(painel.renda);
    expect(m.percentual).toBeCloseTo(painel.percentGastos, 10);
    // as partes do cálculo aberto somam o total do painel
    expect(b.contasFixas + b.outrosFixos + b.variaveis + b.parcelas).toBeCloseTo(painel.totalGastos, 10);
  });

  it("renda = renda fixa vigente + fontes avulsas salvas no mês", () => {
    const r = basesDosMeses(
      {
        ...vazio,
        meses: [mes({ mesReferencia: "2027-01", renda: 500 })],
        rendasFixas: [{ valor: 5000, mesInicio: "2026-01", mesFim: "2027-02" }],
      },
      "2027-01",
      3
    );

    expect(r.map((b) => b.renda)).toEqual([5500, 5000, 0]);
  });

  it("parcelamento entra só nos meses dele e avisa quando acaba", () => {
    const r = basesDosMeses(
      { ...vazio, parcelamentos: [{ nome: "Celular", valorParcela: 300, mesInicio: "2027-01", totalParcelas: 3 }] },
      "2026-12",
      5
    );

    expect(r.map((b) => b.parcelas)).toEqual([0, 300, 300, 300, 0]);
    expect(r.find((b) => b.mes === "2027-03")!.parcelasQueAcabam).toEqual(["Celular"]);
    expect(r.find((b) => b.mes === "2027-02")!.parcelasQueAcabam).toEqual([]);
  });

  it("mês futuro sem dados repete os outros gastos fixos do último mês salvo", () => {
    const r = basesDosMeses(
      { ...vazio, meses: [mes({ mesReferencia: "2026-11", gastosFixos: 450, gastosVariaveis: 900 })] },
      "2027-01",
      2
    );

    expect(r.map((b) => b.outrosFixos)).toEqual([450, 450]);
    expect(r.map((b) => b.variaveis)).toEqual([0, 0]);
    expect(r.map((b) => b.totalGastos)).toEqual([450, 450]);
  });

  it("sem nenhum mês salvo, os outros gastos fixos são 0", () => {
    const [b] = basesDosMeses(vazio, "2027-01", 1);
    expect(b.outrosFixos).toBe(0);
  });

  it("repassa se o mês está concluído", () => {
    const r = basesDosMeses({ ...vazio, meses: [mes({ mesReferencia: "2027-01", concluido: true })] }, "2027-01", 2);
    expect(r.map((b) => b.concluido)).toEqual([true, false]);
  });

  it("devolve a quantidade pedida de meses seguidos", () => {
    const r = basesDosMeses(vazio, "2026-12", MESES_SIMULACAO);
    expect(r).toHaveLength(24);
    expect(r[0].mes).toBe("2026-12");
    expect(r[23].mes).toBe("2028-11");
  });
});

describe("simularCompra: comprometido, sobra e limite", () => {
  it("soma a parcela nova ao que já está comprometido", () => {
    const [m] = simularCompra(bases(12, { totalGastos: 2500 }), {
      valorTotal: 3600,
      parcelas: 10,
      mesInicio: "2027-01",
      diaADia: 0,
    }).meses;

    expect(m.parcelaNova).toBe(360);
    expect(m.numeroParcela).toBe(1);
    expect(m.comprometido).toBe(2860);
    expect(m.sobra).toBe(2140);
    expect(m.percentual).toBeCloseTo(57.2, 10);
    expect(m.passaDoLimite).toBe(false);
  });

  it("acima de 60% passa do limite", () => {
    const [m] = simularCompra(bases(12, { totalGastos: 2700 }), {
      valorTotal: 3600,
      parcelas: 10,
      mesInicio: "2027-01",
      diaADia: 0,
    }).meses;

    expect(m.percentual).toBeCloseTo(61.2, 10);
    expect(m.passaDoLimite).toBe(true);
  });

  it("dia a dia substitui o variável do mês pelo maior dos dois (não soma)", () => {
    const b = bases(3, { variaveis: 800, totalGastos: 2000 });
    const sem = simularCompra(b, { valorTotal: 300, parcelas: 1, mesInicio: "2027-01", diaADia: 0 }).meses[0];
    const com = simularCompra(b, { valorTotal: 300, parcelas: 1, mesInicio: "2027-01", diaADia: 1000 }).meses[0];
    const menor = simularCompra(b, { valorTotal: 300, parcelas: 1, mesInicio: "2027-01", diaADia: 500 }).meses[0];

    expect(com.comprometido - sem.comprometido).toBe(200);
    expect(menor.comprometido).toBe(sem.comprometido);
  });

  it("status do mês segue a mesma régua do painel (ok, atenção, excedido)", () => {
    const status = (totalGastos: number) =>
      simularCompra(bases(3, { totalGastos }), { valorTotal: 0, parcelas: 1, mesInicio: "2027-01", diaADia: 0 })
        .meses[0].status;

    expect(status(2000)).toBe("ok");
    expect(status(2400)).toBe("atencao"); // 48% = 80% do limite de 60%
    expect(status(3000)).toBe("atencao"); // exatamente no limite ainda vale
    expect(status(3000.01)).toBe("excedido");
  });

  it("sem renda: percentual null, nunca passa do limite e a sobra fica negativa", () => {
    const [m] = simularCompra(bases(3, { renda: 0, totalGastos: 100 }), {
      valorTotal: 500,
      parcelas: 1,
      mesInicio: "2027-01",
      diaADia: 0,
    }).meses;

    expect(m.percentual).toBeNull();
    expect(m.passaDoLimite).toBe(false);
    expect(m.status).toBe("sem-renda");
    expect(m.sobra).toBe(-600);
  });
});

describe("simularCompra: meses mostrados", () => {
  it("mostra da 1ª parcela até 1 mês depois da última", () => {
    const r = simularCompra(bases(24), { valorTotal: 3600, parcelas: 10, mesInicio: "2027-01", diaADia: 0 });

    expect(r.meses).toHaveLength(11);
    expect(r.cortado).toBe(false);
    expect(r.meses[9].numeroParcela).toBe(10);
    expect(r.meses[10].numeroParcela).toBe(0);
    expect(r.meses[10].parcelaNova).toBe(0);
  });

  it("começa no mês da 1ª parcela, mesmo que as bases comecem antes", () => {
    const b = basesDosMeses(vazio, "2026-12", 24);
    const r = simularCompra(b, { valorTotal: 300, parcelas: 3, mesInicio: "2027-02", diaADia: 0 });

    expect(r.meses.map((m) => m.mes)).toEqual(["2027-02", "2027-03", "2027-04", "2027-05"]);
  });

  it("compra maior que a janela é cortada nas bases disponíveis", () => {
    const r = simularCompra(bases(24), { valorTotal: 6000, parcelas: 60, mesInicio: "2027-01", diaADia: 0 });

    expect(r.meses).toHaveLength(24);
    expect(r.cortado).toBe(true);
  });

  it("repassa o mês concluído para a simulação", () => {
    const b = bases(3);
    b[1] = { ...b[1], concluido: true };
    const r = simularCompra(b, { valorTotal: 300, parcelas: 2, mesInicio: "2027-01", diaADia: 0 });

    expect(r.meses.map((m) => m.concluido)).toEqual([false, true, false]);
  });
});
