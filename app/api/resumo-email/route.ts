import { getUserIdFromSession } from "@/lib/auth";
import { erro, lerJson, naoAutorizado } from "@/lib/api";
import { limiteDeGastos } from "@/lib/calculos";
import { enviarResumoMensal } from "@/lib/email-resumos";
import { LIMITE_RESUMO, chaveResumo } from "@/lib/limite-envios";
import { labelMes } from "@/lib/meses";
import { MES_REGEX } from "@/lib/parcelas";
import { prisma } from "@/lib/prisma";
import { cancelarEnvio, reservarEnvio } from "@/lib/servidor-envios";
import { carregarResumoMes } from "@/lib/servidor-mes";

/**
 * Envia por e-mail o resumo do mês escolhido para o próprio usuário. Limite (no banco, vale
 * entre as instâncias da Vercel): um a cada 30 segundos e até 10 por dia.
 */
export async function POST(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  const mes = b?.mes;

  if (typeof mes !== "string" || !MES_REGEX.test(mes)) return erro("mes inválido (use AAAA-MM)");

  const reserva = await reservarEnvio(chaveResumo(userId), LIMITE_RESUMO);
  if (reserva === null) return erro("Aguarde alguns segundos antes de pedir outro resumo.", 429);

  // Só conta no limite o resumo que saiu: mês sem dados ou falha no envio devolvem a vaga
  const resposta = await enviarResumo(userId, mes);
  if (!resposta.ok) await cancelarEnvio(reserva);

  return resposta;
}

async function enviarResumo(userId: number, mes: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, usuario: true },
  });

  if (!user) return naoAutorizado();

  const { finance, resumo, categorias } = await carregarResumoMes(userId, mes);

  if (!finance) return erro("Este mês ainda não tem dados salvos.");

  try {
    await enviarResumoMensal(user.email, user.usuario, {
      mesLabel: labelMes(mes),
      renda: resumo.renda,
      totalGastos: resumo.totalGastos,
      limite: limiteDeGastos(resumo.renda),
      saldo: resumo.saldo,
      investimento: resumo.investimento,
      status: resumo.statusLimite,
      categorias,
    });
  } catch (e) {
    console.error("ERRO AO ENVIAR RESUMO:", e);
    return erro("Não foi possível enviar o e-mail agora.", 502);
  }

  return Response.json({ success: true, para: user.email });
}
