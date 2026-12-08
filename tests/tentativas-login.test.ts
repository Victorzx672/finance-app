import { describe, expect, it } from "vitest";
import {
  BLOQUEIO_MS,
  JANELA_MS,
  LIMITE_FALHAS_IP,
  LIMITE_FALHAS_USUARIO,
  avaliarBloqueio,
  chaveIdentificador,
  erroBloqueio,
  ipDaRequisicao,
  lerErroBloqueio,
  mensagemBloqueio,
} from "@/lib/tentativas-login";

const MIN = 60_000;
const base = new Date("2026-12-07T12:00:00Z").getTime();
const em = (minutos: number) => new Date(base + minutos * MIN);

describe("regra de bloqueio do login", () => {
  it("usa 5 falhas por usuário e 30 por IP, janela e bloqueio de 15 minutos", () => {
    expect(LIMITE_FALHAS_USUARIO).toBe(5);
    expect(LIMITE_FALHAS_IP).toBe(30);
    expect(JANELA_MS).toBe(15 * MIN);
    expect(BLOQUEIO_MS).toBe(15 * MIN);
  });

  it("não bloqueia com menos falhas que o limite", () => {
    const falhas = [em(0), em(1), em(2), em(3)];
    expect(avaliarBloqueio(falhas, em(4), 5)).toEqual({ bloqueado: false, minutosRestantes: 0 });
  });

  it("bloqueia por 15 minutos contados da 5ª falha dentro da janela", () => {
    const falhas = [em(0), em(1), em(2), em(3), em(4)];
    expect(avaliarBloqueio(falhas, em(4), 5)).toEqual({ bloqueado: true, minutosRestantes: 15 });
    expect(avaliarBloqueio(falhas, em(10), 5)).toEqual({ bloqueado: true, minutosRestantes: 9 });
    // Arredonda para cima: faltando 30 segundos ainda mostra 1 minuto.
    expect(avaliarBloqueio(falhas, new Date(em(19).getTime() - 30_000), 5)).toEqual({
      bloqueado: true,
      minutosRestantes: 1,
    });
    expect(avaliarBloqueio(falhas, em(19), 5)).toEqual({ bloqueado: false, minutosRestantes: 0 });
  });

  it("não bloqueia se as 5 falhas estão espalhadas por mais de 15 minutos", () => {
    const falhas = [em(0), em(5), em(10), em(14), em(16)];
    expect(avaliarBloqueio(falhas, em(16), 5).bloqueado).toBe(false);
  });

  it("aceita as falhas fora de ordem", () => {
    const falhas = [em(4), em(0), em(3), em(1), em(2)];
    expect(avaliarBloqueio(falhas, em(5), 5)).toEqual({ bloqueado: true, minutosRestantes: 14 });
  });

  it("depois do bloqueio, uma falha isolada não bloqueia de novo", () => {
    const falhas = [em(0), em(1), em(2), em(3), em(4), em(20)];
    expect(avaliarBloqueio(falhas, em(20), 5).bloqueado).toBe(false);
  });

  it("vale para o teto por IP com outro limite", () => {
    const falhas = Array.from({ length: 30 }, (_, i) => em(i * 0.25));
    expect(avaliarBloqueio(falhas, em(8), 30).bloqueado).toBe(true);
    expect(avaliarBloqueio(falhas.slice(1), em(8), 30).bloqueado).toBe(false);
  });
});

describe("mensagem de bloqueio", () => {
  it("diz quantos minutos faltam, no singular e no plural", () => {
    expect(mensagemBloqueio(12)).toBe("Muitas tentativas. Tente de novo em 12 minutos.");
    expect(mensagemBloqueio(1)).toBe("Muitas tentativas. Tente de novo em 1 minuto.");
  });

  it("o código de erro do login vira a mensagem para a tela", () => {
    expect(lerErroBloqueio(erroBloqueio(7))).toBe("Muitas tentativas. Tente de novo em 7 minutos.");
    expect(lerErroBloqueio("CredentialsSignin")).toBeNull();
    expect(lerErroBloqueio("EMAIL_NAO_VERIFICADO")).toBeNull();
    expect(lerErroBloqueio(undefined)).toBeNull();
    expect(lerErroBloqueio("MUITAS_TENTATIVAS:abc")).toBeNull();
  });
});

describe("chaves e IP", () => {
  it("normaliza o identificador digitado (e-mail e usuário)", () => {
    expect(chaveIdentificador("  Fulano@Exemplo.com ")).toBe(chaveIdentificador("fulano@exemplo.com"));
    expect(chaveIdentificador(" Fulano ")).toBe(chaveIdentificador("fulano"));
  });

  it("pega o primeiro IP do x-forwarded-for ou o x-real-ip", () => {
    expect(ipDaRequisicao({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" })).toBe("203.0.113.5");
    expect(ipDaRequisicao({ "x-real-ip": "198.51.100.7" })).toBe("198.51.100.7");
    expect(ipDaRequisicao({ "x-forwarded-for": ["203.0.113.9"] })).toBe("203.0.113.9");
    expect(ipDaRequisicao({})).toBeNull();
    expect(ipDaRequisicao(undefined)).toBeNull();
  });
});
