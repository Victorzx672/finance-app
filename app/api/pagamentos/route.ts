import { getUserIdFromSession } from "@/lib/auth";
import { erro, idValido, lerJson, naoAutorizado } from "@/lib/api";
import { nomeNoMapa } from "@/lib/cartoes";
import { MES_REGEX } from "@/lib/parcelas";
import { prisma } from "@/lib/prisma";
import { contaAtiva } from "@/lib/resumo-mes";
import { cartoesDoUsuario } from "@/lib/servidor-cartoes";
import { recusarSeAtingeConcluidos } from "@/lib/servidor-mes";

/** Marca ou desmarca "pago" para uma conta fixa ou para a fatura de um cartão em um mês. */
export async function PUT(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");

  const { chave, mes, pago } = b;

  if (typeof chave !== "string") return erro("chave inválida");
  if (typeof mes !== "string" || !MES_REGEX.test(mes)) return erro("mes inválido (use AAAA-MM)");
  if (typeof pago !== "boolean") return erro("pago deve ser verdadeiro ou falso");

  const [tipo, alvo] = chave.split(":");

  if (tipo === "conta") {
    const id = idValido(alvo);
    if (id === null) return erro("chave inválida");

    const conta = await prisma.contaFixa.findFirst({ where: { id, userId } });
    if (!conta || !contaAtiva(conta, mes)) return erro("Conta não encontrada neste mês.", 404);
  } else if (tipo === "fatura") {
    // Nome de cartão não tem ":", então o split acima pega o nome inteiro. Arquivado também vale.
    if (!nomeNoMapa(await cartoesDoUsuario(userId), alvo)) return erro("Cartão não encontrado. Recarregue a página.");
  } else {
    return erro("chave inválida");
  }

  const travado = await recusarSeAtingeConcluidos(userId, { inicio: mes, fim: mes });
  if (travado) return travado;

  if (pago) {
    await prisma.pagamento.upsert({
      where: { userId_chave_mes: { userId, chave, mes } },
      update: {},
      create: { userId, chave, mes },
    });
  } else {
    await prisma.pagamento.deleteMany({ where: { userId, chave, mes } });
  }

  return Response.json({ success: true });
}
