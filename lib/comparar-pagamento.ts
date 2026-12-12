import { arredondar, TAXA_MENSAL } from "@/lib/calculos";
import { labelCurto } from "@/lib/meses";
import type { MesSimulado } from "@/lib/simulacao";

// À vista × parcelado: quanto as parcelas valem hoje, se o dinheiro rendesse enquanto isso.

/** Valor de hoje das parcelas, com a 1ª no mês da compra (sem desconto). */
export function valorPresenteParcelas(parcela: number, parcelas: number, taxa = TAXA_MENSAL) {
  let total = 0;
  for (let k = 0; k < parcelas; k++) total += parcela / (1 + taxa) ** k;
  return total;
}

/**
 * Juros ao mês embutidos no parcelado (a taxa que faz as parcelas valerem o preço à vista),
 * por bisseção. null quando o parcelado não custa mais que o à vista.
 */
export function jurosImplicitos(aVista: number, parcela: number, parcelas: number): number | null {
  if (aVista <= 0 || parcela <= 0 || parcelas < 2 || parcela * parcelas <= aVista) return null;
  // a 1ª parcela (paga na hora) já passa do à vista: nenhuma taxa fecha a conta
  if (parcela >= aVista) return null;

  let baixo = 0;
  let alto = 1;
  // com taxa maior, as parcelas valem menos hoje
  while (valorPresenteParcelas(parcela, parcelas, alto) > aVista) alto *= 2;
  for (let i = 0; i < 100; i++) {
    const meio = (baixo + alto) / 2;
    if (valorPresenteParcelas(parcela, parcelas, meio) > aVista) baixo = meio;
    else alto = meio;
  }
  return (baixo + alto) / 2;
}

export interface Comparacao {
  valorPresente: number;
  totalParcelado: number;
  maisBarato: "avista" | "parcelado" | "empate";
  /** quanto a opção mais barata economiza, em R$ de hoje */
  diferenca: number;
  /** juros ao mês do parcelado (0,035 = 3,5%); null se não cobra juros */
  juros: number | null;
}

export function compararPagamento(e: { aVista: number; parcela: number; parcelas: number; taxa?: number }): Comparacao {
  const valorPresente = arredondar(valorPresenteParcelas(e.parcela, e.parcelas, e.taxa ?? TAXA_MENSAL));
  const saldo = arredondar(e.aVista - valorPresente);

  return {
    valorPresente,
    totalParcelado: arredondar(e.parcela * e.parcelas),
    maisBarato: saldo > 0 ? "parcelado" : saldo < 0 ? "avista" : "empate",
    diferenca: Math.abs(saldo),
    juros: jurosImplicitos(e.aVista, e.parcela, e.parcelas),
  };
}

/** Primeiro mês com a compra que passa do limite ou deixa a sobra negativa (null = cabe). */
export const mesApertado = (meses: MesSimulado[]) =>
  meses.find((m) => m.numeroParcela > 0 && (m.passaDoLimite || m.sobra < 0))?.mes ?? null;

const reais = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const NOME = { avista: "à vista", parcelado: "parcelado" } as const;
const maiuscula = (t: string) => t[0].toUpperCase() + t.slice(1);

/**
 * O veredito em uma frase: qual sai mais barato e, se ele não cabe no orçamento
 * (passa do limite ou deixa sobra negativa), se a outra opção cabe.
 */
export function vereditoPagamento(c: Comparacao, apertoAvista: string | null, apertoParcelado: string | null) {
  if (c.maisBarato === "empate") {
    return { vencedor: "empate" as const, texto: "Tanto faz: as duas opções custam o mesmo hoje.", alerta: false };
  }

  const outro = c.maisBarato === "avista" ? "parcelado" : "avista";
  const aperto = { avista: apertoAvista, parcelado: apertoParcelado };
  let texto = `${maiuscula(NOME[c.maisBarato])} é ${reais(c.diferenca)} mais barato`;

  if (aperto[c.maisBarato] && !aperto[outro]) {
    texto += `, mas passa do limite em ${labelCurto(aperto[c.maisBarato]!)}; ${NOME[outro]} cabe.`;
  } else if (apertoAvista && apertoParcelado) {
    texto += `, mas as duas opções passam do limite (à vista em ${labelCurto(apertoAvista)}, parcelado em ${labelCurto(apertoParcelado)}).`;
  } else {
    texto += ".";
  }

  return { vencedor: c.maisBarato, texto, alerta: !!aperto[c.maisBarato] };
}
