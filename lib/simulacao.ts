import { arredondar, calcularResumo, passouDoLimite, somar, type StatusLimite } from "@/lib/calculos";
import { numeroDaParcela, somarMes } from "@/lib/parcelas";
import {
  contasDoMes,
  parcelasDoMes,
  rendaDoMes,
  resumoDoMes,
  type ContaFixaMes,
  type MesSalvo,
  type ParcelamentoMes,
} from "@/lib/resumo-mes";

// Simulador de compras: "e se eu comprar isso?". Nada aqui é salvo.

/** Quantos meses a tela busca de uma vez (a compra + 1 mês de alívio cabem até 23x). */
export const MESES_SIMULACAO = 24;

/** Valor de cada parcela, igual ao que o formulário de compra parcelada grava. */
export const valorDaParcela = (total: number, n: number) => arredondar(total / n);

/** O mês como o painel o mostraria hoje, já separado nas partes do cálculo aberto. */
export interface BaseMes {
  mes: string;
  renda: number;
  /** contas fixas cadastradas que valem no mês */
  contasFixas: number;
  /** "outros gastos fixos" digitados no mês */
  outrosFixos: number;
  /** gastos variáveis digitados + compras lançadas no mês (a mesma soma do painel) */
  variaveis: number;
  /** parcelas de compras parceladas que já caem no mês */
  parcelas: number;
  /** igual a resumoDoMes(...).totalGastos */
  totalGastos: number;
  concluido: boolean;
  /** compras parceladas cuja última parcela é neste mês */
  parcelasQueAcabam: string[];
}

export interface DadosSimulacao {
  /** meses salvos (FinanceData), com os gastos lançados */
  meses: (MesSalvo & { concluido: boolean })[];
  parcelamentos: (ParcelamentoMes & { nome: string })[];
  contas: ContaFixaMes[];
  rendasFixas: ContaFixaMes[];
}

/**
 * Monta `quantidade` meses seguidos a partir de `inicio` com a mesma conta do painel.
 * Mês sem nada salvo repete os "outros gastos fixos" do último mês salvo antes dele
 * (como o app sugere ao abrir um mês novo) e não tem variáveis.
 */
export function basesDosMeses(dados: DadosSimulacao, inicio: string, quantidade: number): BaseMes[] {
  const salvos = [...dados.meses].sort((a, b) => a.mesReferencia.localeCompare(b.mesReferencia));
  const porMes = new Map(salvos.map((m) => [m.mesReferencia, m]));

  return Array.from({ length: quantidade }, (_, i) => {
    const mes = somarMes(inicio, i);
    const salvo = porMes.get(mes);
    const anterior = salvos.filter((m) => m.mesReferencia < mes).at(-1);

    const m: MesSalvo = salvo ?? {
      mesReferencia: mes,
      renda: 0,
      gastosFixos: anterior?.gastosFixos ?? 0,
      gastosVariaveis: 0,
      percentualInvestimento: 0,
      gastos: [],
    };

    const doMes = parcelasDoMes(dados.parcelamentos, mes);

    return {
      mes,
      renda: rendaDoMes(m, dados.rendasFixas),
      contasFixas: somar(contasDoMes(dados.contas, mes)),
      outrosFixos: m.gastosFixos,
      variaveis: arredondar(m.gastosVariaveis + somar(m.gastos)),
      parcelas: somar(doMes.map((p) => ({ valor: p.valorParcela }))),
      totalGastos: resumoDoMes(m, dados.parcelamentos, dados.contas, dados.rendasFixas).totalGastos,
      concluido: salvo?.concluido ?? false,
      parcelasQueAcabam: doMes.filter((p) => numeroDaParcela(p, mes) === p.totalParcelas).map((p) => p.nome),
    };
  });
}

export interface CompraSimulada {
  valorTotal: number;
  parcelas: number;
  /** mês da 1ª parcela ("AAAA-MM") */
  mesInicio: string;
  /** gasto do dia a dia previsto por mês (0 = não informado) */
  diaADia: number;
}

export interface MesSimulado extends BaseMes {
  parcelaNova: number;
  /** número da parcela da compra simulada neste mês (0 = a compra não cai nele) */
  numeroParcela: number;
  comprometido: number;
  sobra: number;
  /** % da renda comprometida; null quando o mês não tem renda */
  percentual: number | null;
  passaDoLimite: boolean;
  /** a mesma régua do medidor do painel: ok, perto do limite, acima ou sem renda */
  status: StatusLimite;
}

/** Status do limite com o comprometido simulado (reusa a conta do painel). */
const statusDoMes = (renda: number, comprometido: number) =>
  calcularResumo({
    renda,
    gastosFixos: comprometido,
    gastosVariaveis: 0,
    gastosDetalhados: 0,
    percentualInvestimento: 0,
    meta: 0,
  }).statusLimite;

/**
 * Aplica a compra simulada sobre as bases. Mostra da 1ª parcela até 1 mês depois da última
 * (o mês de alívio); `cortado` avisa que as bases acabaram antes disso.
 */
export function simularCompra(bases: BaseMes[], compra: CompraSimulada) {
  const n = compra.parcelas;
  const parcela = compra.valorTotal > 0 ? valorDaParcela(compra.valorTotal, n) : 0;
  const totalRegistrado = arredondar(parcela * n);

  const inicio = bases.findIndex((b) => b.mes === compra.mesInicio);
  const fim = inicio + n + 1;
  const trecho = inicio < 0 ? [] : bases.slice(inicio, fim);

  const meses: MesSimulado[] = trecho.map((b) => {
    const numeroParcela = numeroDaParcela({ mesInicio: compra.mesInicio, totalParcelas: n }, b.mes) ?? 0;
    const parcelaNova = numeroParcela ? parcela : 0;
    // o dia a dia não se soma ao variável do mês: vale o maior dos dois (como em lib/previsao.ts)
    const variavel = Math.max(b.variaveis, compra.diaADia);
    const comprometido = arredondar(b.totalGastos - b.variaveis + variavel + parcelaNova);

    return {
      ...b,
      parcelaNova,
      numeroParcela,
      comprometido,
      sobra: arredondar(b.renda - comprometido),
      percentual: b.renda > 0 ? (comprometido / b.renda) * 100 : null,
      passaDoLimite: passouDoLimite(b.renda, comprometido),
      status: statusDoMes(b.renda, comprometido),
    };
  });

  return { meses, parcela, totalRegistrado, cortado: inicio >= 0 && fim > bases.length };
}
