// Acesso ao banco dos cartões do usuário (regras em lib/cartoes.ts). Só roda no servidor.

import type { Prisma } from "@prisma/client";
import { lerCartoes, type MapaCartoes } from "@/lib/cartoes";
import { prisma } from "@/lib/prisma";

/** Mapa limpo do usuário (1 consulta). */
export async function cartoesDoUsuario(userId: number): Promise<MapaCartoes> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { cartoes: true } });
  return lerCartoes(user?.cartoes);
}

/**
 * Transação com a linha do usuário travada: lê o mapa limpo e chama `fn`. Quem grava o mapa é `fn`
 * (`tx.user.update`). Duas edições ao mesmo tempo (duas abas) ficam em fila e nenhuma se perde.
 */
export async function comCartoes<T>(
  userId: number,
  fn: (tx: Prisma.TransactionClient, mapa: MapaCartoes) => Promise<T>
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

    const user = await tx.user.findUnique({ where: { id: userId }, select: { cartoes: true } });
    return fn(tx, lerCartoes(user?.cartoes));
  });
}

/**
 * Troca o nome nas compras, parcelamentos e pagamentos do usuário e sobe a versão dos meses com
 * compras nele (meses concluídos também: é só o rótulo, os totais não mudam). Sempre 1 leitura e
 * até 4 updateMany, sem N+1.
 */
export async function renomearNoBanco(
  tx: Prisma.TransactionClient,
  userId: number,
  de: string,
  para: string
): Promise<void> {
  // Meses antes das compras, na mesma ordem do POST /api/finance, para não dar deadlock
  const meses = await tx.financeData.findMany({
    where: { userId, gastos: { some: { cartao: de } } },
    select: { id: true },
  });
  const ids = meses.map((m) => m.id);

  if (ids.length > 0) {
    // A versão do mês muda: outra aba aberta nele cai no aviso de conflito ao salvar e recarrega
    await tx.financeData.updateMany({ where: { id: { in: ids } }, data: { atualizadoEm: new Date() } });
    await tx.expense.updateMany({ where: { financeId: { in: ids }, cartao: de }, data: { cartao: para } });
  }

  await tx.parcelamento.updateMany({ where: { userId, cartao: de }, data: { cartao: para } });
  await tx.pagamento.updateMany({ where: { userId, chave: `fatura:${de}` }, data: { chave: `fatura:${para}` } });
}

/** Alguma compra, parcelamento ou pagamento de fatura usa esse nome? (uma consulta por vez: está numa transação) */
export async function cartaoEmUso(tx: Prisma.TransactionClient, userId: number, nome: string): Promise<boolean> {
  const compra = await tx.expense.findFirst({ where: { cartao: nome, finance: { userId } }, select: { id: true } });
  if (compra) return true;

  const parcelamento = await tx.parcelamento.findFirst({ where: { userId, cartao: nome }, select: { id: true } });
  if (parcelamento) return true;

  const pagamento = await tx.pagamento.findFirst({ where: { userId, chave: `fatura:${nome}` }, select: { id: true } });
  return !!pagamento;
}
