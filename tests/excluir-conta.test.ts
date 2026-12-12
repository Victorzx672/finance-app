import { describe, expect, it } from "vitest";
import { chavesDoUsuario, confirmacaoExcluirValida } from "@/lib/excluir-conta";

describe("confirmacaoExcluirValida", () => {
  it("só aceita a palavra EXCLUIR (espaços nas pontas não importam)", () => {
    expect(confirmacaoExcluirValida("EXCLUIR")).toBe(true);
    expect(confirmacaoExcluirValida("  EXCLUIR ")).toBe(true);
    expect(confirmacaoExcluirValida("excluir")).toBe(false);
    expect(confirmacaoExcluirValida("")).toBe(false);
    expect(confirmacaoExcluirValida(undefined)).toBe(false);
  });
});

describe("chavesDoUsuario (registros de limite que pertencem à conta)", () => {
  const { pertence } = chavesDoUsuario(7);

  it("pega as chaves de login e de e-mail da conta", () => {
    for (const c of ["usuario:7", "usuario:7|ip:1.2.3.4", "recuperacao:7", "verificacao:7", "resumo:7", "lembrete:7:2026-12-09"]) {
      expect(pertence(c)).toBe(true);
    }
  });

  it("não pega chaves de outra conta com id parecido nem de IP", () => {
    for (const c of ["usuario:70", "usuario:17|ip:1", "resumo:77", "lembrete:70:2026-12-09", "ip:7", "ident:7"]) {
      expect(pertence(c)).toBe(false);
    }
  });
});
