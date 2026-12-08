// Regras do limite de tentativas de login (funções puras; o acesso ao banco fica em lib/auth.ts).

import { normalizarEmail } from "@/lib/validacao";

/**
 * Falhas que bloqueiam o mesmo usuário vindo do mesmo IP. Por usuário+IP (e não só por
 * usuário) para que um estranho errando a senha de propósito não tranque o dono da conta,
 * que entra de outro IP.
 */
export const LIMITE_FALHAS_USUARIO = 5;
/** Teto da conta somando todos os IPs (ataque distribuído); alto para não trancar o dono à toa. */
export const LIMITE_FALHAS_CONTA = 50;
/** Teto mais folgado por IP (vários usuários atrás da mesma rede). */
export const LIMITE_FALHAS_IP = 30;
/** As falhas precisam acontecer dentro desta janela para contar juntas. */
export const JANELA_MS = 15 * 60_000;
/** Quanto tempo o login fica recusado depois de atingir o limite. */
export const BLOQUEIO_MS = 15 * 60_000;
/** Falhas mais antigas que isto não influenciam mais nada e podem ser apagadas. */
export const GUARDAR_FALHAS_MS = JANELA_MS + BLOQUEIO_MS;

const PREFIXO_ERRO = "MUITAS_TENTATIVAS:";

export type Bloqueio = { bloqueado: boolean; minutosRestantes: number };

/**
 * Bloqueado se houve `limite` falhas dentro de uma janela de 15 minutos; o bloqueio dura
 * 15 minutos a partir da falha que completou o limite.
 */
export function avaliarBloqueio(falhas: Date[], agora: Date, limite: number): Bloqueio {
  const tempos = falhas.map((f) => f.getTime()).sort((a, b) => a - b);
  let bloqueadoAte = 0;

  for (let i = limite - 1; i < tempos.length; i++) {
    if (tempos[i] - tempos[i - limite + 1] <= JANELA_MS) {
      bloqueadoAte = Math.max(bloqueadoAte, tempos[i] + BLOQUEIO_MS);
    }
  }

  const restante = bloqueadoAte - agora.getTime();
  return restante > 0
    ? { bloqueado: true, minutosRestantes: Math.ceil(restante / 60_000) }
    : { bloqueado: false, minutosRestantes: 0 };
}

export const mensagemBloqueio = (minutos: number) =>
  `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`;

/** Código lançado pelo authorize; o next-auth o devolve em `signIn(...).error`. */
export const erroBloqueio = (minutos: number) => `${PREFIXO_ERRO}${minutos}`;

/** Traduz o erro do signIn na mensagem de bloqueio, ou null se não for bloqueio. */
export function lerErroBloqueio(erro: string | null | undefined): string | null {
  if (!erro?.startsWith(PREFIXO_ERRO)) return null;
  const minutos = Number(erro.slice(PREFIXO_ERRO.length));
  return Number.isInteger(minutos) && minutos > 0 ? mensagemBloqueio(minutos) : null;
}

/** Chave das falhas de uma conta existente (cobre login por usuário e por e-mail). */
export const chaveUsuario = (id: number) => `usuario:${id}`;

/** Chave das falhas de um identificador que não pertence a nenhuma conta. */
export const chaveIdentificador = (identificador: string) =>
  `ident:${identificador.includes("@") ? normalizarEmail(identificador) : identificador.trim().toLowerCase()}`;

export const chaveIp = (ip: string) => `ip:${ip}`;

/** Chave das falhas de uma conta/identificador vindas de um IP. */
export const chaveUsuarioIp = (chave: string, ip: string) => `${chave}|${chaveIp(ip)}`;

type Cabecalhos = Record<string, string | string[] | undefined> | undefined;

/** IP do cliente. Na Vercel o x-forwarded-for é preenchido pela própria plataforma. */
export function ipDaRequisicao(cabecalhos: Cabecalhos): string | null {
  const ler = (nome: string) => {
    const v = cabecalhos?.[nome];
    return (Array.isArray(v) ? v[0] : v)?.split(",")[0]?.trim() || null;
  };
  return ler("x-forwarded-for") ?? ler("x-real-ip");
}
