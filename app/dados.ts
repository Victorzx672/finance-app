import { agruparPorCategoria, somar } from "@/lib/calculos";
import type { CartaoSalvo } from "@/lib/cartoes";
import type { SaldoMes } from "@/lib/evolucao-guardado";
import type { MetaDinheiro } from "@/lib/metas";
import type { FonteRenda } from "./fontes-renda";
import type { Gasto } from "./ui";

// Leitura de dados da API, sem estado. Cada função devolve um valor padrão
// seguro se a requisição falhar (exceto buscarFinanca, que devolve null).

export interface HistoricoMes {
  id: number;
  mesReferencia: string;
  renda: number;
  saldo: number;
  totalGastos: number;
  /** o mês foi concluído (fica travado até ser reaberto) */
  concluido: boolean;
}

export interface FinancaDoMes {
  finance: {
    renda: number;
    gastosFixos: number;
    gastosVariaveis: number;
    percentualInvestimento: number;
    meta: number;
    /** quanto do "para investir" do mês já foi somado ao total guardado */
    investimentoGuardado: number;
    /** data em que o mês foi concluído (null = aberto) */
    concluidoEm: string | null;
  } | null;
  gastos: Gasto[];
  rendas: FonteRenda[];
  /** versão do mês no servidor (null = ainda não existe); vai junto ao salvar */
  versao: string | null;
}

interface ParcelaApi {
  id: string;
  parcelamentoId: number;
  nome: string;
  valor: number;
  cartao: string | null;
  categoria: string | null;
  pessoa: string | null;
  numero: number;
  total: number;
}

/** Devolve null se a leitura falhar (para o salvamento não gravar zeros por cima). */
export async function buscarFinanca(mes: string): Promise<FinancaDoMes | null> {
  try {
    // sem cache: depois de um conflito com outro aparelho, a releitura precisa vir do servidor
    const res = await fetch(`/api/finance?mes=${mes}`, { cache: "no-store" });
    if (!res.ok) return null;

    const data = await res.json();

    return {
      finance: data.finance ?? null,
      gastos: data.gastos ?? [],
      rendas: (data.rendas ?? []).map((r: FonteRenda) => ({ id: r.id, nome: r.nome, valor: r.valor })),
      versao: typeof data.versao === "string" ? data.versao : null,
    };
  } catch {
    return null;
  }
}

export async function buscarHistorico(): Promise<HistoricoMes[]> {
  try {
    const res = await fetch("/api/finance/history");
    if (!res.ok) return [];

    const data = await res.json();
    return data.historico ?? [];
  } catch {
    return [];
  }
}

export async function buscarParcelas(mes: string): Promise<Gasto[]> {
  try {
    const res = await fetch(`/api/parcelamentos?mes=${mes}`);
    if (!res.ok) return [];

    const data = await res.json();

    return (data.parcelas ?? []).map((p: ParcelaApi) => ({
      id: p.id,
      nome: p.nome,
      valor: p.valor,
      cartao: p.cartao,
      categoria: p.categoria,
      pessoa: p.pessoa,
      parcela: { numero: p.numero, total: p.total, parcelamentoId: p.parcelamentoId },
    }));
  } catch {
    return [];
  }
}

// ─── Contas fixas, metas, preferências e comparativo ──────────────────────────

export interface ContaFixaItem {
  id: number;
  nome: string;
  valor: number;
  /** dia do vencimento (1 a 31) */
  dia: number;
  categoria: string | null;
  mesInicio: string;
}

/** Contas fixas que valem no mês + as chaves já pagas ("conta:3", "fatura:Nubank"). */
export async function buscarContas(mes: string): Promise<{ contas: ContaFixaItem[]; pagos: string[] }> {
  try {
    const res = await fetch(`/api/contas-fixas?mes=${mes}`);
    if (!res.ok) return { contas: [], pagos: [] };

    const data = await res.json();
    return { contas: data.contas ?? [], pagos: data.pagos ?? [] };
  } catch {
    return { contas: [], pagos: [] };
  }
}

