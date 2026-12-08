import { labelMes } from "@/lib/meses";
import { somarMes } from "@/lib/parcelas";

// Mês concluído é somente leitura. Mudanças que valem para vários meses (contas e rendas
// fixas, compras parceladas) não podem mexer em nenhum mês concluído. Aqui fica só a
// parte sem banco: quais meses uma mudança atinge e a mensagem para o usuário.

/** Faixa de meses "AAAA-MM", com as pontas incluídas. fim null = sem fim. */
export interface FaixaMeses {
  inicio: string;
  fim: string | null;
}

/** Meses concluídos dentro da faixa, em ordem. */
export function mesesConcluidosAfetados(concluidos: Iterable<string>, faixa: FaixaMeses) {
  return [...concluidos].filter((m) => m >= faixa.inicio && (faixa.fim === null || m <= faixa.fim)).sort();
}

/** Da 1ª à última parcela. */
export const faixaDaCompraParcelada = (p: { mesInicio: string; totalParcelas: number }): FaixaMeses => ({
  inicio: p.mesInicio,
  fim: somarMes(p.mesInicio, p.totalParcelas - 1),
});

/**
 * Criar, corrigir ou remover uma conta/renda fixa "deste mês em diante": atinge do mês
 * pedido (ou do início do item, se for depois) até o fim do item. Item novo (null) não tem fim.
 */
export const faixaDaMudancaDesteMes = (
  item: { mesInicio: string; mesFim: string | null } | null,
  mes: string
): FaixaMeses => ({
  inicio: item && item.mesInicio > mes ? item.mesInicio : mes,
  fim: item?.mesFim ?? null,
});

const MAX_LISTADOS = 3;

/** "Março de 2026 está concluído. Reabra Março de 2026 para alterar." */
export function mensagemMesesConcluidos(meses: string[]) {
  if (meses.length === 1) {
    const nome = labelMes(meses[0]);
    return `${nome} está concluído. Reabra ${nome} para alterar.`;
  }

  const nomes = meses.slice(0, MAX_LISTADOS).map(labelMes);
  const resto = meses.length - nomes.length;
  const lista =
    resto > 0
      ? `${nomes.join(", ")} e mais ${resto} ${resto === 1 ? "mês" : "meses"}`
      : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;

  return `Esta mudança afeta meses concluídos. Reabra ${lista} para alterar.`;
}
