import { Prisma } from "@prisma/client";
import { getUserIdFromSession } from "@/lib/auth";
import { erro, lerJson, naoAutorizado } from "@/lib/api";
import { criarNoMapa, editarNoMapa, excluirDoMapa, listarCartoes, nomeNoMapa } from "@/lib/cartoes";
import { cartaoEmUso, cartoesDoUsuario, comCartoes, renomearNoBanco } from "@/lib/servidor-cartoes";

// Cartões do usuário (User.cartoes). Regras em lib/cartoes.ts; aqui só a sessão, a trava da linha
// do usuário (comCartoes) e a gravação. Mudanças valem na hora (não esperam o "Salvar" do mês).

/** Todos os cartões (ativos e arquivados), em ordem alfabética. */
export async function GET() {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  return Response.json({ cartoes: listarCartoes(await cartoesDoUsuario(userId)) });
}

/** Cadastra um cartão: { nome, cor, limite?, fechamento?, vencimento? }. */
export async function POST(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");

  const r = await comCartoes(userId, async (tx, mapa) => {
    const criado = criarNoMapa(mapa, b);
    if ("erro" in criado) return criado;

    await tx.user.update({ where: { id: userId }, data: { cartoes: criado.mapa } });
    return criado;
  });

  return "erro" in r ? erro(r.erro, r.status) : Response.json({ success: true, cartao: r.cartao });
}

/** Edita um cartão: { nome, novoNome?, cor?, limite?, fechamento?, vencimento?, arquivado? }. */
export async function PATCH(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");

  try {
    const r = await comCartoes(userId, async (tx, mapa) => {
      const editado = editarNoMapa(mapa, b);
      if ("erro" in editado) return editado;

      // Renomear leva junto compras, parcelamentos e faturas pagas, na mesma transação
      if (editado.renomeado) await renomearNoBanco(tx, userId, editado.renomeado.de, editado.renomeado.para);

      await tx.user.update({ where: { id: userId }, data: { cartoes: editado.mapa } });
      return editado;
    });

    return "erro" in r ? erro(r.erro, r.status) : Response.json({ success: true, cartao: r.cartao });
  } catch (e) {
    // Já existe fatura paga com o nome novo no mesmo mês (sobra rara de outro aparelho): nada muda
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return erro("Não foi possível renomear agora. Tente outro nome.", 409);
    }
    throw e;
  }
}

/**
 * Exclui um cartão. Se alguma compra, parcelamento ou fatura paga usa ele, arquiva em vez de
 * excluir (o histórico continua). O nome vem no corpo JSON ({ nome }), nunca na URL: "&" e "+"
 * mudam o nome numa query string.
 */
export async function DELETE(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");

  const { nome } = b;

  const acao = await comCartoes(userId, async (tx, mapa) => {
    if (!nomeNoMapa(mapa, nome)) return null;

    const r = excluirDoMapa(mapa, nome, await cartaoEmUso(tx, userId, nome));
    await tx.user.update({ where: { id: userId }, data: { cartoes: r.mapa } });
    return r.acao;
  });

  return acao ? Response.json({ success: true, acao }) : erro("Cartão não encontrado.", 404);
}
