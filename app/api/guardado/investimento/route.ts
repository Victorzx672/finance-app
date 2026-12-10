import { getUserIdFromSession } from "@/lib/auth";
import { arredondar } from "@/lib/calculos";
import { erro, lerJson, naoAutorizado, valorNaoNegativo } from "@/lib/api";
import { mensagemMesesConcluidos } from "@/lib/meses-travados";
import { MES_REGEX } from "@/lib/parcelas";
import { prisma } from "@/lib/prisma";
import { aportarNoGuardadoGeral, registrarSaldoGuardado } from "@/lib/servidor-guardado";
import { gravarSemMudarVersao } from "@/lib/servidor-mes";

/**
 * "Guardei o que sobrou": soma ao total guardado o "para investir" do mês.
 * `valor` é o quanto do mês já está guardado (0 desfaz). Mandar o mesmo valor de novo
 * não soma de novo: só a diferença em relação ao que já tinha sido guardado entra.
 */
export async function POST(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");

  if (typeof b.mes !== "string" || !MES_REGEX.test(b.mes)) return erro("mes inválido (use AAAA-MM)");
  if (!valorNaoNegativo(b.valor)) return erro("Valor inválido.");

  const valor = arredondar(b.valor);
  const mesReferencia = b.mes;

  const resultado = await prisma.$transaction(async (tx) => {
    // A gravação só vale se o mês continua como foi lido (mesmo valor guardado e não concluído):
    // dois "Guardei" ao mesmo tempo não somam a mesma diferença duas vezes. Quem perder a corrida
    // relê o mês e soma só o que faltar.
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const mes = await tx.financeData.findUnique({
        where: { userId_mesReferencia: { userId, mesReferencia } },
        select: { id: true, investimentoGuardado: true, concluidoEm: true, atualizadoEm: true },
      });

      if (!mes) return null;
      if (mes.concluidoEm) return "concluido" as const;

      // Não mexe em atualizadoEm (a versão do mês, veja versaoDoMes): guardar não muda o que a tela
      // salva, então não pode causar conflito falso no próximo salvamento.
      const gravou = await gravarSemMudarVersao(
        tx,
        mes,
        { investimentoGuardado: valor },
        { investimentoGuardado: mes.investimentoGuardado, concluidoEm: null }
      );
      if (!gravou) continue;

      const diferenca = arredondar(valor - mes.investimentoGuardado);
      if (diferenca !== 0) await aportarNoGuardadoGeral(tx, userId, diferenca);

      return valor;
    }

    return "conflito" as const;
  });

  if (resultado === null) return erro("Salve o mês antes de guardar o que sobrou.", 404);
  if (resultado === "concluido") return erro(mensagemMesesConcluidos([mesReferencia]), 409);
  if (resultado === "conflito") return erro("O mês mudou enquanto você guardava. Tente de novo.", 409);

  await registrarSaldoGuardado(userId);
  return Response.json({ success: true, investimentoGuardado: resultado });
}