export interface RendaFixaItem {
  id: number;
  nome: string;
  valor: number;
  mesInicio: string;
}

/** Rendas fixas (que se repetem todo mês) que valem no mês. */
export async function buscarRendasFixas(mes: string): Promise<RendaFixaItem[]> {
  try {
    const res = await fetch(`/api/rendas-fixas?mes=${mes}`);
    if (!res.ok) return [];

    const data = await res.json();
    return data.rendas ?? [];
  } catch {
    return [];
  }
}

export interface Guardado {
  /** dinheiro guardado que não está em nenhuma meta */
  geral: number;
  /** total guardado ao fim de cada mês (para o gráfico de evolução) */
  saldos: SaldoMes[];
}

export async function buscarGuardado(): Promise<Guardado> {
  try {
    const res = await fetch("/api/guardado");
    if (!res.ok) return { geral: 0, saldos: [] };

    const data = await res.json();
    return { geral: data.guardadoGeral ?? 0, saldos: data.saldos ?? [] };
  } catch {
    return { geral: 0, saldos: [] };
  }
}

export async function buscarMetas(): Promise<MetaDinheiro[]> {
  try {
    const res = await fetch("/api/metas");
    if (!res.ok) return [];

    const data = await res.json();
    return data.metas ?? [];
  } catch {
    return [];
  }
}

export interface Preferencias {
  alertaEmail: boolean;
  lembreteEmail: boolean;
  /** quem divide as contas e os gastos; vazio = sem "quem gastou" */
  pessoas: string[];
  orcamentos: Record<string, number>;
}

export const PREFERENCIAS_PADRAO: Preferencias = {
  alertaEmail: true,
  lembreteEmail: true,
  pessoas: [],
  orcamentos: {},
};

export async function buscarPreferencias(): Promise<Preferencias> {
  try {
    const res = await fetch("/api/preferencias");
    if (!res.ok) return PREFERENCIAS_PADRAO;

    // só os campos conhecidos: os cartões vêm de buscarCartoes e nunca voltam pelo PUT
    const d = await res.json();
    return {
      alertaEmail: d.alertaEmail ?? PREFERENCIAS_PADRAO.alertaEmail,
      lembreteEmail: d.lembreteEmail ?? PREFERENCIAS_PADRAO.lembreteEmail,
      pessoas: d.pessoas ?? [],
      orcamentos: d.orcamentos ?? {},
    };
  } catch {
    return PREFERENCIAS_PADRAO;
  }
}

/** Cartões do usuário (ativos e arquivados), em ordem alfabética. [] se falhar. */
export async function buscarCartoes(): Promise<CartaoSalvo[]> {
  try {
    const res = await fetch("/api/cartoes", { cache: "no-store" });
    if (!res.ok) return [];

    const data = await res.json();
    return Array.isArray(data.cartoes) ? data.cartoes : [];
  } catch {
    return [];
  }
}

export interface GastosDoMes {
  total: number;
  linhas: { nome: string; valor: number }[];
}

/** Total e categorias de um mês (para comparar com o atual). Null se o mês não tem dados. */
export async function buscarGastosDoMes(mes: string): Promise<GastosDoMes | null> {
  const [financa, parcelas, { contas }] = await Promise.all([
    buscarFinanca(mes),
    buscarParcelas(mes),
    buscarContas(mes),
  ]);

  if (!financa?.finance) return null;

  const itens = [...financa.gastos, ...parcelas, ...contas];
  const fixos = financa.finance.gastosFixos;
  const variaveis = financa.finance.gastosVariaveis;

  return {
    total: somar([{ valor: fixos }, { valor: variaveis }, ...itens]),
    linhas: agruparPorCategoria(itens, fixos, variaveis),
  };
}
