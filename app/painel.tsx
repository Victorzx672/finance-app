"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  LIMITE_GASTOS_PERCENT,
  agruparPorCategoria,
  calcularResumo,
  passouDoLimite,
  somar,
} from "@/lib/calculos";
import { MAX_CARTOES, cartaoPadrao, cartoesAtivos, proximaCor, type CartaoSalvo } from "@/lib/cartoes";
import { serieGuardado, type SaldoMes } from "@/lib/evolucao-guardado";
import { faturasDoMes } from "@/lib/fatura-cartao";
import {
  mesAnteriorAberto,
  mesEmAndamento,
  pendenciasDoFechamento,
  quantasPendencias,
  situacaoDoMes,
} from "@/lib/fechamento";
import { FILTRO_VAZIO, type FiltroGastos } from "@/lib/filtro";
import { gastosPorPessoa } from "@/lib/pessoas";
import { anoDe, chaveMes, faixaDeAnos, labelCurto, labelMes } from "@/lib/meses";
import { gerarDicas } from "@/lib/dicas";
import { hojeEmBrasilia } from "@/lib/lembretes";
import { passosParaGuardar } from "@/lib/investimentos";
import {
  MESES_RESERVA_IDEAL,
  faltaParaMeta,
  mesesDeReserva,
  metaPrincipal,
  progressoMeta,
  totalGuardado,
  type MetaDinheiro,
} from "@/lib/metas";
import { somarMes } from "@/lib/parcelas";
import { serializarMes, type DadosDoMes } from "@/lib/payload-mes";
import { preverMes } from "@/lib/previsao";
import { diasAteVencimento, pedeAtencao, situacaoConta, ultimoDiaDoMes } from "@/lib/vencimentos";
import { reduzMovimento } from "./animacao";
import { JanelaAtalhos, digitando } from "./atalhos";
import { AvisoLimite } from "./aviso-limite";
import { PrevisaoMes } from "./previsao-mes";
import { AvisoVencimentos, type ItemVencimento } from "./aviso-vencimentos";
import { CartaoInfo } from "./cartao-info";
import { PainelComparacao } from "./comparacao";
import { PainelContasFixas, type EdicaoConta } from "./contas-fixas";
import {
  PREFERENCIAS_PADRAO,
  buscarCartoes,
  buscarContas,
  buscarFinanca,
  buscarGastosDoMes,
  buscarGuardado,
  buscarHistorico,
  buscarMetas,
  buscarParcelas,
  buscarPreferencias,
  buscarRendasFixas,
  type ContaFixaItem,
  type FinancaDoMes,
  type GastosDoMes,
  type HistoricoMes,
  type Preferencias,
  type RendaFixaItem,
} from "./dados";
import { FontesRenda, novaFonte, type FonteRenda } from "./fontes-renda";
import { FormCartao, type DadosFormCartao } from "./form-cartao";
import { GestaoCartoes } from "./gestao-cartoes";
import { PainelCategorias, PainelEvolucao, PainelEvolucaoGuardado, PainelPessoas, PainelProjecao } from "./graficos";
import { PainelDicas } from "./dicas";
import { AvisoMesAberto, JanelaFechamento, StatusMes, nomeDoMes } from "./fechar-mes";
import { AcaoGuardar, CartaoGuardado } from "./guardado";
import {
  IconeAlerta,
  IconeAlvo,
  IconeCalculadora,
  IconeCalendario,
  IconeCarteira,
  IconeCheck,
  IconeLua,
  IconeMais,
  IconeOlho,
  IconeRelogio,
  IconeSol,
  IconeTendencia,
  IconeX,
} from "./icones";
import { ImportarFatura, type ItemImportado } from "./importar-fatura";
import { Kpi } from "./kpi";
import { Lancamentos } from "./lancamentos";
import { ListaGastos, type EdicaoGasto } from "./lista-gastos";
import { CartaoLimite } from "./medidor";
import { MiniCartao } from "./mini-cartao";
import { Modal, useConfirmacao } from "./modal";
import { PainelMetas, type DadosMeta } from "./metas";
import { ABAS, BarraInferior, BarraLateral, Marca, MenuUsuario, type Aba } from "./navegacao";
import { NovoGasto, type NovoGastoDados } from "./novo-gasto";
import { PainelPreferencias } from "./preferencias";
import { RendasFixas, type EdicaoRendaFixa } from "./rendas-fixas";
import { PainelAno } from "./resumo-ano";
import { SeletorCartoes } from "./seletor-cartoes";
import { SeletorMes } from "./seletor-mes";
import { Simulador } from "./simulador";
import { InputField, Vazio, fmt, numero, type Gasto } from "./ui";

/** De quanto em quanto tempo o app confere se o dia virou (o PWA pode ficar dias aberto). */
const CONFERIR_DIA_MS = 60_000;

/**
 * "Hoje" no horário de Brasília (o mesmo do lembrete por e-mail), atualizado quando o app
 * volta para a frente e a cada minuto. Só muda o estado quando o dia muda.
 */
function useHoje() {
  const [hoje, setHoje] = useState(() => hojeEmBrasilia());

  useEffect(() => {
    const conferir = () => {
      const agora = hojeEmBrasilia();
      setHoje((atual) => (atual.getTime() === agora.getTime() ? atual : agora));
    };

    const aoVoltar = () => {
      if (document.visibilityState === "visible") conferir();
    };

    const timer = window.setInterval(conferir, CONFERIR_DIA_MS);
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", conferir);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", conferir);
    };
  }, []);

  return hoje;
}

/** Atalhos de porcentagem a investir. */
const PERCENTUAIS_RAPIDOS = [10, 20, 30, 50];

const SUBTITULO_ABA: Record<Exclude<Aba, "mes">, string> = {
  metas: "Quanto você já guardou e o que falta para cada objetivo.",
  ano: "Como foi o ano, mês a mês.",
  dicas: "Onde dá para gastar menos e como guardar com segurança.",
  prefs: "Avisos, pessoas, orçamentos e cartões.",
  simular: "Veja quanto uma compra comprometeria da sua renda, mês a mês.",
};

const saudacao = () => {
  const h = new Date().getHours();
  return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

const lerArmazenado = (chave: string) => {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
};

const gravarArmazenado = (chave: string, valor: string) => {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // sem armazenamento (modo privado): a preferência só vale nesta sessão
  }
};

