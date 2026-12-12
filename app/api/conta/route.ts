import bcrypt from "bcryptjs";
import { getUserIdFromSession } from "@/lib/auth";
import { erro, lerJson, naoAutorizado } from "@/lib/api";
import { chavesDoUsuario, confirmacaoExcluirValida } from "@/lib/excluir-conta";
import { prisma } from "@/lib/prisma";
import { minutosDeBloqueio, registrarFalha } from "@/lib/servidor-login";
import { chaveUsuario, ipDaRequisicao, mensagemBloqueio } from "@/lib/tentativas-login";

/**
 * Exclui a conta de quem está logado, para sempre. Pede a senha atual (com o mesmo limite de
 * tentativas do login) e a palavra EXCLUIR. Os dados ligados ao usuário saem em cascata; os
 * registros de limite (só ligados pela chave) são apagados aqui. A sessão deixa de valer
 * porque o usuário some (veja o callback jwt em lib/auth.ts); a tela chama signOut em seguida.
 */
export async function DELETE(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const b = await lerJson(req);
  if (!b) return erro("JSON inválido");
  if (!confirmacaoExcluirValida(b.confirmacao)) return erro("Digite EXCLUIR para confirmar.");
  if (typeof b.senha !== "string" || !b.senha) return erro("Informe sua senha atual.");

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { senha: true } });
  if (!user) return naoAutorizado();

  const chave = chaveUsuario(userId);
  const ip = ipDaRequisicao(Object.fromEntries(req.headers));

  const bloqueio = await minutosDeBloqueio(chave, ip);
  if (bloqueio > 0) return erro(mensagemBloqueio(bloqueio), 429);

  if (!(await bcrypt.compare(b.senha, user.senha))) {
    await registrarFalha(chave, ip);
    const agora = await minutosDeBloqueio(chave, ip);
    return erro(agora > 0 ? mensagemBloqueio(agora) : "Senha incorreta.", agora > 0 ? 429 : 403);
  }

  const { iguais, prefixos } = chavesDoUsuario(userId);
  const daConta = { OR: [{ chave: { in: iguais } }, ...prefixos.map((p) => ({ chave: { startsWith: p } }))] };

  await prisma.$transaction([
    prisma.tentativaLogin.deleteMany({ where: daConta }),
    prisma.registroEnvio.deleteMany({ where: daConta }),
    prisma.user.delete({ where: { id: userId } }),
  ]);

  return Response.json({ success: true });
}
