import { arredondar } from "@/lib/calculos";
import { ultimoDiaDoMes } from "@/lib/vencimentos";

/** A previsão só aparece depois de alguns dias de dados; antes disso o ritmo engana. */
export const DIAS_MINIMOS_PREVISAO = 3;

export interface EntradaPrevisao {
  /** mês em andamento ("AAAA-MM") */
  mes: string;
  /** dia do mês de hoje */
  diaAtual: number;
  renda: number;
  /** o que já é certo no mês: contas fixas, outros gastos fixos e parcelas */
  gastosCertos: number;
  /** estimativa de gastos variáveis do mês inteiro, digitada pelo usuário */
  estimativaVariaveis: number;
  /** compras lançadas até agora (cartão e avulsas, sem parcelas): é delas que sai o ritmo diário */
  compras: number;
  /** teto de gastos do mês (limite % da renda) */
  limite: number;
}

export interface Previsao {
  /** quanto o mês deve fechar, mantido o ritmo de agora */
  projetado: number;
  /** projetado em % da renda */
  percentual: number;
  passaDoLimite: boolean;
  /** dia do mês em que o limite deve estourar (só se passaDoLimite) */
  diaDoEstouro: number | null;
  /** quanto dá para gastar por dia, de agora até o fim do mês, sem passar do limite (0 = não dá mais) */
  porDiaParaSegurar: number;
}

/**
 * Projeta o fechamento do mês: o que é certo continua igual e o variável é o MAIOR entre a
 * estimativa do mês e a projeção pelo ritmo das compras lançadas. Não se soma os dois porque
 * costumam ser a mesma coisa (o usuário estima 1500 e vai lançando as compras que fazem parte
 * disso); somar contaria em dobro. Devolve null quando ainda não dá para estimar.
 */
export function preverMes(e: EntradaPrevisao): Previsao | null {
  if (e.renda <= 0 || e.diaAtual < DIAS_MINIMOS_PREVISAO) return null;
  if (e.estimativaVariaveis <= 0 && e.compras <= 0) return null;

  const diasNoMes = ultimoDiaDoMes(e.mes);
  const dia = Math.min(e.diaAtual, diasNoMes);
  const ritmo = e.compras / dia; // compras por dia até agora
  const variavel = Math.max(e.estimativaVariaveis, ritmo * diasNoMes);

  const projetado = arredondar(e.gastosCertos + variavel);
  const passaDoLimite = projetado > e.limite;

  // quanto ainda cabe de variável sem passar do limite (a estimativa precisa caber inteira)
  const tetoVariavel = e.limite - e.gastosCertos;
  const estimativaCabe = e.estimativaVariaveis <= tetoVariavel;

  let diaDoEstouro: number | null = null;

  if (passaDoLimite) {
    // Se a própria estimativa já não cabe, o mês está acima do limite desde já
    diaDoEstouro = estimativaCabe ? Math.min(diasNoMes, Math.max(dia, Math.ceil(tetoVariavel / ritmo))) : dia;
  }

  const diasRestantes = diasNoMes - dia;
  const folga = estimativaCabe ? tetoVariavel - e.compras : 0;

  return {
    projetado,
    percentual: (projetado / e.renda) * 100,
    passaDoLimite,
    diaDoEstouro,
    porDiaParaSegurar: diasRestantes > 0 && folga > 0 ? arredondar(folga / diasRestantes) : 0,
  };
}
