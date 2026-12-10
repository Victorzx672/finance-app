import { getUserIdFromSession } from "@/lib/auth";
import { erro, lerJson, naoAutorizado } from "@/lib/api";
import { somar } from "@/lib/calculos";
import { devePrepararProximo, prepararProximoMes, temAlgoParaCopiar } from "@/lib/fechamento";
import { hojeEmBrasilia } from "@/lib/lembretes";
import { chaveMes } from "@/lib/meses";
import { MES_REGEX, somarMes } from "@/lib/parcelas";
import { prisma } from "@/lib/prisma";
import { contasDoMes } from "@/lib/resumo-mes";
import { gravarSemMudarVersao } from "@/lib/servidor-mes";

/**
 * Conclui o mês: ele para de aceitar alterações (até ser reaberto) e o mês seguinte, se
 * ainda não tem nada salvo e não já passou, nasce com a renda avulsa, as estimativas e a %
 * para investir deste (veja prepararProximoMes). Concluir de novo não muda a data.
 */
export async function POST(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  const mes = b?.mes;
  if (typeof mes !== "string" || !MES_REGEX.test(mes)) return erro("mes inválido (use AAAA-MM)");

  const proximo = somarMes(mes, 1);
  const rendasFixas = await prisma.rendaFixa.findMany({ where: { userId } });

  const resultado = await prisma.$transaction(async (tx) => {
    // Mês que nunca foi salvo (só contas fixas e parcelas, por exemplo) também pode ser concluído.
    // Concluir não mexe em atualizadoEm (a versão do mês, veja versaoDoMes): assim a tela que
    // reabrir o mês continua podendo salvar sem conflito falso.
    // skipDuplicates (ON CONFLICT DO NOTHING): dois cliques em Concluir ao mesmo tempo não dão erro
    await tx.financeData.createMany({ data: [{ userId, mesReferencia: mes }], skipDuplicates: true });

    const atual = await tx.financeData.findUniqueOrThrow({
      where: { userId_mesReferencia: { userId, mesReferencia: mes } },
      include: { rendas: { orderBy: { id: "asc" } } },
    });

    let concluidoEm = atual.concluidoEm;
    if (!concluidoEm) {
      concluidoEm = new Date();
      await gravarSemMudarVersao(tx, atual, { concluidoEm });
    }

    const jaExiste = await tx.financeData.findUnique({
      where: { userId_mesReferencia: { userId, mesReferencia: proximo } },
      select: { id: true },
    });

    // Mês atual de Brasília (o servidor roda em UTC: às 22h do dia 30 já seria o mês seguinte)
    if (jaExiste || !devePrepararProximo(proximo, chaveMes(hojeEmBrasilia()))) return { concluidoEm, preparado: false };

    const base = prepararProximoMes(atual, contasDoMes(rendasFixas, proximo).length > 0);
    if (!temAlgoParaCopiar(base)) return { concluidoEm, preparado: false };

    await tx.financeData.create({
      data: {
        userId,
        mesReferencia: proximo,
        renda: somar(base.rendas),
        gastosFixos: base.gastosFixos,
        gastosVariaveis: base.gastosVariaveis,
        percentualInvestimento: base.percentualInvestimento,
        rendas: { create: base.rendas },
      },
    });

    return { concluidoEm, preparado: true };
  });

  return Response.json({ success: true, proximo, ...resultado });
}

/** Reabre o mês para edição. O mês seguinte continua como está. */
export async function DELETE(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const mes = new URL(req.url).searchParams.get("mes");
  if (!mes || !MES_REGEX.test(mes)) return erro("mes inválido (use AAAA-MM)");

  // Sem mexer em atualizadoEm (a versão do mês): reabrir não é uma alteração dos dados
  const atual = await prisma.financeData.findUnique({
    where: { userId_mesReferencia: { userId, mesReferencia: mes } },
    select: { id: true, atualizadoEm: true },
  });

  if (atual) await gravarSemMudarVersao(prisma, atual, { concluidoEm: null });

  return Response.json({ success: true });
}
