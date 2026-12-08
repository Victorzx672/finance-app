import { describe, expect, it } from "vitest";
import {
  faixaDaCompraParcelada,
  faixaDaMudancaDesteMes,
  mensagemMesesConcluidos,
  mesesConcluidosAfetados,
} from "@/lib/meses-travados";

describe("meses concluídos afetados por uma mudança", () => {
  const concluidos = ["2026-03", "2026-05", "2026-01", "2026-09"];

  it("devolve só os concluídos dentro da faixa, em ordem", () => {
    expect(mesesConcluidosAfetados(concluidos, { inicio: "2026-02", fim: "2026-06" })).toEqual(["2026-03", "2026-05"]);
  });

  it("faixa sem fim (vale deste mês em diante) pega todos os concluídos a partir do início", () => {
    expect(mesesConcluidosAfetados(concluidos, { inicio: "2026-05", fim: null })).toEqual(["2026-05", "2026-09"]);
  });

  it("inclui as pontas da faixa", () => {
    expect(mesesConcluidosAfetados(concluidos, { inicio: "2026-01", fim: "2026-01" })).toEqual(["2026-01"]);
  });

  it("nenhum concluído na faixa: lista vazia", () => {
    expect(mesesConcluidosAfetados(concluidos, { inicio: "2026-10", fim: null })).toEqual([]);
    expect(mesesConcluidosAfetados([], { inicio: "2026-01", fim: null })).toEqual([]);
  });

  it("faixa invertida (fim antes do início) não afeta nada", () => {
    expect(mesesConcluidosAfetados(concluidos, { inicio: "2026-06", fim: "2026-02" })).toEqual([]);
  });
});

describe("faixa de meses de uma compra parcelada", () => {
  it("vai da 1ª à última parcela", () => {
    expect(faixaDaCompraParcelada({ mesInicio: "2026-11", totalParcelas: 3 })).toEqual({
      inicio: "2026-11",
      fim: "2027-01",
    });
  });
});

describe("faixa de uma mudança que vale deste mês em diante (contas e rendas fixas)", () => {
  it("item novo: do mês pedido em diante, sem fim", () => {
    expect(faixaDaMudancaDesteMes(null, "2026-06")).toEqual({ inicio: "2026-06", fim: null });
  });

  it("item existente: do mês pedido até o fim do item", () => {
    expect(faixaDaMudancaDesteMes({ mesInicio: "2026-01", mesFim: "2026-08" }, "2026-06")).toEqual({
      inicio: "2026-06",
      fim: "2026-08",
    });
    expect(faixaDaMudancaDesteMes({ mesInicio: "2026-01", mesFim: null }, "2026-06")).toEqual({
      inicio: "2026-06",
      fim: null,
    });
  });

  it("item que começa depois do mês pedido: a mudança vale do início dele", () => {
    expect(faixaDaMudancaDesteMes({ mesInicio: "2026-09", mesFim: null }, "2026-06")).toEqual({
      inicio: "2026-09",
      fim: null,
    });
  });
});

describe("mensagem dos meses concluídos", () => {
  it("um mês", () => {
    expect(mensagemMesesConcluidos(["2026-03"])).toBe("Março de 2026 está concluído. Reabra Março de 2026 para alterar.");
  });

  it("dois ou três meses", () => {
    expect(mensagemMesesConcluidos(["2026-03", "2026-05"])).toBe(
      "Esta mudança afeta meses concluídos. Reabra Março de 2026 e Maio de 2026 para alterar."
    );
    expect(mensagemMesesConcluidos(["2026-03", "2026-04", "2026-05"])).toBe(
      "Esta mudança afeta meses concluídos. Reabra Março de 2026, Abril de 2026 e Maio de 2026 para alterar."
    );
  });

  it("muitos meses: mostra os três primeiros e quantos faltam", () => {
    expect(mensagemMesesConcluidos(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"])).toBe(
      "Esta mudança afeta meses concluídos. Reabra Janeiro de 2026, Fevereiro de 2026, Março de 2026 e mais 2 meses para alterar."
    );
  });
});
