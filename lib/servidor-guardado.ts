import type { Prisma } from "@prisma/client";
import { arredondar } from "@/lib/calculos";
import { hojeEmBrasilia } from "@/lib/lembretes";
import { chaveMes } from "@/lib/meses";
import { aplicarAporte, totalGuardado } from "@/lib/metas";
import { prisma } from "@/lib/prisma";

/** Total guardado agora (sem meta + metas). Só roda no servidor. */
export async function totalGuardadoDoUsuario(userId: number) {
  const [user, metas] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { guardadoGeral: true } }),
    prisma.meta.findMany({ where: { userId }, select: { guardado: true } }),
  ]);

  return arredondar(totalGuardado(metas, user?.guardadoGeral ?? 0));
}

/**
 * Registra o total guardado de agora no mês atual (o último valor do mês é o que vale).
 * Chamar depois de qualquer mudança no que está guardado. Nunca lança erro.
 */
export async function registrarSaldoGuardado(userId: number) {
  try {
    const total = await totalGuardadoDoUsuario(userId);
    // Mês de Brasília: o servidor roda em UTC, e um aporte às 22h do dia 30 não pode cair no mês seguinte
    const mes = chaveMes(hojeEmBrasilia());

    await prisma.saldoGuardado.upsert({
      where: { userId_mes: { userId, mes } },
      update: { total },
      create: { userId, mes, total },
    });
  } catch (e) {
    console.error("ERRO AO REGISTRAR SALDO GUARDADO:", e);
  }
}

// Aportes: o banco soma (increment) em vez de ler, somar e gravar, para dois aportes ao mesmo tempo
// não se perderem. O increment segura a linha até o fim da transação, então o acerto seguinte
// (centavos e nunca abaixo de zero, como aplicarAporte) não atropela o aporte de ninguém.
// Por isso as duas funções abaixo precisam rodar dentro de uma transação.

/** Soma um aporte (negativo = retirada) ao guardado sem meta. */
export async function aportarNoGuardadoGeral(tx: Prisma.TransactionClient, userId: number, aporte: number) {
  const { guardadoGeral } = await tx.user.update({
    where: { id: userId },
    data: { guardadoGeral: { increment: aporte } },
    select: { guardadoGeral: true },
  });

  const acertado = aplicarAporte(guardadoGeral, 0);
  if (acertado !== guardadoGeral) await tx.user.update({ where: { id: userId }, data: { guardadoGeral: acertado } });
}

/** Soma um aporte (negativo = retirada) ao guardado de uma meta. */
export async function aportarNaMeta(tx: Prisma.TransactionClient, metaId: number, aporte: number) {
  const { guardado } = await tx.meta.update({
    where: { id: metaId },
    data: { guardado: { increment: aporte } },
    select: { guardado: true },
  });

  const acertado = aplicarAporte(guardado, 0);
  if (acertado !== guardado) await tx.meta.update({ where: { id: metaId }, data: { guardado: acertado } });
}
