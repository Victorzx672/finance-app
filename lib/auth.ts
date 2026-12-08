import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { limparFalhas, minutosDeBloqueio, registrarFalha } from "@/lib/servidor-login";
import {
  chaveIdentificador,
  chaveUsuario,
  erroBloqueio,
  ipDaRequisicao,
} from "@/lib/tentativas-login";
import { normalizarEmail } from "@/lib/validacao";

/**
 * Hash de uma senha aleatória descartada (mesmo custo 10 das contas). Quando o usuário não
 * existe, comparamos com ele para o login levar o mesmo tempo e não revelar quem tem conta.
 */
const HASH_FALSO = "$2b$10$eDj2McWwmK5PX/N6Lbebw.eP2ir.z2pvfE11atNnGCqPAfdnYKeb6";

/** Sinal interno para o next-auth apagar a sessão (senha trocada ou conta apagada). */
const SESSAO_INVALIDA = "SESSAO_INVALIDA";

export const authOptions: NextAuthOptions = {
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        identificador: {},
        senha: {},
      },
      async authorize(credentials, req) {
        const identificador = credentials?.identificador?.trim();

        if (!identificador || !credentials?.senha) return null;

        // Usuários não podem ter "@", então não há ambiguidade com e-mail.
        const user = await prisma.user.findFirst({
          where: identificador.includes("@")
            ? { email: normalizarEmail(identificador) }
            : { usuario: identificador },
          select: { id: true, usuario: true, senha: true, emailVerificado: true, sessaoVersao: true },
        });

        // Conta existente: a chave é o id (vale para login por usuário e por e-mail).
        // Sem conta: a chave é o texto digitado, bloqueado do mesmo jeito para não revelar nada.
        const chave = user ? chaveUsuario(user.id) : chaveIdentificador(identificador);
        const ip = ipDaRequisicao(req?.headers);

        const bloqueio = await minutosDeBloqueio(chave, ip);
        if (bloqueio > 0) throw new Error(erroBloqueio(bloqueio));

        const senhaCorreta = await bcrypt.compare(credentials.senha, user?.senha ?? HASH_FALSO);

        if (!user || !senhaCorreta) {
          await registrarFalha(chave, ip);
          // Se esta falha completou o limite, já avisa agora em vez de na próxima tentativa.
          const agora = await minutosDeBloqueio(chave, ip);
          if (agora > 0) throw new Error(erroBloqueio(agora));
          return null;
        }

        await limparFalhas(chave);

        // Só avisa depois de acertar a senha, para não revelar quem tem conta.
        if (!user.emailVerificado) throw new Error("EMAIL_NAO_VERIFICADO");

        return {
          id: String(user.id),
          name: user.usuario,
          sessaoVersao: user.sessaoVersao,
        };
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = Number(user.id);
        token.sessaoVersao = user.sessaoVersao ?? 0;
        return token;
      }

      // Roda em toda leitura da sessão (getServerSession e /api/auth/session).
      if (typeof token.id !== "number") return token;

      let atual: { sessaoVersao: number } | null;
      try {
        atual = await prisma.user.findUnique({
          where: { id: token.id },
          select: { sessaoVersao: true },
        });
      } catch (e) {
        // Banco fora do ar não deve deslogar ninguém; as rotas vão falhar de qualquer jeito.
        console.error("ERRO AO CONFERIR A SESSÃO:", e);
        return token;
      }

      // Tokens antigos (antes deste campo) contam como versão 0.
      // Lançar aqui faz o next-auth apagar o cookie e tratar como não logado.
      if (!atual || atual.sessaoVersao !== (token.sessaoVersao ?? 0)) {
        throw new Error(SESSAO_INVALIDA);
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user && typeof token.id === "number") {
        session.user.id = token.id;
      }
      return session;
    },
  },
  logger: {
    // Sessão derrubada por troca de senha é esperada; não precisa poluir o log com a pilha.
    error(codigo, metadados) {
      const erro = metadados instanceof Error ? metadados : (metadados as { error?: unknown })?.error;
      if (codigo === "JWT_SESSION_ERROR" && erro instanceof Error && erro.message === SESSAO_INVALIDA) {
        return;
      }
      console.error(`[next-auth][error][${codigo}]`, metadados);
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

/** Retorna o id do usuário autenticado ou null se não houver sessão (ou se ela foi derrubada). */
export async function getUserIdFromSession(): Promise<number | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}
