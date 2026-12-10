// Regras do limite de envio de e-mails (funções puras; o acesso ao banco fica em lib/servidor-envios.ts).

import type { TipoToken } from "@prisma/client";
import { chaveMes } from "@/lib/meses";

export interface RegraEnvio {
  /** quantos envios cabem dentro da janela */
  maximo: number;
  janelaMs: number;
}

const DIA = 24 * 60 * 60 * 1000;

/**
 * "Esqueci a senha" e "reenviar confirmação": um por minuto e até 5 por dia. criarToken também
 * espera 1 minuto, mas confere e grava em passos separados; aqui vale até para pedidos simultâneos.
 */
export const LIMITE_EMAIL_CONTA: RegraEnvio[] = [
  { maximo: 1, janelaMs: 60_000 },
  { maximo: 5, janelaMs: DIA },
];

/** Resumo do mês por e-mail: um a cada 30 segundos e até 10 por dia. */
export const LIMITE_RESUMO: RegraEnvio[] = [
  { maximo: 1, janelaMs: 30_000 },
  { maximo: 10, janelaMs: DIA },
];

/** Lembrete de vencimentos: um por chave. A chave tem o dia, então é um por dia mesmo se o cron rodar de novo. */
export const LIMITE_LEMBRETE: RegraEnvio[] = [{ maximo: 1, janelaMs: DIA }];

/** Registros mais antigos que isto não influenciam mais nada e podem ser apagados. */
export const GUARDAR_ENVIOS_MS = 2 * DIA;

/**
 * Cabe mais um envio? Em cada regra, os envios dentro da janela precisam ser menos que o máximo.
 * Envios com hora à frente de `agora` (outra instância com o relógio adiantado) também contam.
 */
export function cabeMaisUm(envios: Date[], agora: Date, regras: RegraEnvio[]): boolean {
  return regras.every(
    (r) => envios.filter((e) => e.getTime() > agora.getTime() - r.janelaMs).length < r.maximo
  );
}

/** "recuperacao:7" ou "verificacao:7": um limite por usuário e tipo de e-mail. */
export const chaveEmailConta = (tipo: TipoToken, userId: number) => `${tipo.toLowerCase()}:${userId}`;

export const chaveResumo = (userId: number) => `resumo:${userId}`;

/** "lembrete:7:2026-12-09". `dia` é uma data local, como a de hojeEmBrasilia. */
export const chaveLembrete = (userId: number, dia: Date) =>
  `lembrete:${userId}:${chaveMes(dia)}-${String(dia.getDate()).padStart(2, "0")}`;
