import { arredondar, somar, TAXA_MENSAL } from "@/lib/calculos";
import { somarMes } from "@/lib/parcelas";
import { contasDoMes, parcelasDoMes, type ContaFixaMes, type ParcelamentoMes } from "@/lib/resumo-mes";

// Previsão de sobra e guardado para os próximos meses. É estimativa: nada é salvo.

/** Quantos meses salvos entram na média do dia a dia. */
export const MESES_MEDIA_DIA_A_DIA = 3;

/** Média de variáveis + compras lançadas dos últimos meses salvos até `ate` (inclusive). */
export function diaADiaMedio(
  meses: { mesReferencia: string; gastosVariaveis: number; gastos: { valor: number }[] }[],
  ate: string
) {
  const ultimos = meses
    .filter((m) => m.mesReferencia <= ate)
    .sort((a, b) => a.mesReferencia.localeCompare(b.mesReferencia))
    .slice(-MESES_MEDIA_DIA_A_DIA);
  if (ultimos.length === 0) return 0;
  return arredondar(ultimos.reduce((acc, m) => acc + m.gastosVariaveis + somar(m.gastos), 0) / ultimos.length);
}

export interface EntradaPrevisao {
  rendasFixas: ContaFixaMes[];
  contas: ContaFixaMes[];
  parcelamentos: ParcelamentoMes[];
  inicio: string;
  meses: number;
  diaADia: number;
  /** % da sobra positiva que vai para o guardado */
  percentual: number;
  guardadoHoje: number;
  taxa?: number;
}

export interface MesPrevisto {
  mes: string;
  renda: number;
  contasFixas: number;
  parcelas: number;
  diaADia: number;
  sobra: number;
  aporte: number;
  /** guardado no fim do mês: o anterior rendendo + o aporte */
  guardado: number;
}

export function preverFuturo(e: EntradaPrevisao): MesPrevisto[] {
  const taxa = e.taxa ?? TAXA_MENSAL;
  let guardado = e.guardadoHoje;

  return Array.from({ length: e.meses }, (_, i) => {
    const mes = somarMes(e.inicio, i);
    const renda = somar(contasDoMes(e.rendasFixas, mes));
    const contasFixas = somar(contasDoMes(e.contas, mes));
    const parcelas = somar(parcelasDoMes(e.parcelamentos, mes).map((p) => ({ valor: p.valorParcela })));
    const sobra = arredondar(renda - contasFixas - parcelas - e.diaADia);
    const aporte = arredondar((Math.max(0, sobra) * e.percentual) / 100);
    guardado = arredondar(guardado * (1 + taxa) + aporte);

    return { mes, renda, contasFixas, parcelas, diaADia: e.diaADia, sobra, aporte, guardado };
  });
}

export interface PrevisaoMeta {
  id: number;
  nome: string;
  alvo: number;
  /** mês em que o guardado total previsto cobre esta meta (e as cadastradas antes); null = não chega */
  mes: string | null;
  jaAtingida: boolean;
}

/**
 * Regra simples: as metas entram na ordem de cadastro; cada uma é atingida no 1º mês em que
 * o guardado total previsto cobre o alvo dela somado aos alvos das anteriores.
 */
export function mesQueAtingeMetas(
  serie: { mes: string; guardado: number }[],
  metas: { id: number; nome: string; alvo: number; guardado: number }[]
): PrevisaoMeta[] {
  let acumulado = 0;
  return [...metas]
    .sort((a, b) => a.id - b.id)
    .map((m) => {
      acumulado += m.alvo;
      const jaAtingida = m.guardado >= m.alvo;
      const mes = jaAtingida ? null : (serie.find((s) => s.guardado >= acumulado)?.mes ?? null);
      return { id: m.id, nome: m.nome, alvo: m.alvo, mes, jaAtingida };
    });
}
