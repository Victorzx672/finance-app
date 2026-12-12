import { getUserIdFromSession } from "@/lib/auth";
import { erro, naoAutorizado } from "@/lib/api";
import { MES_REGEX } from "@/lib/parcelas";
import { diaADiaMedio } from "@/lib/previsao-futura";
import { prisma } from "@/lib/prisma";
import { totalGuardadoDoUsuario } from "@/lib/servidor-guardado";

/**
 * Dados da previsão de sobra e guardado a partir de `inicio` (o mês atual).
 * Só leitura: a conta mês a mês é feita na tela, para o dia a dia e a % serem editáveis.
 */
export async function GET(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const inicio = new URL(req.url).searchParams.get("inicio");
  if (!inicio || !MES_REGEX.test(inicio)) return erro("inicio inválido (use AAAA-MM)");

  const periodo = { mesInicio: true, mesFim: true, valor: true } as const;

  const [meses, parcelamentos, contas, rendasFixas, metas, guardadoHoje] = await Promise.all([
    // os meses salvos até o atual, do mais novo para o mais antigo (só os 3 últimos entram na média)
    prisma.financeData.findMany({
      where: { userId, mesReferencia: { lte: inicio } },
      orderBy: { mesReferencia: "desc" },
      take: 3,
      select: {
        mesReferencia: true,
        gastosVariaveis: true,
        percentualInvestimento: true,
        gastos: { select: { valor: true } },
      },
    }),
    prisma.parcelamento.findMany({
      where: { userId },
      select: { valorParcela: true, mesInicio: true, totalParcelas: true },
    }),
    prisma.contaFixa.findMany({ where: { userId }, select: periodo }),
    prisma.rendaFixa.findMany({ where: { userId }, select: periodo }),
    prisma.meta.findMany({ where: { userId }, select: { id: true, nome: true, alvo: true, guardado: true } }),
    totalGuardadoDoUsuario(userId),
  ]);

  return Response.json({
    rendasFixas,
    contas,
    parcelamentos,
    metas,
    guardadoHoje,
    diaADia: diaADiaMedio(meses, inicio),
    // % do mês atual ou, se ele não foi salvo, do último salvo
    percentual: meses[0]?.percentualInvestimento ?? 0,
    mesesNaMedia: meses.length,
  });
}
