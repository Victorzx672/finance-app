// Acesso ao banco do limite de envio de e-mails (regras em lib/limite-envios.ts). Fica no banco,
// e não em memória, para valer entre as instâncias da Vercel.

import { GUARDAR_ENVIOS_MS, cabeMaisUm, type RegraEnvio } from "@/lib/limite-envios";
import { prisma } from "@/lib/prisma";

/**
 * Reserva a vaga de um envio: confere o limite e grava o registro de uma vez só. Pedidos da mesma
 * chave passam um por vez (trava do Postgres que dura até o fim da transação), então vários pedidos
 * simultâneos nem pegam a mesma vaga, nem se atrapalham a ponto de ninguém enviar (o cron rodando
 * 2x ao mesmo tempo manda exatamente um lembrete). Devolve o id do registro, para `cancelarEnvio`
 * se o e-mail acabar não saindo, ou null se o limite já foi atingido.
 */
export async function reservarEnvio(chave: string, regras: RegraEnvio[]): Promise<number | null> {
  // Limpeza oportunista: registros com mais de 48 h não contam em nenhuma regra
  await prisma.registroEnvio.deleteMany({ where: { criadoEm: { lt: new Date(Date.now() - GUARDAR_ENVIOS_MS) } } });

  const maiorJanela = Math.max(...regras.map((r) => r.janelaMs));

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${chave}, 0))`;

    const agora = new Date();
    const envios = await tx.registroEnvio.findMany({
      where: { chave, criadoEm: { gt: new Date(agora.getTime() - maiorJanela) } },
      select: { criadoEm: true },
    });

    if (!cabeMaisUm(envios.map((e) => e.criadoEm), agora, regras)) return null;

    const { id } = await tx.registroEnvio.create({ data: { chave, criadoEm: agora }, select: { id: true } });
    return id;
  });
}

/** Devolve a vaga de um envio que não saiu. */
export async function cancelarEnvio(id: number) {
  await prisma.registroEnvio.deleteMany({ where: { id } });
}

/**
 * Envia um e-mail dentro do limite da chave e diz se havia vaga (false = limite atingido, nada
 * foi feito). `enviar` devolve se o e-mail saiu de fato; se não saiu, ou deu erro, a vaga volta:
 * só conta no limite o que foi enviado.
 */
export async function enviarComLimite(chave: string, regras: RegraEnvio[], enviar: () => Promise<boolean>) {
  const reserva = await reservarEnvio(chave, regras);
  if (reserva === null) return false;

  let saiu = false;
  try {
    saiu = await enviar();
  } finally {
    if (!saiu) await cancelarEnvio(reserva);
  }

  return true;
}
