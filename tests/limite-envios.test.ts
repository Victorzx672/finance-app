import { describe, expect, it } from "vitest";
import { hojeEmBrasilia } from "@/lib/lembretes";
import {
  GUARDAR_ENVIOS_MS,
  LIMITE_EMAIL_CONTA,
  LIMITE_LEMBRETE,
  LIMITE_RESUMO,
  cabeMaisUm,
  chaveEmailConta,
  chaveLembrete,
  chaveResumo,
} from "@/lib/limite-envios";

const S = 1000;
const H = 60 * 60 * S;
const DIA = 24 * H;
const base = new Date("2026-12-09T12:00:00Z").getTime();
const em = (ms: number) => new Date(base + ms);

describe("cabeMaisUm (limite de envio de e-mails)", () => {
  it("sem envios anteriores, sempre cabe", () => {
    expect(cabeMaisUm([], em(0), LIMITE_EMAIL_CONTA)).toBe(true);
    expect(cabeMaisUm([], em(0), LIMITE_RESUMO)).toBe(true);
    expect(cabeMaisUm([], em(0), LIMITE_LEMBRETE)).toBe(true);
  });

  it("esqueci a senha / reenviar confirmação: até 5 em 24 horas", () => {
    const quatro = [em(0), em(1 * H), em(2 * H), em(3 * H)];
    const cinco = [...quatro, em(4 * H)];

    expect(cabeMaisUm(quatro, em(4 * H), LIMITE_EMAIL_CONTA)).toBe(true);
    expect(cabeMaisUm(cinco, em(5 * H), LIMITE_EMAIL_CONTA)).toBe(false);
    // o primeiro envio sai da conta 24 horas depois
    expect(cabeMaisUm(cinco, em(DIA - 1), LIMITE_EMAIL_CONTA)).toBe(false);
    expect(cabeMaisUm(cinco, em(DIA), LIMITE_EMAIL_CONTA)).toBe(true);
  });

  it("esqueci a senha / reenviar confirmação: um por minuto também no banco (vale para pedidos simultâneos)", () => {
    expect(cabeMaisUm([em(0)], em(59 * S), LIMITE_EMAIL_CONTA)).toBe(false);
    expect(cabeMaisUm([em(0)], em(60 * S), LIMITE_EMAIL_CONTA)).toBe(true);
  });

  it("resumo: um a cada 30 segundos", () => {
    expect(cabeMaisUm([em(0)], em(29 * S), LIMITE_RESUMO)).toBe(false);
    expect(cabeMaisUm([em(0)], em(30 * S), LIMITE_RESUMO)).toBe(true);
  });

  it("resumo: no máximo 10 em 24 horas, mesmo espaçados", () => {
    const dez = Array.from({ length: 10 }, (_, i) => em(i * H));

    expect(cabeMaisUm(dez.slice(0, 9), em(10 * H), LIMITE_RESUMO)).toBe(true);
    expect(cabeMaisUm(dez, em(10 * H), LIMITE_RESUMO)).toBe(false);
    expect(cabeMaisUm(dez, em(DIA), LIMITE_RESUMO)).toBe(true);
  });

  it("lembrete: um só por chave, que já tem o dia", () => {
    expect(cabeMaisUm([em(0)], em(23 * H), LIMITE_LEMBRETE)).toBe(false);
  });

  it("conta envios com hora à frente (relógio de outra instância adiantado)", () => {
    expect(cabeMaisUm([em(2 * S)], em(0), LIMITE_RESUMO)).toBe(false);
  });

  it("os registros duram 48 horas, mais que qualquer janela", () => {
    expect(GUARDAR_ENVIOS_MS).toBe(48 * H);
    for (const regra of [...LIMITE_EMAIL_CONTA, ...LIMITE_RESUMO, ...LIMITE_LEMBRETE]) {
      expect(regra.janelaMs).toBeLessThanOrEqual(GUARDAR_ENVIOS_MS);
    }
  });
});

describe("chaves dos envios", () => {
  it("por usuário e tipo de e-mail", () => {
    expect(chaveEmailConta("RECUPERACAO", 7)).toBe("recuperacao:7");
    expect(chaveEmailConta("VERIFICACAO", 7)).toBe("verificacao:7");
    expect(chaveResumo(7)).toBe("resumo:7");
  });

  it("lembrete: usuário e dia (AAAA-MM-DD)", () => {
    expect(chaveLembrete(7, new Date(2026, 11, 9))).toBe("lembrete:7:2026-12-09");
    expect(chaveLembrete(7, new Date(2027, 0, 1))).toBe("lembrete:7:2027-01-01");
  });

  it("lembrete usa o dia de Brasília: 01:30 UTC do dia 10 ainda é dia 9", () => {
    expect(chaveLembrete(7, hojeEmBrasilia(new Date("2026-12-10T01:30:00Z")))).toBe("lembrete:7:2026-12-09");
  });
});
