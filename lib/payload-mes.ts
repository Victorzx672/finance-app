// O que é enviado ao servidor ao salvar um mês. Também serve para saber se há
// alterações não salvas: compara-se o conteúdo atual com o do último salvamento.

export interface RendaDoMes {
  nome: string;
  valor: number;
}

export interface GastoDoMes {
  nome: string;
  valor: number;
  cartao?: string | null;
  categoria?: string | null;
  pessoa?: string | null;
  dia?: number | null;
}

export interface DadosDoMes {
  mes: string;
  rendas: RendaDoMes[];
  gastosFixos: number;
  gastosVariaveis: number;
  percentualInvestimento: number;
  gastos: GastoDoMes[];
}

/**
 * Normaliza os dados do mês. Linhas de renda em branco ficam de fora, renda sem
 * nome vira "Renda" e campos opcionais ausentes viram null, para que o mesmo
 * conteúdo gere sempre o mesmo resultado (ids e campos extras não contam).
 */
export function montarPayloadMes(d: DadosDoMes) {
  return {
    mes: d.mes,
    rendas: d.rendas
      .filter((r) => r.valor > 0)
      .map((r) => ({ nome: r.nome.trim() || "Renda", valor: r.valor })),
    gastosFixos: d.gastosFixos,
    gastosVariaveis: d.gastosVariaveis,
    percentualInvestimento: d.percentualInvestimento,
    gastos: d.gastos.map((g) => ({
      nome: g.nome,
      valor: g.valor,
      cartao: g.cartao ?? null,
      categoria: g.categoria ?? null,
      pessoa: g.pessoa ?? null,
      dia: g.dia ?? null,
    })),
  };
}

export const serializarMes = (d: DadosDoMes) => JSON.stringify(montarPayloadMes(d));

// ─── Versão do mês ────────────────────────────────────────────────────────────
// Com o app aberto em dois aparelhos, salvar num apagaria o que foi salvo no outro (o
// salvamento substitui o mês inteiro). A tela guarda a versão que leu (a data da última
// gravação do mês) e manda junto ao salvar; se o mês mudou desde então, o servidor recusa.

/** Versão do mês: a data da última gravação em texto ISO, ou null se o mês ainda não existe. */
export const versaoDoMes = (atualizadoEm: Date | null | undefined) => atualizadoEm?.toISOString() ?? null;

/** A versão enviada pela tela é a mesma do banco? (null dos dois lados = primeiro salvamento) */
export const versaoConfere = (enviada: unknown, atualizadoEm: Date | null | undefined) =>
  (enviada === null || typeof enviada === "string") && enviada === versaoDoMes(atualizadoEm);