function BotaoTopo({
  titulo,
  onClick,
  ativo,
  classe = "",
  children,
}: {
  titulo: string;
  onClick: () => void;
  ativo?: boolean;
  classe?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      className={`btn-topo ${ativo ? "btn-topo--ativo" : ""} ${classe}`}
      title={titulo}
      aria-label={titulo}
      aria-pressed={ativo}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function Painel({ nomeUsuario, onSair }: { nomeUsuario?: string | null; onSair: () => void }) {
  const hoje = useHoje();
  const mesAtual = chaveMes(hoje);
  const anoAtual = hoje.getFullYear();
  const diaHoje = hoje.getDate();

  // Dados do mês
  const [rendas, setRendas] = useState<FonteRenda[]>([]); // rendas extras, só deste mês
  const [rendasFixas, setRendasFixas] = useState<RendaFixaItem[]>([]); // se repetem todo mês
  const [gastosFixos, setGastosFixos] = useState(0);
  const [gastosVariaveis, setGastosVariaveis] = useState(0);
  const [percentualInvestimento, setPercentualInvestimento] = useState(0);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [parcelas, setParcelas] = useState<Gasto[]>([]);
  const [contas, setContas] = useState<ContaFixaItem[]>([]);
  const [pagos, setPagos] = useState<string[]>([]);
  const [mesSelecionado, setMesSelecionado] = useState(mesAtual);
  const [mesCarregado, setMesCarregado] = useState<string | null>(null);
  // Conteúdo do mês como estava no último salvamento (ou ao abrir). Diferente do
  // conteúdo atual = há alterações não salvas.
  const [salvoJson, setSalvoJson] = useState<string | null>(null);
  // Ação adiada porque há alterações não salvas (sair, trocar de mês...)
  const [pendente, setPendente] = useState<{ rotulo: string; acao: () => void } | null>(null);
  // Data em que o mês aberto na tela foi concluído (null = aberto). Concluído fica travado até reabrir.
  const [concluidoEm, setConcluidoEm] = useState<string | null>(null);
  // Versão do mês lida do servidor (veja versaoDoMes); vai junto ao salvar para não apagar
  // o que outro aparelho salvou nesse meio tempo. null = o mês ainda não existe no servidor.
  const [versao, setVersao] = useState<string | null>(null);
  // Muda para forçar a releitura do mês (depois de um conflito com outro aparelho)
  const [recarga, setRecarga] = useState(0);
  // Último "mês de hoje" visto: quando o mês vira com o app aberto, a tela acompanha
  const [mesHojeVisto, setMesHojeVisto] = useState(mesAtual);

  // Dados gerais
  const [historico, setHistorico] = useState<HistoricoMes[]>([]);
  const [metas, setMetas] = useState<MetaDinheiro[]>([]);
  const [guardadoGeral, setGuardadoGeral] = useState(0);
  const [saldos, setSaldos] = useState<SaldoMes[]>([]);
  const [investGuardado, setInvestGuardado] = useState(0); // do "para investir" deste mês, quanto já foi guardado
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_PADRAO);
  const [prefsCarregadas, setPrefsCarregadas] = useState(false);
  // Cartões (ativos e arquivados). null = ainda carregando
  const [cartoes, setCartoes] = useState<CartaoSalvo[] | null>(null);
  // cartão escolhido na aba Cartões (null = o padrão) e o último em que se lançou algo
  const [cartaoAba, setCartaoAba] = useState<string | null>(null);
  const [ultimoCartao, setUltimoCartao] = useState(() => lerArmazenado("fluxopay-ultimo-cartao"));
  // atalhos de uma tecla (desligáveis, WCAG 2.1.4); vale por aparelho
  const [atalhosLigados, setAtalhosLigados] = useState(() => lerArmazenado("fluxopay-atalhos") !== "desligados");
  const mudarAtalhos = (ligados: boolean) => {
    setAtalhosLigados(ligados);
    gravarArmazenado("fluxopay-atalhos", ligados ? "ligados" : "desligados");
  };
  // janela de cadastrar (cartao null) ou editar um cartão
  const [formCartao, setFormCartao] = useState<{ cartao: CartaoSalvo | null } | null>(null);

  // Tela
  const [aba, setAba] = useState<Aba>("mes");
  const [filtro, setFiltro] = useState<FiltroGastos>(FILTRO_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ id: number; tipo: "ok" | "error"; texto: string } | null>(null);
  const [anterior, setAnterior] = useState<{ mes: string; dados: FinancaDoMes } | null>(null);
  const [comparativo, setComparativo] = useState<{ mes: string; dados: GastosDoMes | null } | null>(null);
  const [novoGasto, setNovoGasto] = useState(false);
  const [atalhos, setAtalhos] = useState(false);
  const [fechamentoDe, setFechamentoDe] = useState<string | null>(null); // mês com a janela de fechamento aberta
  const navegou = useRef(false); // o usuário já trocou de mês: o app não pula mais sozinho
  const mesNaTela = useRef(mesSelecionado); // para respostas que chegam depois de trocar de mês
  const [ocultar, setOcultar] = useState(() => lerArmazenado("fluxopay-ocultar") === "1");
  const [escuro, setEscuro] = useState(
    () => typeof document !== "undefined" && document.documentElement.dataset.tema === "escuro"
  );

  const { confirmar, dialogo } = useConfirmacao();

  const ehMesAtual = mesSelecionado === mesAtual;

  // ── Valores calculados ──────────────────────────────────────────────────────

  const renda = somar([...rendasFixas, ...rendas]);
  const totalContas = somar(contas);

  // Parcelas vêm da API (não entram no salvamento do mês) e se juntam aos gastos do mês
  const todosGastos = [...gastos, ...parcelas];
  const gastosAvulsos = todosGastos.filter((g) => !g.cartao);
  const faturas = faturasDoMes(cartoes ?? [], todosGastos, pagos);
  const totalCartoes = somar(faturas.map((f) => ({ valor: f.total })));
  const ativos = cartoesAtivos(cartoes ?? []);
  const cartaoInicial = cartaoPadrao(ativos, ultimoCartao);
  const faturaAba =
    faturas.find((f) => f.nome === cartaoAba) ?? faturas.find((f) => f.nome === cartaoInicial) ?? faturas[0] ?? null;
  const comCompras = faturas.filter((f) => f.total > 0);
  const maiorFatura = comCompras.reduce<(typeof faturas)[number] | null>((m, f) => (!m || f.total > m.total ? f : m), null);
  const podeAdicionarCartao = cartoes !== null && cartoes.length < MAX_CARTOES;

  const principal = metaPrincipal(metas);
  const faltaMeta = principal ? faltaParaMeta(principal) : 0;

  const resumo = calcularResumo({
    renda,
    gastosFixos: gastosFixos + totalContas,
    gastosVariaveis,
    gastosDetalhados: somar(todosGastos),
    percentualInvestimento,
    meta: faltaMeta,
  });

  const { saldo, investimento, livre, percentGastos, mesesParaMeta, totalGastos, limiteGastos, folgaLimite, statusLimite } =
    resumo;

  // Previsão: só no mês em andamento e enquanto o limite ainda não estourou (aí o aviso de limite já fala)
  const previsao =
    ehMesAtual && statusLimite !== "excedido"
      ? preverMes({
          mes: mesSelecionado,
          diaAtual: diaHoje,
          renda,
          gastosCertos: gastosFixos + totalContas + somar(parcelas),
          estimativaVariaveis: gastosVariaveis,
          compras: somar(gastos), // só as lançadas no mês; parcelas já estão nos certos
          limite: limiteGastos,
        })
      : null;

  const linhasPessoa = gastosPorPessoa(todosGastos, prefs.pessoas);
  const linhasCategoria = agruparPorCategoria([...todosGastos, ...contas], gastosFixos, gastosVariaveis);

  const contasPendentes = contas.filter((c) => !pagos.includes(`conta:${c.id}`));
  const totalAPagar = somar(contasPendentes);

  /** Contas atrasadas ou perto de vencer (só no mês atual). */
  const vencimentos: ItemVencimento[] = ehMesAtual
    ? [
        ...contasPendentes.map((c) => ({ nome: c.nome, dia: c.dia })),
        ...faturas
          .filter((f) => f.config && !f.config.arquivado && f.config.vencimento && f.total > 0 && !f.paga)
          .map((f) => ({ nome: `Fatura ${f.nome}`, dia: f.config!.vencimento! })),
      ]
        .map((i) => ({
          nome: i.nome,
          dias: diasAteVencimento(i.dia, mesSelecionado),
          situacao: situacaoConta({ dia: i.dia, mes: mesSelecionado, paga: false }),
        }))
        .filter((i) => pedeAtencao(i.situacao))
        .sort((a, b) => a.dias - b.dias)
    : [];

  // Seletor de mês: quais meses já têm dados e até onde vai a escolha de ano
  const mesesComDados = new Set(historico.map((h) => h.mesReferencia));
  const faixaAnos = faixaDeAnos(anoAtual, mesesComDados);

  // Fechamento: meses concluídos e o mês em andamento (o de hoje, ou o seguinte se ele já foi concluído)
  const mesesConcluidos = new Set(historico.filter((h) => h.concluido).map((h) => h.mesReferencia));
  const mesAndamento = mesEmAndamento(mesAtual, mesesConcluidos);

  // Só salva depois que os dados do mês selecionado foram lidos do servidor
  const carregado = mesCarregado === mesSelecionado;

  // Alterações não salvas: o que está na tela difere do último salvamento
  const payloadJson = serializarMes({
    mes: mesSelecionado,
    rendas,
    gastosFixos,
    gastosVariaveis,
    percentualInvestimento,
    gastos,
  });
  const alterado = carregado && salvoJson !== null && payloadJson !== salvoJson;

  // O mês virou com o app aberto (PWA em segundo plano): quem estava no mês de hoje, sem nada
  // por salvar, passa para o novo mês. Ajuste durante a renderização, sem efeito.
  if (mesHojeVisto !== mesAtual) {
    setMesHojeVisto(mesAtual);
    if (mesSelecionado === mesHojeVisto && !alterado) setMesSelecionado(mesEmAndamento(mesAtual, mesesConcluidos));
  }

  // Mês concluído: os campos ficam travados até reabrir
  const travado = carregado && concluidoEm !== null;
  const situacao = situacaoDoMes({
    mes: mesSelecionado,
    hoje: mesAtual,
    diaHoje,
    emAndamento: mesAndamento,
    concluido: carregado ? travado : mesesConcluidos.has(mesSelecionado),
  });
  const anteriorAberto =
    mesSelecionado === mesAndamento ? mesAnteriorAberto(mesAndamento, mesesComDados, mesesConcluidos) : null;
  const pendencias = pendenciasDoFechamento({
    alterado,
    renda,
    contasPendentes,
    faturas: comCompras.map(({ nome, total, paga }) => ({ nome, total, paga })),
    investimento,
    investimentoGuardado: investGuardado,
  });

  // Mês sem nada preenchido: oferece copiar do mês anterior
  const mesVazio =
    carregado &&
    somar(rendas) === 0 &&
    gastosFixos === 0 &&
    gastosVariaveis === 0 &&
    gastos.length === 0 &&
    parcelas.length === 0 &&
    contas.length === 0;

  const sugestao = mesVazio && anterior?.mes === mesSelecionado ? anterior.dados : null;
  const dadosComparativo = comparativo?.mes === mesSelecionado ? comparativo.dados : undefined;

  // Aba Dicas: onde cortar (com os números do mês) e o guia de guardar com segurança
  const dicas = gerarDicas({
    renda,
    totalGastos,
    categorias: agruparPorCategoria([...todosGastos, ...contas], gastosFixos, gastosVariaveis),
    orcamentos: prefs.orcamentos,
    anterior: dadosComparativo ?? null,
    compras: todosGastos,
    assinaturas: [...todosGastos, ...contas].filter((i) => i.categoria === "Assinaturas"),
    gastosFixos: gastosFixos + totalContas,
    parcelasDoMes: somar(parcelas),
    cartoes: faturas
      .filter((f) => f.config?.limite)
      .map((f) => ({ nome: f.nome, limite: f.config!.limite!, usado: f.total })),
  });

  const passos = passosParaGuardar({
    mesesDeReserva: mesesDeReserva(metas, totalGastos),
    mesesIdeais: MESES_RESERVA_IDEAL,
    temMetaDeReserva: metas.some((m) => m.reserva),
    saldoDoMes: saldo,
  });

  // "Livre para gastar" dividido pelos dias que faltam (só no mês em andamento)
  const diasRestantes = ehMesAtual ? ultimoDiaDoMes(mesSelecionado) - diaHoje + 1 : 0;
  const livrePorDia = diasRestantes > 0 && livre > 0 ? livre / diasRestantes : 0;

  const serieTotalGuardado = serieGuardado(saldos, mesAtual);

  // ── Carregamento ────────────────────────────────────────────────────────────
  // Os fetches são puros (ver dados.ts). O resultado só é aplicado depois do
  // await, e é ignorado se o mês mudou no meio do caminho.

  const carregarHistorico = async () => setHistorico(await buscarHistorico());
  const carregarParcelas = async (mes: string) => setParcelas(await buscarParcelas(mes));

  const carregarContas = async (mes: string) => {
    const dados = await buscarContas(mes);
    setContas(dados.contas);
    setPagos(dados.pagos);
  };

  const carregarRendasFixas = async (mes: string) => setRendasFixas(await buscarRendasFixas(mes));

  useEffect(() => {
    let cancelado = false;

    Promise.all([buscarHistorico(), buscarMetas(), buscarGuardado(), buscarPreferencias()]).then(
      ([h, m, g, p]) => {
        if (cancelado) return;
        setHistorico(h);

        // O mês de hoje já foi concluído: abre direto no seguinte (se o usuário ainda não trocou de mês)
        const mesHoje = chaveMes(hojeEmBrasilia());
        const inicio = mesEmAndamento(mesHoje, new Set(h.filter((x) => x.concluido).map((x) => x.mesReferencia)));
        if (inicio !== mesHoje && !navegou.current) setMesSelecionado(inicio);

        setMetas(m);
        setGuardadoGeral(g.geral);
        setSaldos(g.saldos);
        setPrefs(p);
        setPrefsCarregadas(true);
      }
    );

    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    let cancelado = false;

    buscarParcelas(mesSelecionado).then((dados) => {
      if (!cancelado) setParcelas(dados);
    });

    buscarContas(mesSelecionado).then((dados) => {
      if (cancelado) return;
      setContas(dados.contas);
      setPagos(dados.pagos);
    });

    buscarRendasFixas(mesSelecionado).then((dados) => {
      if (!cancelado) setRendasFixas(dados);
    });

    buscarGastosDoMes(somarMes(mesSelecionado, -1)).then((dados) => {
      if (!cancelado) setComparativo({ mes: mesSelecionado, dados });
    });

    return () => {
      cancelado = true;
    };
  }, [mesSelecionado, recarga]);

  useEffect(() => {
    let cancelado = false;

    buscarCartoes().then((lista) => {
      if (!cancelado) setCartoes(lista);
    });

    return () => {
      cancelado = true;
    };
  }, [recarga]);

  useEffect(() => {
    let cancelado = false;

    buscarFinanca(mesSelecionado).then((dados) => {
      // Se falhar, "carregado" continua falso: sem leitura não dá para salvar, e
      // assim nunca se grava zero por cima de dados reais.
      if (cancelado || !dados) return;

      const rendasCarregadas = dados.rendas;
      const fixos = dados.finance?.gastosFixos ?? 0;
      const variaveis = dados.finance?.gastosVariaveis ?? 0;
      const percentual = dados.finance?.percentualInvestimento ?? 0;

      setRendas(rendasCarregadas);
      setGastosFixos(fixos);
      setGastosVariaveis(variaveis);
      setPercentualInvestimento(percentual);
      setGastos(dados.gastos);
      setInvestGuardado(dados.finance?.investimentoGuardado ?? 0);
      setConcluidoEm(dados.finance?.concluidoEm ?? null);
      setVersao(dados.versao);

      // O que veio do servidor é o ponto de partida: ainda não há nada a salvar
      setSalvoJson(
        serializarMes({
          mes: mesSelecionado,
          rendas: rendasCarregadas,
          gastosFixos: fixos,
          gastosVariaveis: variaveis,
          percentualInvestimento: percentual,
          gastos: dados.gastos,
        })
      );
      setMesCarregado(mesSelecionado);
    });

    return () => {
      cancelado = true;
    };
  }, [mesSelecionado, recarga]);

  // Busca o mês anterior só quando o mês atual está vazio
  useEffect(() => {
    if (!mesVazio) return;

    let cancelado = false;

    buscarFinanca(somarMes(mesSelecionado, -1)).then((dados) => {
      const f = dados?.finance;

      if (!cancelado && dados && f && (f.renda > 0 || f.gastosFixos > 0)) {
        setAnterior({ mes: mesSelecionado, dados });
      }
    });

    return () => {
      cancelado = true;
    };
  }, [mesVazio, mesSelecionado]);

  useEffect(() => {
    mesNaTela.current = mesSelecionado;
  }, [mesSelecionado]);

  // Tema escuro: aplica na página e lembra a escolha
  useEffect(() => {
    document.documentElement.dataset.tema = escuro ? "escuro" : "claro";
    gravarArmazenado("fluxopay-tema", escuro ? "escuro" : "claro");
  }, [escuro]);

  // ── Ações ───────────────────────────────────────────────────────────────────

  const mostrarAviso = (tipo: "ok" | "error", texto: string, duracaoMs = 6000) => {
    const id = Date.now();
    setAviso({ id, tipo, texto });
    // só some se ainda for o mesmo aviso (um novo aviso não é apagado pelo timer do anterior)
    setTimeout(() => setAviso((atual) => (atual?.id === id ? null : atual)), duracaoMs);
  };

  // ── Salvar (manual) ─────────────────────────────────────────────────────────
  // Nada é gravado sozinho: o mês só vai para o servidor quando o usuário clica em
  // "Salvar" (ou aperta Ctrl+S). Parcelas, contas fixas, metas e pagamentos são
  // ações próprias (têm seus botões) e continuam valendo na hora.

  const salvar = async () => {
    if (!carregado || salvando) return false;

    setSalvando(true);
    const enviado = payloadJson;
    let conflito: string | null = null;

    try {
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // a versão lida vai junto: se outro aparelho salvou depois, o servidor recusa
        body: JSON.stringify({ ...JSON.parse(enviado), versao }),
      });

      if (!res.ok) {
        const resposta = res.status === 409 ? await res.json().catch(() => ({})) : {};
        const motivo = resposta.error as string | undefined;

        if (res.status === 409 && resposta.conflito) {
          // 409 de conflito: outro aparelho salvou este mês. Nada é descartado sem perguntar.
          conflito = motivo ?? "Este mês foi alterado em outro aparelho. Recarregue para ver a versão mais nova.";
          return false;
        }

        // 409 sem conflito: o mês foi concluído (em outra aba, por exemplo) e não aceita mais alterações
        if (res.status === 409) {
          setConcluidoEm(new Date().toISOString());
          await carregarHistorico();
        }
        mostrarAviso("error", motivo ?? "Não foi possível salvar. Suas alterações continuam aqui; tente de novo.");
        return false;
      }

      const data = await res.json().catch(() => ({}));
      if (typeof data.versao === "string") setVersao(data.versao);

      // Se o usuário continuou digitando durante o envio, o que sobrou ainda conta como alteração
      setSalvoJson(enviado);
      await carregarHistorico();
      mostrarAviso("ok", "Alterações salvas.", 2500);
      return true;
    } catch {
      mostrarAviso("error", "Sem conexão. Suas alterações continuam aqui; tente salvar de novo.");
      return false;
    } finally {
      setSalvando(false);
      if (conflito) await resolverConflito(conflito);
    }
  };

  /**
   * Outro aparelho salvou este mês depois que a tela abriu. Oferece recarregar (o que traz a
   * versão nova e descarta o que foi mudado aqui); se a pessoa não quiser, tudo continua na tela.
   */
  const resolverConflito = async (mensagem: string) => {
    const mes = mesSelecionado;
    const recarregar = await confirmar({
      titulo: "Este mês mudou em outro aparelho",
      texto: (
        <>
          {mensagem} Recarregar traz o que foi salvo no outro aparelho e{" "}
          <b>descarta o que você mudou aqui e ainda não salvou</b>. Se preferir, cancele, anote suas alterações e
          recarregue depois clicando em Salvar de novo.
        </>
      ),
      botao: "Recarregar o mês",
      perigo: true,
    });

    if (!recarregar) {
      mostrarAviso("error", "Não salvo: o mês foi alterado em outro aparelho. Suas alterações continuam na tela.");
      return;
    }

    if (mesNaTela.current !== mes) return;
    setRecarga((n) => n + 1);
    await carregarHistorico();
    mostrarAviso("ok", `${labelMes(mes)} recarregado com a versão mais nova.`, 3000);
  };

  /** Volta o mês para como estava no último salvamento. */
  const descartar = async () => {
    if (!salvoJson) return;

    const ok = await confirmar({
      titulo: "Descartar as alterações?",
      texto: `Os dados de ${labelMes(mesSelecionado)} voltam a ficar como estavam no último salvamento.`,
      botao: "Descartar",
      perigo: true,
    });
    if (!ok) return;

    const salvo = JSON.parse(salvoJson) as DadosDoMes;
    // uma extra que virou fixa ("Tornar fixa") não volta, senão contaria duas vezes
    const extras = salvo.rendas.filter((r) => !rendasFixas.some((f) => f.nome === r.nome && f.valor === r.valor));
    setRendas(extras.map((r) => ({ ...r, id: crypto.randomUUID() })));
    setGastosFixos(salvo.gastosFixos);
    setGastosVariaveis(salvo.gastosVariaveis);
    setPercentualInvestimento(salvo.percentualInvestimento);
    setGastos(salvo.gastos.map((g) => ({ ...g, id: crypto.randomUUID() })));
    mostrarAviso("ok", "Alterações descartadas.", 2500);
  };

  // Fechar a aba, recarregar ou voltar com alterações não salvas: o navegador avisa
  useEffect(() => {
    if (!alterado) return;

    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [alterado]);

  /** Executa a ação já, ou pergunta antes se há alterações não salvas. */
  const protegerSaida = (rotulo: string, acao: () => void) => {
    if (alterado) setPendente({ rotulo, acao });
    else acao();
  };

  const mudarMes = (novo: string) => {
    if (novo === mesSelecionado) return;

    protegerSaida("trocar de mês", () => {
      navegou.current = true;
      setFechamentoDe(null);
      setMesSelecionado(novo);
    });
  };

  const pedirSaida = () => protegerSaida("sair", onSair);

  const irParaAba = (nova: Aba) => {
    setAba(nova);
    window.scrollTo({ top: 0, behavior: reduzMovimento() ? "auto" : "smooth" });
  };

  const salvarEContinuar = async () => {
    if (!pendente) return;

    if (await salvar()) {
      const { acao } = pendente;
      setPendente(null);
      acao();
    }
  };

  const continuarSemSalvar = () => {
    if (!pendente) return;

    const { acao } = pendente;
    setPendente(null);
    acao();
  };

  const alternarOcultar = () => {
    gravarArmazenado("fluxopay-ocultar", ocultar ? "0" : "1");
    setOcultar(!ocultar);
  };

  /** Troca o tema com uma transição suave (onde o navegador permite). */
  const alternarTema = () => {
    const trocar = () =>
      flushSync(() => {
        document.documentElement.dataset.tema = escuro ? "claro" : "escuro";
        setEscuro(!escuro);
      });

    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };

    if (doc.startViewTransition && !reduzMovimento()) doc.startViewTransition(trocar);
    else trocar();
  };

  const abrirNovoGasto = () => {
    if (travado) {
      mostrarAviso("error", `${labelMes(mesSelecionado)} está concluído. Reabra o mês para lançar gastos.`);
      return;
    }

    if (carregado) setNovoGasto(true);
  };

  // Atalhos do teclado (veja atalhos.tsx). Ctrl+S salva mesmo dentro de um campo.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (alterado) salvar();
        return;
      }

      // defaultPrevented: a tecla já foi usada (ex.: setas no seletor de cartões não trocam o mês)
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || digitando(e.target) || document.querySelector(".modal-fundo")) return;
      if (!atalhosLigados) return;

      const tecla = e.key.toLowerCase();

      if (tecla === "n") {
        e.preventDefault();
        abrirNovoGasto();
      } else if (e.key === "?") {
        setAtalhos(true);
      } else if (tecla === "o") {
        alternarOcultar();
      } else if (tecla === "t") {
        alternarTema();
      } else if (/^[1-6]$/.test(e.key)) {
        irParaAba(ABAS[Number(e.key) - 1].id);
      } else if (
        aba === "mes" &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        // com o foco num botão, aba, link ou campo as setas são desse controle, não trocam o mês
        !(e.target instanceof Element && e.target.closest("button, a, input, select, textarea, [role], [tabindex]"))
      ) {
        const novo = somarMes(mesSelecionado, e.key === "ArrowLeft" ? -1 : 1);
        if (anoDe(novo) >= faixaAnos.min && anoDe(novo) <= faixaAnos.max) mudarMes(novo);
      }
    };

    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  });

  const enviarResumo = async () => {
    try {
      const res = await fetch("/api/resumo-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mes: mesSelecionado }),
      });
      const data = await res.json();

      if (res.ok) mostrarAviso("ok", `Resumo de ${labelMes(mesSelecionado)} enviado para ${data.para}.`);
      else mostrarAviso("error", data.error ?? "Não foi possível enviar o resumo.");
    } catch {
      mostrarAviso("error", "Não foi possível conectar ao servidor.");
    }
  };

  /** Chamada de API que devolve uma mensagem de erro (ou null). */
  const chamar = async (url: string, metodo: string, corpo?: object) => {
    try {
      const res = await fetch(url, {
        method: metodo,
        headers: { "Content-Type": "application/json" },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });

      return res.ok ? null : ((await res.json()).error as string | undefined) ?? "Não foi possível salvar.";
    } catch {
      return "Não foi possível conectar ao servidor.";
    }
  };

  /** "Registrar essa compra" do simulador: cria a compra parcelada e atualiza o mês na tela. */
  const registrarSimulada = async (corpo: object) => {
    const falha = await chamar("/api/parcelamentos", "POST", corpo);

    if (falha) {
      mostrarAviso("error", falha);
      return false;
    }

    await Promise.all([carregarParcelas(mesSelecionado), carregarHistorico()]);
    return true;
  };

  /** Do simulador para a renda fixa, em "Este mês". */
  const irParaRenda = () => {
    setAba("mes");
    setTimeout(() => {
      document
        .querySelector(".input-section--entrada")
        ?.scrollIntoView({ behavior: reduzMovimento() ? "auto" : "smooth", block: "center" });
    }, 80);
  };

  /** Guarda o último cartão usado: ele vem escolhido no próximo lançamento. */
  const lembrarCartao = (nome: string) => {
    setUltimoCartao(nome);
    gravarArmazenado("fluxopay-ultimo-cartao", nome);
  };

  // Gastos avulsos e do cartão
  const adicionarGasto =
    (cartao: string | null) =>
    (nome: string, valor: number, categoria: string | null, dia: number | null, pessoa: string | null) => {
      if (cartao !== null) lembrarCartao(cartao);
      setGastos((prev) => [...prev, { id: crypto.randomUUID(), nome, valor, cartao, categoria, dia, pessoa }]);
    };

  const adicionarParcelado =
    (cartao: string | null) =>
    async (
      nome: string,
      valorParcela: number,
      parcelaAtual: number,
      totalParcelas: number,
      categoria: string | null,
      pessoa: string | null
    ) => {
      const falha = await chamar("/api/parcelamentos", "POST", {
        nome,
        valorParcela,
        totalParcelas,
        parcelaAtual,
        mes: mesSelecionado,
        cartao,
        categoria,
        pessoa,
      });

      if (!falha) {
        if (cartao !== null) lembrarCartao(cartao);
        await Promise.all([carregarParcelas(mesSelecionado), carregarHistorico()]);
      }
      return falha;
    };

  /** Lançamento rápido (botão "+"): à vista entra como alteração do mês; parcelada grava na hora. */
  const lancarRapido = async (d: NovoGastoDados) => {
    const cartao = d.cartao;

    if (d.parcelas) {
      const falha = await adicionarParcelado(cartao)(
        d.nome,
        d.valor,
        d.parcelas.atual,
        d.parcelas.total,
        d.categoria,
        d.pessoa
      );
      if (!falha) mostrarAviso("ok", `"${d.nome}" cadastrada em ${d.parcelas.total}x.`, 3000);
      return falha;
    }

    adicionarGasto(cartao)(d.nome, d.valor, d.categoria, d.dia, d.pessoa);
    mostrarAviso("ok", `"${d.nome}" adicionado. Não esqueça de salvar.`, 3500);
    return null;
  };

  /**
   * Lança as compras de uma fatura importada. As à vista entram no mês como alterações
   * (falta Salvar); as parceladas são gravadas na hora, como qualquer compra parcelada.
   */
  const importarFatura = async (cartao: string, itens: ItemImportado[], pessoa: string | null) => {
    lembrarCartao(cartao);
    const parceladas = itens.filter((i) => i.parcela);
    const aVista = itens.filter((i) => !i.parcela);
    let falhas = 0;
    let motivo = ""; // última recusa do servidor (ex.: parcela que cai em mês concluído)

    for (const p of parceladas) {
      const falha = await chamar("/api/parcelamentos", "POST", {
        nome: p.nome,
        valorParcela: p.valor,
        totalParcelas: p.parcela!.total,
        parcelaAtual: p.parcela!.atual,
        mes: mesSelecionado,
        cartao,
        categoria: p.categoria,
        pessoa,
      });

      if (falha) {
        falhas++;
        motivo = falha;
      }
    }

    if (parceladas.length > 0) await Promise.all([carregarParcelas(mesSelecionado), carregarHistorico()]);

    if (aVista.length > 0) {
      setGastos((prev) => [
        ...prev,
        ...aVista.map((i) => ({
          id: crypto.randomUUID(),
          nome: i.nome,
          valor: i.valor,
          cartao,
          categoria: i.categoria,
          dia: i.dia,
          pessoa,
        })),
      ]);
    }

    if (falhas === parceladas.length && aVista.length === 0) {
      return `Não foi possível cadastrar as compras parceladas. ${motivo}`.trim();
    }

    mostrarAviso(
      falhas > 0 ? "error" : "ok",
      falhas > 0
        ? `${itens.length - falhas} compras importadas; ${falhas} parceladas não puderam ser cadastradas. ${motivo}`.trim()
        : `${itens.length} compras importadas. Confira e clique em Salvar.`
    );

    return null;
  };

  const editarItem = async (gasto: Gasto, novo: EdicaoGasto) => {
    if (!gasto.parcela) {
      setGastos((prev) => prev.map((g) => (g.id === gasto.id ? { ...g, ...novo } : g)));
      return null;
    }

    const falha = await chamar("/api/parcelamentos", "PATCH", {
      id: gasto.parcela.parcelamentoId,
      nome: novo.nome,
      valorParcela: novo.valor,
      categoria: novo.categoria,
      pessoa: novo.pessoa,
    });

    if (!falha) await Promise.all([carregarParcelas(mesSelecionado), carregarHistorico()]);
    return falha;
  };

  const removerItem = async (gasto: Gasto) => {
    if (!gasto.parcela) {
      setGastos((prev) => prev.filter((g) => g.id !== gasto.id));
      return;
    }

    const { parcelamentoId, total } = gasto.parcela;

    const ok = await confirmar({
      titulo: "Remover compra parcelada?",
      texto: `"${gasto.nome}" está parcelada em ${total}x. Remover apaga as ${total} parcelas, em todos os meses.`,
      botao: `Remover as ${total} parcelas`,
      perigo: true,
    });
    if (!ok) return;

    const falha = await chamar(`/api/parcelamentos?id=${parcelamentoId}`, "DELETE");
    if (falha) {
      mostrarAviso("error", falha);
      return;
    }
    await Promise.all([carregarParcelas(mesSelecionado), carregarHistorico()]);
  };

  // Contas fixas
  const adicionarConta = async (nova: EdicaoConta) => {
    const falha = await chamar("/api/contas-fixas", "POST", { ...nova, mes: mesSelecionado });
    if (!falha) await Promise.all([carregarContas(mesSelecionado), carregarHistorico()]);
    return falha;
  };

  const editarConta = async (conta: ContaFixaItem, novo: EdicaoConta) => {
    const falha = await chamar("/api/contas-fixas", "PATCH", { id: conta.id, mes: mesSelecionado, ...novo });
    if (!falha) await Promise.all([carregarContas(mesSelecionado), carregarHistorico()]);
    return falha;
  };

  const removerConta = async (conta: ContaFixaItem) => {
    const ok = await confirmar({
      titulo: `Remover "${conta.nome}"?`,
      texto: `A conta sai de ${labelMes(mesSelecionado)} em diante. Os meses anteriores continuam com ela.`,
      botao: "Remover",
      perigo: true,
    });
    if (!ok) return;

    const falha = await chamar(`/api/contas-fixas?id=${conta.id}&mes=${mesSelecionado}`, "DELETE");
    if (falha) {
      mostrarAviso("error", falha);
      return;
    }
    await Promise.all([carregarContas(mesSelecionado), carregarHistorico()]);
  };

  const pagar = async (chave: string, pago: boolean) => {
    if (travado) return;

    // atualiza na hora; se o servidor recusar, volta ao que estava
    setPagos((prev) => (pago ? [...prev, chave] : prev.filter((p) => p !== chave)));

    const falha = await chamar("/api/pagamentos", "PUT", { chave, mes: mesSelecionado, pago });

    if (falha) {
      mostrarAviso("error", falha);
      await carregarContas(mesSelecionado);
    }
  };

  // Rendas fixas (valem todo mês, deste em diante; gravadas na hora como as contas fixas)
  const atualizarRendas = () => Promise.all([carregarRendasFixas(mesSelecionado), carregarHistorico()]);

  const adicionarRendaFixa = async (nova: EdicaoRendaFixa) => {
    const falha = await chamar("/api/rendas-fixas", "POST", { ...nova, mes: mesSelecionado });
    if (!falha) await atualizarRendas();
    return falha;
  };

  const editarRendaFixa = async (renda: RendaFixaItem, nova: EdicaoRendaFixa) => {
    const falha = await chamar("/api/rendas-fixas", "PATCH", { id: renda.id, mes: mesSelecionado, ...nova });
    if (!falha) await atualizarRendas();
    return falha;
  };

  const removerRendaFixa = async (renda: RendaFixaItem) => {
    const ok = await confirmar({
      titulo: `Remover "${renda.nome}"?`,
      texto: `A renda sai de ${labelMes(mesSelecionado)} em diante. Os meses anteriores continuam com ela.`,
      botao: "Remover",
      perigo: true,
    });
    if (!ok) return;

    const falha = await chamar(`/api/rendas-fixas?id=${renda.id}&mes=${mesSelecionado}`, "DELETE");
    if (falha) {
      mostrarAviso("error", falha);
      return;
    }
    await atualizarRendas();
  };

  /** Uma renda extra deste mês passa a ser fixa: entra em todos os meses, deste em diante. */
  const tornarRendaFixa = async (fonte: FonteRenda) => {
    const falha = await chamar("/api/rendas-fixas", "POST", {
      nome: fonte.nome.trim(),
      valor: fonte.valor,
      mes: mesSelecionado,
      deAvulsa: true,
    });

    if (falha) {
      mostrarAviso("error", falha);
      return;
    }

    // Sai das extras (senão contaria duas vezes). Isso é uma alteração do mês: falta Salvar.
    setRendas((prev) => prev.filter((r) => r.id !== fonte.id));
    await atualizarRendas();
    mostrarAviso("ok", `"${fonte.nome.trim()}" agora é fixa. Clique em Salvar para concluir.`);
  };

  // Dinheiro guardado
  const recarregarGuardado = async () => {
    const g = await buscarGuardado();
    setGuardadoGeral(g.geral);
    setSaldos(g.saldos);
  };

  const aportarGuardado = async (aporte: number) => {
    const falha = await chamar("/api/guardado", "PUT", { aporte });
    if (!falha) await recarregarGuardado();
    return falha;
  };

  /** "Guardei o que sobrou": soma (ou ajusta) o "para investir" do mês no total guardado. */
  const guardarInvestimento = async (valor: number) => {
    const falha = await chamar("/api/guardado/investimento", "POST", { mes: mesSelecionado, valor });

    if (falha) {
      mostrarAviso("error", falha);
      return false;
    }

    setInvestGuardado(valor);
    await recarregarGuardado();
    mostrarAviso("ok", valor > 0 ? "Somado ao total guardado." : "Valor tirado do total guardado.", 3000);
    return true;
  };

  // Metas
  const recarregarMetas = async () => {
    setMetas(await buscarMetas());
    await recarregarGuardado();
  };

  const criarMeta = async (dados: DadosMeta) => {
    const falha = await chamar("/api/metas", "POST", dados);
    if (!falha) await recarregarMetas();
    return falha;
  };

  const editarMeta = async (meta: MetaDinheiro, dados: DadosMeta) => {
    const falha = await chamar("/api/metas", "PATCH", { id: meta.id, ...dados });
    if (!falha) await recarregarMetas();
    return falha;
  };

  const aportarMeta = async (meta: MetaDinheiro, valor: number) => {
    const falha = await chamar("/api/metas", "PATCH", { id: meta.id, aporte: valor });
    if (!falha) await recarregarMetas();
    return falha;
  };

  const removerMeta = async (meta: MetaDinheiro) => {
    const ok = await confirmar({
      titulo: `Remover a meta "${meta.nome}"?`,
      texto:
        meta.guardado > 0
          ? `Ela tem ${fmt(meta.guardado)} guardados, que deixam de contar no total guardado.`
          : "Essa ação não pode ser desfeita.",
      botao: "Remover meta",
      perigo: true,
    });
    if (!ok) return;

    await chamar(`/api/metas?id=${meta.id}`, "DELETE");
    await recarregarMetas();
  };

  const recarregarCartoes = async () => {
    const lista = await buscarCartoes();
    setCartoes(lista);
    return lista;
  };

  const MSG_SALVE_ANTES = "Salve as alterações do mês antes de renomear ou excluir um cartão.";

  /** Cadastra ou edita (o da janela aberta). Devolve a mensagem de erro, ou null. */
  const salvarCartao = async (d: DadosFormCartao) => {
    const atual = formCartao?.cartao ?? null;
    const campos = { cor: d.cor, limite: d.limite, fechamento: d.fechamento, vencimento: d.vencimento };

    if (!atual) {
      const falha = await chamar("/api/cartoes", "POST", { nome: d.nome, ...campos });
      if (falha) return falha;
      await recarregarCartoes();
      setCartaoAba(d.nome);
      mostrarAviso("ok", `Cartão ${d.nome} cadastrado.`, 3000);
      return null;
    }

    const renomeou = d.nome !== atual.nome;
    // renomear regrava as compras do mês no servidor: alterações não salvas seriam perdidas
    if (renomeou && alterado) return MSG_SALVE_ANTES;

    const falha = await chamar("/api/cartoes", "PATCH", {
      nome: atual.nome,
      ...(renomeou ? { novoNome: d.nome } : {}),
      ...campos,
    });
    if (falha) return falha;

    await recarregarCartoes();
    if (renomeou) {
      setRecarga((n) => n + 1); // o mês volta com o nome e a versão novos
      if (cartaoAba === atual.nome) setCartaoAba(d.nome);
      if (ultimoCartao === atual.nome) lembrarCartao(d.nome);
    }
    mostrarAviso("ok", `Cartão ${d.nome} salvo.`, 3000);
    return null;
  };

  const arquivarCartao = async (c: CartaoSalvo, arquivar: boolean) => {
    const falha = await chamar("/api/cartoes", "PATCH", { nome: c.nome, arquivado: arquivar });
    if (falha) return mostrarAviso("error", falha);

    await recarregarCartoes();
    mostrarAviso(
      "ok",
      arquivar ? `${c.nome} arquivado: some das novas compras e dos lembretes.` : `${c.nome} reativado.`,
      3500
    );
  };

  const excluirCartao = async (c: CartaoSalvo) => {
    if (alterado) return mostrarAviso("error", MSG_SALVE_ANTES);

    const ok = await confirmar({
      titulo: `Excluir o cartão ${c.nome}?`,
      texto:
        "Se ele tiver compras ou faturas no histórico, ele será arquivado em vez de excluído: some das novas compras e dos lembretes, e o histórico continua.",
      botao: "Excluir",
      perigo: true,
    });
    if (!ok) return;

    const falha = await chamar("/api/cartoes", "DELETE", { nome: c.nome });
    if (falha) return mostrarAviso("error", falha);

    const lista = await recarregarCartoes();
    mostrarAviso(
      "ok",
      lista.some((x) => x.nome === c.nome) ? `${c.nome} tem histórico, então foi arquivado.` : `Cartão ${c.nome} excluído.`,
      4000
    );
  };

  const salvarPrefs = async (novas: Preferencias) => {
    const falha = await chamar("/api/preferencias", "PUT", novas);
    if (!falha) setPrefs(await buscarPreferencias());
    return falha;
  };

  const copiarDoMesAnterior = (comCompras: boolean) => {
    const f = sugestao?.finance;
    if (!sugestao || !f) return;

    // Com rendas fixas cadastradas, a renda do mês já vem delas: copiar as extras do mês
    // anterior contaria o salário duas vezes. Sem rendas fixas, copia as fontes (ou, se o
    // mês antigo não tinha, o total como uma só).
    if (rendasFixas.length === 0) {
      setRendas(
        sugestao.rendas.length > 0
          ? sugestao.rendas.map((r) => ({ ...r, id: crypto.randomUUID() }))
          : [{ ...novaFonte(), nome: "Renda", valor: f.renda }]
      );
    }
    setGastosFixos(f.gastosFixos);
    setGastosVariaveis(f.gastosVariaveis);
    setPercentualInvestimento(f.percentualInvestimento);

    if (comCompras) {
      setGastos(sugestao.gastos.map((g) => ({ ...g, id: crypto.randomUUID() })));
    }
  };

  // Fechamento do mês
  const pagarContasPendentes = () => Promise.all(contasPendentes.map((c) => pagar(`conta:${c.id}`, true)));

  /** Salva (se preciso), conclui o mês e vai para o seguinte. Devolve a mensagem de erro, ou null. */
  const concluirMes = async () => {
    const mes = mesSelecionado;
    if (alterado && !(await salvar())) return "Não foi possível salvar as alterações. Tente de novo.";

    try {
      const res = await fetch("/api/finance/concluir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mes }),
      });
      const data = await res.json();

      if (!res.ok) return (data.error as string | undefined) ?? "Não foi possível concluir o mês.";

      // o histórico chega antes da troca de mês, para o mês seguinte já abrir com a situação certa
      await carregarHistorico();
      setFechamentoDe(null);
      navegou.current = true;
      setMesSelecionado(data.proximo);
      mostrarAviso(
        "ok",
        data.preparado
          ? `${labelMes(mes)} concluído. ${labelMes(data.proximo)} já começou com a renda e as estimativas de ${nomeDoMes(mes)}.`
          : `${labelMes(mes)} concluído.`
      );
      return null;
    } catch {
      return "Não foi possível conectar ao servidor.";
    }
  };

  const reabrirMes = async () => {
    const mes = mesSelecionado;
    const ok = await confirmar({
      titulo: `Reabrir ${labelMes(mes)}?`,
      texto: "O mês volta a aceitar alterações. O mês seguinte continua como está.",
      botao: "Reabrir",
    });
    if (!ok) return;

    const falha = await chamar(`/api/finance/concluir?mes=${mes}`, "DELETE");

    if (falha) {
      mostrarAviso("error", falha);
      return;
    }

    if (mesNaTela.current === mes) setConcluidoEm(null);
    await carregarHistorico();
    mostrarAviso("ok", `${labelMes(mes)} reaberto para edição.`, 3000);
  };

  /** "Revisar e concluir" o mês anterior que ficou aberto: vai até ele e abre o fechamento. */
  const revisarMesAnterior = (mes: string) =>
    protegerSaida(`ir para ${nomeDoMes(mes)}`, () => {
      navegou.current = true;
      setMesSelecionado(mes);
      setFechamentoDe(mes);
    });

  // ──────────────────────────────────────────────────────────────────────────

  const nome = nomeUsuario ?? "você";
  const abaAtual = ABAS.find((a) => a.id === aba)!;
  const statusSalvo = salvando ? "saving" : alterado ? "nao-salvo" : "";

  const cartaoGuardado = (
    <CartaoGuardado
      total={totalGuardado(metas, guardadoGeral)}
      semMeta={guardadoGeral}
      naMetas={totalGuardado(metas, 0)}
      quantidadeMetas={metas.length}
      serie={serieTotalGuardado}
      onAporte={aportarGuardado}
    />
  );

  return (
    <div className={`app-shell ${ocultar ? "oculto" : ""} ${alterado ? "com-barra" : ""}`}>
      <BarraLateral aba={aba} onAba={irParaAba}>
        {atalhosLigados && <div className="sidebar-dica">
          <strong>Dica</strong>
          <p>
            Aperte <kbd>N</kbd> para lançar um gasto e <kbd>?</kbd> para ver todos os atalhos.
          </p>
        </div>}
      </BarraLateral>

      <div className="app-conteudo">
        <header className="topbar">
          <div className="topbar-marca">
            <Marca pequena />
          </div>

          <div className="topbar-titulo">
            <h1>{aba === "mes" ? `${saudacao()}, ${nome}` : abaAtual.rotulo}</h1>
            <p>{aba === "mes" ? `Resumo de ${labelMes(mesSelecionado)}` : SUBTITULO_ABA[aba]}</p>
          </div>

          <div className="topbar-acoes">
            <span className={`save-status ${statusSalvo}`} role="status">
              <span className="save-dot" />
              <span className="save-text">
                {salvando ? "Salvando..." : alterado ? "Não salvo" : "Tudo salvo"}
              </span>
            </span>

            <BotaoTopo titulo={ocultar ? "Mostrar valores (O)" : "Ocultar valores (O)"} onClick={alternarOcultar} ativo={ocultar}>
              <IconeOlho size={18} fechado={ocultar} />
            </BotaoTopo>

            <BotaoTopo titulo={escuro ? "Modo claro (T)" : "Modo escuro (T)"} onClick={alternarTema} classe="so-computador">
              {escuro ? <IconeSol size={18} /> : <IconeLua size={18} />}
            </BotaoTopo>

            <button className="btn btn-primary btn-sm so-computador" onClick={abrirNovoGasto} disabled={!carregado}>
              <IconeMais size={17} />
              Novo gasto
            </button>

            <MenuUsuario
              nome={nome}
              escuro={escuro}
              ocultar={ocultar}
              onTema={alternarTema}
              onOcultar={alternarOcultar}
              onResumo={enviarResumo}
              onAtalhos={() => setAtalhos(true)}
              onSair={pedirSaida}
            />
          </div>
        </header>

        <main className="app-main" key={aba}>
          {aba === "metas" && (
            <>
              {cartaoGuardado}
              <PainelMetas
                metas={metas}
                investimento={investimento}
                gastosMensais={totalGastos}
                onCriar={criarMeta}
                onAporte={aportarMeta}
                onEditar={editarMeta}
                onRemover={removerMeta}
              />
              <PainelEvolucaoGuardado saldos={saldos} mesAtual={mesAtual} escuro={escuro} />
            </>
          )}

          {aba === "ano" && <PainelAno historico={historico} anoAtual={anoAtual} mesAtual={mesAtual} escuro={escuro} />}

          {aba === "simular" && (
            <Simulador
              mesAtual={mesAtual}
              cartoes={ativos}
              cartaoInicial={cartaoInicial}
              registrar={registrarSimulada}
              onCadastrarRenda={irParaRenda}
            />
          )}

          {aba === "dicas" && (
            <PainelDicas mesLabel={labelMes(mesSelecionado)} dicas={dicas} totalGastos={totalGastos} passos={passos} />
          )}

          {aba === "prefs" &&
            (prefsCarregadas ? (
              <PainelPreferencias
                prefs={prefs}
                onSalvar={salvarPrefs}
                atalhosLigados={atalhosLigados}
                onAtalhos={mudarAtalhos}
                onContaExcluida={onSair}
                secaoCartoes={
                  cartoes ? (
                    <GestaoCartoes
                      cartoes={cartoes}
                      onNovo={podeAdicionarCartao ? () => setFormCartao({ cartao: null }) : undefined}
                      onEditar={(c) => setFormCartao({ cartao: c })}
                      onArquivar={arquivarCartao}
                      onExcluir={excluirCartao}
                    />
                  ) : (
                    <div className="card esqueleto esqueleto--bloco" aria-label="Carregando cartões" />
                  )
                }
              />
            ) : (
              <div className="card esqueleto esqueleto--bloco" aria-label="Carregando preferências" />
            ))}

          {aba === "mes" && (
            <>
              <div className="mes-barra">
                <SeletorMes
                  mes={mesSelecionado}
                  mesAtual={mesAndamento}
                  rotuloAtual={mesAndamento === mesAtual ? "Voltar para hoje" : `Ir para ${nomeDoMes(mesAndamento)}`}
                  mesesComDados={mesesComDados}
                  mesesConcluidos={mesesConcluidos}
                  anoMin={faixaAnos.min}
                  anoMax={faixaAnos.max}
                  onChange={mudarMes}
                />

                <StatusMes
                  situacao={situacao}
                  concluidoEm={carregado ? concluidoEm : null}
                  pendencias={quantasPendencias(pendencias)}
                  podeAgir={carregado}
                  onConcluir={() => setFechamentoDe(mesSelecionado)}
                  onReabrir={reabrirMes}
                />
              </div>

              {anteriorAberto && (
                <AvisoMesAberto mes={anteriorAberto} onRevisar={() => revisarMesAnterior(anteriorAberto)} />
              )}

              <div className="hero-grid">
                {cartaoGuardado}
                <CartaoLimite
                  percentual={percentGastos}
                  status={statusLimite}
                  renda={renda}
                  totalGastos={totalGastos}
                  limite={limiteGastos}
                  folga={folgaLimite}
                />
              </div>

              <AvisoLimite
                status={statusLimite}
                renda={renda}
                totalGastos={totalGastos}
                limite={limiteGastos}
                folga={folgaLimite}
              />

              {previsao && <PrevisaoMes previsao={previsao} limite={limiteGastos} />}

              <AvisoVencimentos itens={vencimentos} />

              {/* no computador o simulador fica no menu lateral */}
              <section className="card atalho-simular so-celular">
                <span className="panel-icone panel-icone--blue" aria-hidden="true">
                  <IconeCalculadora size={21} />
                </span>
                <p className="atalho-simular-texto">
                  <strong>Pensando numa compra?</strong>
                  Veja quanto ela pesaria na sua renda, mês a mês.
                </p>
                <button type="button" className="btn btn-outline" onClick={() => irParaAba("simular")}>
                  Simular compra
                </button>
              </section>

              {sugestao && !travado && (
                <section className="card copy-banner">
                  <p>
                    <strong>Este mês está vazio.</strong> Quer começar com os valores de{" "}
                    {labelMes(somarMes(mesSelecionado, -1))}?
                  </p>

                  <div className="copy-actions">
                    <button className="btn btn-primary btn-sm" onClick={() => copiarDoMesAnterior(false)}>
                      Copiar valores
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={() => copiarDoMesAnterior(true)}>
                      Copiar valores e compras
                    </button>
                  </div>
                </section>
              )}

              <div className="cards-grid-caixa">
                <div className="cards-grid">
                  <Kpi
                    rotulo="Quanto sobra"
                    valor={saldo}
                    cor={saldo >= 0 ? "green" : "red"}
                    icone={<IconeCarteira size={19} />}
                    sub={saldo >= 0 ? "Renda menos todos os gastos" : "Você gastou mais do que ganhou"}
                  />
  
                  <Kpi
                    rotulo="Para investir"
                    valor={investimento}
                    cor="blue"
                    icone={<IconeTendencia size={19} />}
                    sub={`${percentualInvestimento}% do que sobra`}
                    acao={
                      investimento > 0 || investGuardado > 0 ? (
                        <AcaoGuardar
                          investimento={investimento}
                          jaGuardado={investGuardado}
                          podeGuardar={carregado && !alterado && !travado && mesesComDados.has(mesSelecionado)}
                          travado={travado}
                          onGuardar={guardarInvestimento}
                        />
                      ) : undefined
                    }
                  />
  
                  <Kpi
                    rotulo="Livre para gastar"
                    valor={livre}
                    cor="amber"
                    icone={<IconeRelogio size={19} />}
                    sub={
                      livrePorDia > 0
                        ? `Cerca de ${fmt(livrePorDia)} por dia até o fim do mês`
                        : "Depois de separar o investimento"
                    }
                  />
  
                  {contas.length > 0 && (
                    <Kpi
                      rotulo="Contas a pagar"
                      valor={totalAPagar}
                      cor={vencimentos.length > 0 ? "red" : "teal"}
                      icone={<IconeCalendario size={19} />}
                      progresso={((contas.length - contasPendentes.length) / contas.length) * 100}
                      sub={
                        contasPendentes.length === 0
                          ? "Tudo pago neste mês"
                          : `${contas.length - contasPendentes.length} de ${contas.length} contas fixas pagas`
                      }
                    />
                  )}
  
                  {maiorFatura && (
                    <Kpi
                      rotulo={comCompras.length === 1 ? `Cartão ${maiorFatura.nome}` : "Cartões"}
                      valor={totalCartoes}
                      cor="purple"
                      icone={<MiniCartao tamanho="icone" cor={maiorFatura.config?.cor ?? null} />}
                      progresso={
                        comCompras.length === 1 && maiorFatura.config?.limite
                          ? (maiorFatura.total / maiorFatura.config.limite) * 100
                          : undefined
                      }
                      sub={
                        comCompras.length > 1
                          ? `${comCompras.length} faturas · maior: ${maiorFatura.nome} (${fmt(maiorFatura.total)})`
                          : maiorFatura.config?.limite
                          ? `${((maiorFatura.total / maiorFatura.config.limite) * 100).toFixed(0)}% do limite de ${fmt(maiorFatura.config.limite)}`
                          : `${maiorFatura.compras.length} ${maiorFatura.compras.length === 1 ? "compra" : "compras"} neste mês`
                      }
                    />
                  )}
  
                  {principal && (
                    <Kpi
                      rotulo={`Meta: ${principal.nome}`}
                      valor={principal.alvo}
                      cor="teal"
                      icone={<IconeAlvo size={19} />}
                      progresso={progressoMeta(principal)}
                      sub={`${fmt(principal.guardado)} guardados (${progressoMeta(principal).toFixed(0)}%)${
                        mesesParaMeta > 0 ? ` · cerca de ${mesesParaMeta} ${mesesParaMeta === 1 ? "mês" : "meses"}` : ""
                      }`}
                    />
                  )}
                </div>
              </div>

              <div className="mes-layout">
                <section className="card coluna-numeros">
                  <div className="panel-head">
                    <h2 className="panel-title">Seus números do mês</h2>
                    <p className="panel-sub">
                      {travado ? "Mês concluído: reabra o mês para editar." : "Digite os valores em reais."}
                    </p>
                  </div>

                  <fieldset className="campos-mes" disabled={travado}>
                    <div className="panel-body">
                      <div className="input-section input-section--entrada">
                        <span className="input-section-label">Entrada</span>

                        <RendasFixas
                          rendas={rendasFixas}
                          onAdicionar={adicionarRendaFixa}
                          onEditar={editarRendaFixa}
                          onRemover={removerRendaFixa}
                        />

                        <FontesRenda fontes={rendas} total={renda} onChange={setRendas} onTornarFixa={tornarRendaFixa} />
                      </div>

                      <div className="input-section input-section--saidas">
                        <span className="input-section-label">Saídas</span>

                        <InputField
                          label="Outros gastos fixos"
                          hint="Fixos que não estão nas contas fixas (veja a aba Contas fixas ao lado)."
                          type="number"
                          prefix="R$"
                          placeholder="0,00"
                          value={gastosFixos}
                          onChange={(v) => setGastosFixos(numero(v))}
                        />

                        <InputField
                          label="Gastos variáveis"
                          hint="Mercado, lazer, transporte, compras."
                          type="number"
                          prefix="R$"
                          placeholder="0,00"
                          value={gastosVariaveis}
                          onChange={(v) => setGastosVariaveis(numero(v))}
                        />

                        {totalContas > 0 && (
                          <p className="field-hint">
                            + {fmt(totalContas)} de contas fixas = {fmt(gastosFixos + totalContas)} em gastos fixos.
                          </p>
                        )}
                      </div>

                      <div className="input-section input-section--objetivos">
                        <span className="input-section-label">Objetivos</span>

                        <div className="field">
                          <div className="slider-cabeca">
                            <label htmlFor="percentual-investir">Quanto do que sobra investir</label>
                            <span className="slider-valor">{percentualInvestimento}%</span>
                          </div>

                          <input
                            id="percentual-investir"
                            type="range"
                            className="slider"
                            min={0}
                            max={100}
                            step={1}
                            value={percentualInvestimento}
                            style={{ "--p": `${percentualInvestimento}%` } as React.CSSProperties}
                            onChange={(e) => setPercentualInvestimento(Math.min(100, numero(e.target.value)))}
                          />

                          <div className="chips chips--pequenos" role="group" aria-label="Porcentagens rápidas">
                            {PERCENTUAIS_RAPIDOS.map((p) => (
                              <button
                                key={p}
                                type="button"
                                className="chip-escolha"
                                aria-pressed={percentualInvestimento === p}
                                onClick={() => setPercentualInvestimento(p)}
                              >
                                {p}%
                              </button>
                            ))}
                          </div>

                          <span className="field-hint">
                            {investimento > 0
                              ? `= ${fmt(investimento)} por mês para investir. As metas ficam na aba Metas.`
                              : "Separa essa parte da sobra do mês. As metas ficam na aba Metas."}
                          </span>
                        </div>
                      </div>
                    </div>
                  </fieldset>
                </section>

                <div className="coluna-lancamentos">
                  <Lancamentos
                    abas={[
                      { id: "contas", rotulo: "Contas fixas", quantidade: contas.length, total: totalContas },
                      {
                        id: "cartao",
                        rotulo: "Cartões",
                        quantidade: faturas.reduce((n, f) => n + f.compras.length, 0),
                        total: totalCartoes,
                      },
                      { id: "outros", rotulo: "Outros gastos", quantidade: gastosAvulsos.length, total: somar(gastosAvulsos) },
                    ]}
                    filtro={filtro}
                    onFiltro={setFiltro}
                    conteudo={{
                      contas: (
                        <div className={travado ? "somente-leitura" : undefined}>
                          <PainelContasFixas
                            embutido
                            mes={mesSelecionado}
                            contas={contas}
                            pagos={pagos}
                            ehMesAtual={ehMesAtual}
                            onAdicionar={adicionarConta}
                            onEditar={editarConta}
                            onRemover={removerConta}
                            onPagar={pagar}
                            travado={travado}
                          />
                        </div>
                      ),
                      cartao: (
                        <div className={travado ? "somente-leitura" : undefined}>
                          {cartoes === null ? (
                            <div className="esqueleto esqueleto--bloco" aria-label="Carregando cartões" />
                          ) : (
                            <>
                              <SeletorCartoes
                                itens={faturas.map((f) => ({
                                  nome: f.nome,
                                  cor: f.config?.cor ?? null,
                                  total: f.total,
                                  arquivado: !!f.config?.arquivado,
                                  paga: f.paga,
                                }))}
                                selecionado={faturaAba?.nome ?? null}
                                onSelecionar={setCartaoAba}
                                onAdicionar={podeAdicionarCartao ? () => setFormCartao({ cartao: null }) : undefined}
                              />

                              {faturaAba ? (
                                <ListaGastos
                                  key={faturaAba.nome}
                                  embutido
                                  titulo={`Cartão ${faturaAba.nome}`}
                                  descricao="Compras à vista e parceladas deste mês."
                                  placeholder="Compra no cartão"
                                  vazio="Nenhuma compra neste cartão neste mês."
                                  parcelavel
                                  pessoas={prefs.pessoas}
                                  aprenderDe={todosGastos}
                                  mes={mesSelecionado}
                                  filtro={filtro}
                                  gastos={faturaAba.compras}
                                  extra={(() => {
                                    const f = faturaAba;
                                    const salvo = (cartoes ?? []).find((c) => c.nome === f.nome);
                                    const podeLancar = !!f.config && !f.config.arquivado;
                                    return (
                                      <>
                                        <CartaoInfo
                                          nome={f.nome}
                                          mes={mesSelecionado}
                                          config={f.config}
                                          compras={f.compras}
                                          ehMesAtual={ehMesAtual}
                                          paga={f.paga}
                                          categoriaFiltrada={filtro.categoria}
                                          onPagar={(pago) => pagar(`fatura:${f.nome}`, pago)}
                                          onFiltrarCategoria={(c) =>
                                            setFiltro((x) => ({ ...x, categoria: x.categoria === c ? "" : c }))
                                          }
                                          onConfigurar={salvo ? () => setFormCartao({ cartao: salvo }) : undefined}
                                        />

                                        {podeLancar && (
                                          <ImportarFatura
                                            cartao={f.nome}
                                            mes={mesSelecionado}
                                            existentes={f.compras}
                                            pessoas={prefs.pessoas}
                                            onImportar={(itens, pessoa) => importarFatura(f.nome, itens, pessoa)}
                                          />
                                        )}
                                      </>
                                    );
                                  })()}
                                  onAdicionar={
                                    faturaAba.config && !faturaAba.config.arquivado ? adicionarGasto(faturaAba.nome) : undefined
                                  }
                                  onAdicionarParcelado={
                                    faturaAba.config && !faturaAba.config.arquivado
                                      ? adicionarParcelado(faturaAba.nome)
                                      : undefined
                                  }
                                  onEditar={editarItem}
                                  onRemover={removerItem}
                                />
                              ) : (
                                cartoes.length > 0 && <Vazio texto="Nenhum cartão ativo." />
                              )}
                            </>
                          )}
                        </div>
                      ),
                      outros: (
                        <div className={travado ? "somente-leitura" : undefined}>
                          <ListaGastos
                            embutido
                            titulo="Outros gastos"
                            descricao="Compras avulsas do mês, no dinheiro, Pix ou débito."
                            placeholder="O que você comprou?"
                            vazio="Nenhum gasto anotado neste mês."
                            pessoas={prefs.pessoas}
                            aprenderDe={todosGastos}
                            mes={mesSelecionado}
                            filtro={filtro}
                            gastos={gastosAvulsos}
                            onAdicionar={adicionarGasto(null)}
                            onEditar={editarItem}
                            onRemover={removerItem}
                          />
                        </div>
                      ),
                    }}
                  />
                </div>
              </div>

              <div className="charts-grid">
                <PainelCategorias linhas={linhasCategoria} orcamentos={prefs.orcamentos} />

                {prefs.pessoas.length > 0 && <PainelPessoas linhas={linhasPessoa} />}

                {dadosComparativo !== undefined && (
                  <PainelComparacao
                    atual={{ total: totalGastos, linhas: linhasCategoria }}
                    anterior={dadosComparativo}
                    labelAnterior={labelMes(somarMes(mesSelecionado, -1))}
                  />
                )}

                <PainelProjecao
                  investimento={investimento}
                  falta={faltaMeta}
                  nomeMeta={principal?.nome ?? null}
                  mesesParaMeta={mesesParaMeta}
                  escuro={escuro}
                />
                <PainelEvolucao historico={historico} escuro={escuro} />
              </div>

              <section className="card history-panel">
                <div className="panel-head">
                  <h2 className="panel-title">Meses anteriores</h2>
                  <p className="panel-sub">Clique para abrir um mês.</p>
                </div>

                {historico.length === 0 ? (
                  <div className="history-empty">Nenhum mês salvo ainda.</div>
                ) : (
                  <div className="history-list">
                    {historico.map((item) => {
                      const usado = item.renda > 0 ? Math.min(100, (item.totalGastos / item.renda) * 100) : 0;
                      const passou = passouDoLimite(item.renda, item.totalGastos);

                      return (
                        <button
                          key={item.id}
                          className={`history-item ${item.mesReferencia === mesSelecionado ? "active" : ""}`}
                          onClick={() => mudarMes(item.mesReferencia)}
                        >
                          <span className="history-topo">
                            <span className="history-month">
                              {labelCurto(item.mesReferencia)}
                              {item.concluido && (
                                <span className="history-concluido" role="img" title="Mês concluído" aria-label="concluído">
                                  <IconeCheck size={11} />
                                </span>
                              )}
                            </span>
                            {passou && <span className="history-flag">acima de {LIMITE_GASTOS_PERCENT}%</span>}
                          </span>

                          <span className={`history-saldo ${item.saldo >= 0 ? "positive" : "negative"}`}>
                            {fmt(item.saldo)}
                          </span>

                          <span className="history-barra" aria-hidden="true">
                            <span
                              className={passou ? "history-barra--alerta" : ""}
                              style={{ width: `${usado}%` }}
                            />
                          </span>

                          <span className="history-sub">Gastou {fmt(item.totalGastos)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      </div>

      <BarraInferior aba={aba} onAba={irParaAba} />

      <button
        className="fab"
        onClick={abrirNovoGasto}
        disabled={!carregado}
        aria-label="Lançar um gasto novo"
        title="Novo gasto (N)"
      >
        <IconeMais size={26} />
      </button>

      {aviso && (
        <div key={aviso.id} className={`toast toast--${aviso.tipo}`} role="status">
          <span className="toast-icone">
            {aviso.tipo === "ok" ? <IconeCheck size={16} /> : <IconeAlerta size={16} />}
          </span>
          <span className="toast-texto">
            {/* com "Ocultar valores" ligado, o aviso também esconde as quantias */}
            {ocultar ? aviso.texto.replace(/-?R\$\s?-?[\d.,]+/g, "R$ •••") : aviso.texto}
          </span>
          <button className="toast-x" onClick={() => setAviso(null)} aria-label="Fechar aviso">
            <IconeX size={14} />
          </button>
        </div>
      )}

      {alterado && (
        <div className="barra-salvar" role="status">
          <span className="barra-salvar-texto">
            <span className="save-dot" />
            <span className="so-largo">
              Alterações <strong>não salvas</strong>
            </span>
            {/* celular estreito: texto curto para os botões caberem */}
            <strong className="so-estreito">Não salvo</strong>
          </span>
          <div className="barra-salvar-acoes">
            <button className="btn btn-ghost btn-sm" onClick={descartar} disabled={salvando}>
              Descartar
            </button>
            <button className="btn btn-primary btn-sm" onClick={salvar} disabled={salvando}>
              {salvando ? <span className="btn-spinner" /> : "Salvar"}
            </button>
          </div>
        </div>
      )}

      {pendente && (
        <Modal titulo={`Salvar antes de ${pendente.rotulo}?`} onFechar={() => setPendente(null)}>
          <p className="modal-texto">
            Você alterou os dados de <strong>{labelMes(mesSelecionado)}</strong> e ainda não salvou. Se continuar sem
            salvar, essas alterações serão perdidas.
          </p>

          <div className="modal-acoes">
            <button className="btn btn-primary" onClick={salvarEContinuar} disabled={salvando} data-autofocus>
              {salvando ? "Salvando..." : "Salvar e continuar"}
            </button>
            <button className="btn btn-outline" onClick={continuarSemSalvar} disabled={salvando}>
              Continuar sem salvar
            </button>
          </div>
        </Modal>
      )}

      {fechamentoDe === mesSelecionado && carregado && !travado && (
        <JanelaFechamento
          mes={mesSelecionado}
          resultado={{ renda, totalGastos, saldo, percentGastos, statusLimite }}
          gastosMesAnterior={dadosComparativo ? dadosComparativo.total : null}
          pendencias={pendencias}
          investimento={investimento}
          investimentoGuardado={investGuardado}
          quantidadeContas={contas.length}
          faturas={comCompras.map(({ nome, total, paga }) => ({ nome, total, paga }))}
          atual={{ renda: somar(rendas), gastosFixos, gastosVariaveis, percentualInvestimento, rendas }}
          podeGuardar={!alterado && mesesComDados.has(mesSelecionado)}
          onSalvar={salvar}
          onPagarContas={pagarContasPendentes}
          onPagarFatura={(nome) => pagar(`fatura:${nome}`, true)}
          onGuardar={guardarInvestimento}
          onConcluir={concluirMes}
          onFechar={() => setFechamentoDe(null)}
        />
      )}

      {novoGasto && (
        <NovoGasto
          mes={mesSelecionado}
          ehMesAtual={ehMesAtual}
          cartoes={ativos}
          cartaoInicial={cartaoInicial}
          pessoas={prefs.pessoas}
          aprenderDe={todosGastos}
          onFechar={() => setNovoGasto(false)}
          onAdicionar={lancarRapido}
        />
      )}

      {formCartao && (
        <FormCartao
          inicial={formCartao.cartao}
          corSugerida={proximaCor(cartoes ?? [])}
          nomesExistentes={(cartoes ?? []).map((c) => c.nome)}
          onSalvar={salvarCartao}
          onFechar={() => setFormCartao(null)}
        />
      )}

      {atalhos && <JanelaAtalhos onFechar={() => setAtalhos(false)} />}

      {dialogo}
    </div>
  );
}
