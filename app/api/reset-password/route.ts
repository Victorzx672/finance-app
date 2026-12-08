import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { chaveUsuario } from "@/lib/tentativas-login";
import { consumirToken } from "@/lib/tokens";
import { SENHA_MIN, senhaValida } from "@/lib/validacao";

export async function POST(req: Request) {
  try {
    const { token, senha } = await req.json();

    if (!senhaValida(senha)) {
      return Response.json(
        { error: `A senha deve ter pelo menos ${SENHA_MIN} caracteres.` },
        { status: 400 }
      );
    }

    const userId = await consumirToken(typeof token === "string" ? token : "", "RECUPERACAO");

    if (!userId) {
      return Response.json(
        { error: "Link inválido ou expirado. Peça um novo." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          senha: await bcrypt.hash(senha, 10),
          // Derruba as sessões abertas com a senha antiga (ver callback jwt em lib/auth.ts).
          sessaoVersao: { increment: 1 },
          // Quem recebeu o e-mail e abriu o link provou que o e-mail é seu.
          ...(user && !user.emailVerificado && { emailVerificado: new Date() }),
        },
      }),
      prisma.tokenEmail.deleteMany({ where: { userId } }),
      // Quem provou ser dono do e-mail pode entrar logo, sem esperar o bloqueio por tentativas.
      prisma.tentativaLogin.deleteMany({
        where: { OR: [{ chave: chaveUsuario(userId) }, { chave: { startsWith: `${chaveUsuario(userId)}|` } }] },
      }),
    ]);

    return Response.json({ success: true });
  } catch (e) {
    console.error("ERRO AO REDEFINIR SENHA:", e);
    return Response.json({ error: "Erro ao redefinir a senha" }, { status: 500 });
  }
}
