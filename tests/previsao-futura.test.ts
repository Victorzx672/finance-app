import { describe, expect, it } from "vitest";
import { diaADiaMedio, mesQueAtingeMetas, preverFuturo } from "@/lib/previsao-futura";

const salvo = (mesReferencia: string, gastosVariaveis: number, gastos: number[] = []) => ({
  mesReferencia,
  gastosVariaveis,
  gastos: gastos.map((valor) => ({ valor })),
});

describe("diaADiaMedio", () => {
  it("média dos variáveis + compras lançadas dos 3 últimos meses salvos até o mês", () => {
    const meses = [
      salvo("2026-08", 9999),
      salvo("2026-09", 300, [100]),
      salvo("2026-10", 500),
      salvo("2026-11", 200, [50, 50]),
      salvo("2027-05", 9999),
    ];
    expect(diaADiaMedio(meses, "2026-12")).toBe(400);
  });

  it("0 sem meses salvos", () => {
    expect(diaADiaMedio([], "2026-12")).toBe(0);
  });
});

const dados = {
  rendasFixas: [{ valor: 5000, mesInicio: "2026-01", mesFim: null }],
  contas: [{ valor: 1000, mesInicio: "2026-01", mesFim: "2027-01" }],
  parcelamentos: [{ valorParcela: 500, mesInicio: "2026-12", totalParcelas: 2 }],
};

describe("preverFuturo", () => {
  it("sobra = renda fixa − contas − parcelas − dia a dia, mês a mês", () => {
    const r = preverFuturo({ ...dados, inicio: "2026-12", meses: 3, diaADia: 1500, percentual: 0, guardadoHoje: 0 });
    expect(r.map((x) => x.mes)).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(r.map((x) => x.sobra)).toEqual([2000, 2000, 3500]);
    expect(r[0]).toMatchObject({ renda: 5000, contasFixas: 1000, parcelas: 500, diaADia: 1500 });
  });

  it("guardado rende 1% e recebe a % da sobra no fim do mês", () => {
    const r = preverFuturo({ ...dados, inicio: "2026-12", meses: 2, diaADia: 1500, percentual: 50, guardadoHoje: 1000 });
    expect(r[0].aporte).toBe(1000);
    expect(r[0].guardado).toBe(2010); // 1000 × 1,01 + 1000
    expect(r[1].guardado).toBeCloseTo(3030.1, 2); // 2010 × 1,01 + 1000
  });

  it("sobra negativa não tira do guardado e mostra quanto falta", () => {
    const r = preverFuturo({ ...dados, inicio: "2026-12", meses: 1, diaADia: 5000, percentual: 50, guardadoHoje: 1000 });
    expect(r[0].sobra).toBe(-1500);
    expect(r[0].aporte).toBe(0);
    expect(r[0].guardado).toBe(1010);
  });
});

describe("mesQueAtingeMetas", () => {
  const serie = [
    { mes: "2027-01", guardado: 1000 },
    { mes: "2027-02", guardado: 2000 },
    { mes: "2027-03", guardado: 3500 },
  ];

  it("soma os alvos na ordem de cadastro e acha o mês de cada meta", () => {
    const r = mesQueAtingeMetas(serie, [
      { id: 2, nome: "Viagem", alvo: 2000, guardado: 0 },
      { id: 1, nome: "Reserva", alvo: 1000, guardado: 0 },
    ]);
    expect(r).toEqual([
      { id: 1, nome: "Reserva", alvo: 1000, mes: "2027-01", jaAtingida: false },
      { id: 2, nome: "Viagem", alvo: 2000, mes: "2027-03", jaAtingida: false },
    ]);
  });

  it("meta já concluída fica marcada e meta fora do prazo fica sem mês", () => {
    const r = mesQueAtingeMetas(serie, [
      { id: 1, nome: "Celular", alvo: 500, guardado: 500 },
      { id: 2, nome: "Carro", alvo: 50000, guardado: 0 },
    ]);
    expect(r[0]).toMatchObject({ jaAtingida: true, mes: null });
    expect(r[1]).toMatchObject({ jaAtingida: false, mes: null });
  });
});
