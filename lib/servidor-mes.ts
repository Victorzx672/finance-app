import { erro } from "@/lib/api";
import { agruparPorCategoria, limiteDeGastos } from "@/lib/calculos";
import { enviarAlertaLimite } from "@/lib/email-resumos";
import { labelMes } from "@/lib/meses";
import { mensagemMesesConcluidos, mesesConcluidosAfetados, type FaixaMeses } from "@/lib/meses-travados";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { contasDoMes, parcelasDoMes, resumoDoMes, type MesSalvo } from "@/lib/resumo-mes";

/**
 * Carrega e soma tudo de um mês (gastos, parcelas, contas fixas), com a mesma conta da tela.
 * Só roda no servidor (usa o banco).
 */
export async function carregarResumoMes(userId: number, mes: string) {
  const [finance, parcelamentos, contas, rendasFixas] = await Promise.all([
    prisma.financeData.findUnique({
      where: { userId_mesReferencia: { userId, mesReferencia: mes } },
      include: { gastos: true },
    }),
    prisma.parcelamento.findMany({ where: { userId } }),
    prisma.contaFixa.findMany({ where: { userId } }),
    prisma.rendaFixa.findMany({ where: { userId } }),
  ]);

  const base: MesSalvo = finance ?? {
    mesReferencia: mes,
    renda: 0,
    gastosFixos: 0,
    gastosVariaveis: 0,
    percentualInvestimento: 0,
    gastos: [],
  };

  const resumo = resumoDoMes(base, parcelamentos, contas, rendasFixas);

  const itens = [
    ...(finance?.gastos ?? []).map((g) => ({ valor: g.valor, categoria: g.categoria })),
    ...parcelasDoMes(parcelamentos, mes).map((p) => ({ valor: p.valorParcela, categoria: p.categoria })),
    ...contasDoMes(contas, mes).map((c) => ({ valor: c.valor, categoria: c.categoria })),
  ];

  return {
    finance,
    resumo,
    categorias: agruparPorCategoria(itens, base.gastosFixos, base.gastosVariaveis),
  };
}

type CampoSemVersao = Pick<Prisma.FinanceDataUpdateManyMutationInput, "concluidoEm" | "investimentoGuardado" | "alertaEnviado">;

/**
 * Grava campos que não fazem parte do que a tela salva (concluído, guardado, alerta) sem
 * mexer em atualizadoEm, que é a versão do mês (veja versaoDoMes); assim a próxima gravação
 * da tela não dá conflito falso. A escrita é condicional à versão lida: se o mês foi salvo
 * no meio do caminho, grava deixando a versão avançar (nunca volta a versão para trás,
 * o que deixaria uma tela desatualizada sobrescrever o mês).
 */
export async function gravarSemMudarVersao(
  db: Pick<Prisma.TransactionClient, "financeData">,
  mes: { id: number; atualizadoEm: Date },
  data: CampoSemVersao,
  /** condição extra (ex.: só se o alerta ainda não foi marcado); devolve false se não gravou */
  condicao: Prisma.FinanceDataWhereInput = {}
): Promise<boolean> {
  const primeira = await db.financeData.updateMany({
    where: { ...condicao, id: mes.id, atualizadoEm: mes.atualizadoEm },
    data: { ...data, atualizadoEm: mes.atualizadoEm },
  });
  if (primeira.count > 0) return true;

  const segunda = await db.financeData.updateMany({ where: { ...condicao, id: mes.id }, data });
  return segunda.count > 0;
}

/**
 * Manda o alerta de "passou do limite" uma vez por mês (se o usuário não desligou).
 * Se voltar a ficar dentro do limite, libera um novo alerta. Nunca lança erro.
 */
export async function verificarAlertaLimite(userId: number, mes: string) {
  try {
    const [user, { finance, resumo }] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, usuario: true, alertaEmail: true },
      }),
      carregarResumoMes(userId, mes),
    ]);

    if (!user || !finance) return;

    const excedido = resumo.statusLimite === "excedido";

    if (excedido && !finance.alertaEnviado && user.alertaEmail) {
      // Marca ANTES de enviar (só quem virar a marca envia): duas gravações juntas não mandam
      // dois e-mails. Se o envio falhar, desmarca para tentar no próximo salvamento.
      const marquei = await gravarSemMudarVersao(prisma, finance, { alertaEnviado: true }, { alertaEnviado: false });
      if (!marquei) return;

      try {
        await enviarAlertaLimite(user.email, user.usuario, {
          mesLabel: labelMes(mes),
          renda: resumo.renda,
          totalGastos: resumo.totalGastos,
          limite: limiteDeGastos(resumo.renda),
        });
      } catch (e) {
        const depois = await prisma.financeData.findUnique({ where: { id: finance.id }, select: { atualizadoEm: true } });
        if (depois) await gravarSemMudarVersao(prisma, { id: finance.id, ...depois }, { alertaEnviado: false });
        throw e;
      }
    } else if (!excedido && finance.alertaEnviado) {
      await gravarSemMudarVersao(prisma, finance, { alertaEnviado: false });
    }
  } catch (e) {
    console.error("ERRO NO ALERTA DE LIMITE:", e);
  }
}

/**
 * Mês concluído é somente leitura também para o que vale em vários meses (contas e rendas
 * fixas, parcelas, pagamentos, guardado do mês). Devolve a resposta 409 se a mudança atinge
 * algum mês concluído, ou null se pode seguir.
 */
export async function recusarSeAtingeConcluidos(userId: number, faixa: FaixaMeses) {
  const concluidos = await prisma.financeData.findMany({
    where: {
      userId,
      concluidoEm: { not: null },
      mesReferencia: faixa.fim === null ? { gte: faixa.inicio } : { gte: faixa.inicio, lte: faixa.fim },
    },
    select: { mesReferencia: true },
  });

  const afetados = mesesConcluidosAfetados(concluidos.map((c) => c.mesReferencia), faixa);

  return afetados.length > 0 ? erro(mensagemMesesConcluidos(afetados), 409) : null;
}
