// Acesso ao banco do limite de tentativas de login (regras em lib/tentativas-login.ts).

import { prisma } from "@/lib/prisma";
import {
  GUARDAR_FALHAS_MS,
  LIMITE_FALHAS_CONTA,
  LIMITE_FALHAS_IP,
  LIMITE_FALHAS_USUARIO,
  avaliarBloqueio,
  chaveIp,
  chaveUsuarioIp,
} from "@/lib/tentativas-login";

/**
 * Chaves contadas e o limite de cada uma:
 * - usuário+IP: 5 (o caso comum: alguém chutando senhas de um lugar);
 * - usuário em todos os IPs: 50 (ataque distribuído), ou 5 se não dá para saber o IP;
 * - IP em todos os usuários: 30.
 */
function limites(chave: string, ip: string | null): [string, number][] {
  if (!ip) return [[chave, LIMITE_FALHAS_USUARIO]];
  return [
    [chaveUsuarioIp(chave, ip), LIMITE_FALHAS_USUARIO],
    [chave, LIMITE_FALHAS_CONTA],
    [chaveIp(ip), LIMITE_FALHAS_IP],
  ];
}

/** Minutos que faltam para liberar o login (0 = liberado). */
export async function minutosDeBloqueio(chave: string, ip: string | null): Promise<number> {
  const agora = new Date();
  const lista = limites(chave, ip);

  const falhas = await prisma.tentativaLogin.findMany({
    where: {
      chave: { in: lista.map(([c]) => c) },
      criadoEm: { gte: new Date(agora.getTime() - GUARDAR_FALHAS_MS) },
    },
    select: { chave: true, criadoEm: true },
  });

  return Math.max(
    0,
    ...lista.map(
      ([c, limite]) =>
        avaliarBloqueio(
          falhas.filter((f) => f.chave === c).map((f) => f.criadoEm),
          agora,
          limite
        ).minutosRestantes
    )
  );
}

/** Grava uma falha (em cada chave contada) e aproveita para apagar as que já não importam. */
export async function registrarFalha(chave: string, ip: string | null) {
  const antigas = new Date(Date.now() - GUARDAR_FALHAS_MS);
  await prisma.$transaction([
    prisma.tentativaLogin.deleteMany({ where: { criadoEm: { lt: antigas } } }),
    prisma.tentativaLogin.createMany({ data: limites(chave, ip).map(([c]) => ({ chave: c })) }),
  ]);
}

/** Login certo (ou senha redefinida): esquece as falhas daquela conta, de todos os IPs. */
export async function limparFalhas(chave: string) {
  await prisma.tentativaLogin.deleteMany({
    where: { OR: [{ chave }, { chave: { startsWith: `${chave}|` } }] },
  });
}
