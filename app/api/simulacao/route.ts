import { getUserIdFromSession } from "@/lib/auth";
import { erro, naoAutorizado } from "@/lib/api";
import { MES_REGEX, somarMes } from "@/lib/parcelas";
import { prisma } from "@/lib/prisma";
import { basesDosMeses, MESES_SIMULACAO } from "@/lib/simulacao";

/**
 * Meses do simulador de compras, a partir de `inicio`, com a mesma conta do painel.
 * Só leitura: a simulação em si é feita na tela, a cada digitação.
 */
export async function GET(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const inicio = new URL(req.url).searchParams.get("inicio");
  if (!inicio || !MES_REGEX.test(inicio)) return erro("inicio inválido (use AAAA-MM)");

  const fim = somarMes(inicio, MESES_SIMULACAO - 1);
  const periodo = { mesInicio: true, mesFim: true, valor: true } as const;

  const [meses, parcelamentos, contas, rendasFixas] = await Promise.all([
    // inclui os meses antes de `inicio` para achar os "outros gastos fixos" do último mês salvo
    prisma.financeData.findMany({
      where: { userId, mesReferencia: { lte: fim } },
      select: {
        mesReferencia: true,
        renda: true,
        gastosFixos: true,
        gastosVariaveis: true,
        percentualInvestimento: true,
        concluidoEm: true,
        gastos: { select: { valor: true } },
      },
    }),
    prisma.parcelamento.findMany({
      where: { userId },
      select: { nome: true, valorParcela: true, mesInicio: true, totalParcelas: true },
      orderBy: { id: "asc" },
    }),
    prisma.contaFixa.findMany({ where: { userId }, select: periodo }),
    prisma.rendaFixa.findMany({ where: { userId }, select: periodo }),
  ]);

  const bases = basesDosMeses(
    {
      meses: meses.map(({ concluidoEm, ...m }) => ({ ...m, concluido: concluidoEm !== null })),
      parcelamentos,
      contas,
      rendasFixas,
    },
    inicio,
    MESES_SIMULACAO
  );

  return Response.json({ bases });
}
