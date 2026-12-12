import { getUserIdFromSession } from "@/lib/auth";
import { arredondar } from "@/lib/calculos";
import { erro, lerJson, naoAutorizado, valorNaoNegativo } from "@/lib/api";
import { lerCartoes, mesclarConfigAntiga } from "@/lib/cartoes";
import { categoriaValida } from "@/lib/categorias";
import { limparPessoas } from "@/lib/pessoas";
import { prisma } from "@/lib/prisma";
import { comCartoes } from "@/lib/servidor-cartoes";


const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/** Lê o JSON do banco já limpo (ignora o que não for uma categoria/valor válido). */
function lerOrcamentos(bruto: unknown) {
  const saida: Record<string, number> = {};

  if (ehObjeto(bruto)) {
    for (const [categoria, limite] of Object.entries(bruto)) {
      if (categoriaValida(categoria) && valorNaoNegativo(limite) && limite > 0) saida[categoria] = limite;
    }
  }

  return saida;
}

export async function GET() {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { alertaEmail: true, lembreteEmail: true, orcamentos: true, cartoes: true, pessoas: true },
  });

  if (!user) return naoAutorizado();

  return Response.json({
    alertaEmail: user.alertaEmail,
    lembreteEmail: user.lembreteEmail,
    pessoas: limparPessoas(user.pessoas),
    orcamentos: lerOrcamentos(user.orcamentos),
    // Só para apps antigos, que ainda leem daqui; a lista de cartões agora é a de /api/cartoes
    cartoes: lerCartoes(user.cartoes),
  });
}

/**
 * Atualiza só o que vier no corpo: alertaEmail, lembreteEmail, pessoas, orcamentos (substitui todos)
 * e/ou cartoes (app antigo: só mescla limite e datas dos cartões que existem, veja mesclarConfigAntiga).
 */
export async function PUT(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");

  const dados: {
    alertaEmail?: boolean;
    lembreteEmail?: boolean;
    pessoas?: string[];
    orcamentos?: Record<string, number>;
  } = {};

  if (b.alertaEmail !== undefined) {
    if (typeof b.alertaEmail !== "boolean") return erro("alertaEmail inválido");
    dados.alertaEmail = b.alertaEmail;
  }

  if (b.lembreteEmail !== undefined) {
    if (typeof b.lembreteEmail !== "boolean") return erro("lembreteEmail inválido");
    dados.lembreteEmail = b.lembreteEmail;
  }

  if (b.pessoas !== undefined) {
    if (!Array.isArray(b.pessoas)) return erro("pessoas inválido");
    dados.pessoas = limparPessoas(b.pessoas);
  }

  if (b.orcamentos !== undefined) {
    if (!ehObjeto(b.orcamentos)) return erro("orcamentos inválido");

    const orc: Record<string, number> = {};

    for (const [categoria, limite] of Object.entries(b.orcamentos)) {
      if (!categoriaValida(categoria)) return erro(`Categoria inválida: ${categoria}`);
      if (!valorNaoNegativo(limite)) return erro(`Limite inválido para ${categoria}`);
      if (limite > 0) orc[categoria] = arredondar(limite);
    }

    dados.orcamentos = orc;
  }

  if (b.cartoes !== undefined) {
    // Linha do usuário travada: o mapa lido é o mesmo que é gravado, sem perder cartão criado ao mesmo tempo
    const recusa = await comCartoes(userId, async (tx, mapa) => {
      const r = mesclarConfigAntiga(mapa, b.cartoes);
      if ("erro" in r) return r;

      await tx.user.update({ where: { id: userId }, data: { ...dados, cartoes: r.mapa } });
      return null;
    });

    return recusa ? erro(recusa.erro, recusa.status) : Response.json({ success: true });
  }

  await prisma.user.update({ where: { id: userId }, data: dados });
  return Response.json({ success: true });
}
