// Pequenos auxiliares das rotas da API.

import { createHash, timingSafeEqual } from "crypto";

export const erro = (mensagem: string, status = 400) =>
  Response.json({ error: mensagem }, { status });

export const naoAutorizado = () => erro("Não autorizado", 401);

export async function lerJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const corpo = await req.json();
    return corpo && typeof corpo === "object" && !Array.isArray(corpo) ? corpo : null;
  } catch {
    return null;
  }
}

export const inteiroEntre = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export const textoValido = (v: unknown, max = 80): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** Valor em reais maior que zero. */
export const valorPositivo = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e9;

/** Valor em reais, zero ou mais. */
export const valorNaoNegativo = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e12;

/** Maior id que cabe na coluna INT do banco; acima disso o Prisma lança erro (virava 500). */
const MAIOR_ID = 2_147_483_647;

/**
 * Id que chega como texto (ex.: `?id=` da URL): só dígitos, sem zero à esquerda, de 1 até o
 * maior INT do banco. Devolve o número ou null (a rota responde 400).
 */
export function idValido(v: unknown): number | null {
  if (typeof v !== "string" || !/^[1-9]\d{0,9}$/.test(v)) return null;
  const id = Number(v);
  return id <= MAIOR_ID ? id : null;
}

const sha256 = (texto: string) => createHash("sha256").update(texto).digest();

/**
 * Compara um segredo recebido (ex.: cabeçalho do cron) sem revelar, pelo tempo de resposta,
 * quantos caracteres batem. Compara os hashes, que têm sempre o mesmo tamanho: assim textos de
 * tamanhos diferentes dão false em vez do erro do timingSafeEqual.
 */
export const segredoIgual = (recebido: string | null | undefined, esperado: string) =>
  timingSafeEqual(sha256(recebido ?? ""), sha256(esperado));
