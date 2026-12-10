"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { arredondar, LIMITE_GASTOS_PERCENT, limiteDeGastos, type StatusLimite } from "@/lib/calculos";
import { labelCurto, labelMes } from "@/lib/meses";
import { MAX_PARCELAS, somarMes } from "@/lib/parcelas";
import { MESES_SIMULACAO, simularCompra, valorDaParcela, type BaseMes, type MesSimulado } from "@/lib/simulacao";
import { reduzMovimento } from "./animacao";
import { IconeAlerta, IconeCalculadora, IconeCarteira, IconeCheck, IconeSetaBaixo } from "./icones";
import { Vazio, fmt, numero } from "./ui";

/** Os mesmos nomes do anel do limite em "Este mês". */
const ROTULO_STATUS: Record<StatusLimite, string> = {
  ok: "Dentro do limite",
  atencao: "Perto do limite",
  excedido: "Acima do limite",
  "sem-renda": "Sem renda no mês",
};

/** Reais com o sinal de menos tipográfico (−), que não se solta do valor na quebra de linha. */
const reais = (v: number) => (v < 0 ? `−${fmt(-v)}` : fmt(v));

const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** "dezembro de 2026", para o meio da frase. */
const mesNaFrase = (mes: string) => labelMes(mes).toLowerCase();

const quantosMeses = (n: number) => (n === 1 ? "1 mês" : `${n} meses`);

/** "dez/26, jan/27 e fev/27" */
const listaDeMeses = (lista: MesSimulado[]) => {
  const nomes = lista.map((m) => labelCurto(m.mes));
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : (nomes[0] ?? "");
};

/** Meses que a busca devolveu, com o pedido (mês de início + recarga) que os trouxe. */
interface Bases {
  pedido: string;
  inicio: string;
  bases: BaseMes[] | null;
}

/**
 * "E se eu comprar isso?": mostra, mês a mês, quanto da renda a compra comprometeria e quanto
 * sobraria, com a conta de cada mês aberta na própria linha. Nada é salvo até "Registrar compra".
 */
export function Simulador({
  mesAtual,
  cartao,
  registrar,
  onCadastrarRenda,
}: {
  mesAtual: string;
  cartao: string;
  /** grava a compra parcelada (POST /api/parcelamentos); true se deu certo */
  registrar: (corpo: object) => Promise<boolean>;
  /** leva até a renda fixa em "Este mês" */
  onCadastrarRenda: () => void;
}) {
  const id = useId();
  const campoValor = useRef<HTMLInputElement>(null);
  const campoNome = useRef<HTMLInputElement>(null);
  const botaoOutra = useRef<HTMLButtonElement>(null);

  const [valorTotal, setValorTotal] = useState(0);
  const [parcelasTexto, setParcelasTexto] = useState("1");
  // Hoje o app tem um cartão só. Com mais cartões, passe a lista aqui: o campo já vira escolha entre eles.
  const cartoes = [cartao];
  const [cartaoEscolhido, setCartaoEscolhido] = useState<string | null>(cartao);
  const [mesEscolhido, setMesEscolhido] = useState(mesAtual);
  const [diaADia, setDiaADia] = useState(0);
  const [nome, setNome] = useState("");
  // mês com a conta aberta: undefined = o primeiro da lista, null = nenhum
  const [aberto, setAberto] = useState<string | null | undefined>(undefined);
  const [registrando, setRegistrando] = useState(false);
  const [ok, setOk] = useState("");
  const [erroNome, setErroNome] = useState(false);

  const [dados, setDados] = useState<Bases | null>(null);
  const [recarga, setRecarga] = useState(0);

  // a 1ª parcela é do mês atual em diante (se o dia virou com a tela aberta, acompanha)
  const mesInicio = mesEscolhido < mesAtual ? mesAtual : mesEscolhido;
  const pedido = `${mesInicio}#${recarga}`;

  useEffect(() => {
    let cancelado = false;

    fetch(`/api/simulacao?inicio=${mesInicio}`)
      .then(async (res) => (res.ok ? ((await res.json()).bases as BaseMes[]) : null))
      .catch(() => null)
      .then((bases) => {
        // resposta atrasada de outro pedido é ignorada
        if (!cancelado) setDados({ pedido: `${mesInicio}#${recarga}`, inicio: mesInicio, bases });
      });

    return () => {
      cancelado = true;
    };
  }, [mesInicio, recarga]);

  // depois de registrar, o botão some: o foco vai para "Simular outra compra"
  useEffect(() => {
    if (ok) botaoOutra.current?.focus();
  }, [ok]);

  const carregando = dados?.pedido !== pedido;
  // Enquanto busca outro mês de início, a lista anterior fica na tela, apagada (sem piscar o esqueleto)
  const bases = dados?.bases ?? null;
  const inicioNaTela = dados?.inicio ?? mesInicio;

  const parcelasVazio = parcelasTexto.trim() === "";
  const n = Number(parcelasTexto);
  const parcelasOk = !parcelasVazio && Number.isInteger(n) && n >= 1 && n <= MAX_PARCELAS;

  const sim =
    bases && valorTotal > 0 && parcelasOk
      ? simularCompra(bases, { valorTotal, parcelas: n, mesInicio: inicioNaTela, diaADia })
      : null;

  const mesAberto = sim && aberto !== null ? (sim.meses.find((m) => m.mes === aberto) ?? sim.meses[0])?.mes : undefined;
  const semRenda = sim?.meses.filter((m) => m.percentual === null) ?? [];
  // sem renda em nenhum mês, as barras ficam vazias: legenda e régua não teriam o que explicar
  const algumaRenda = !!sim && semRenda.length < sim.meses.length;
  const concluidos = sim?.meses.filter((m) => m.numeroParcela > 0 && m.concluido) ?? [];
  const algumAcima = sim?.meses.some((m) => m.numeroParcela > 0 && m.status === "excedido") ?? false;
  const resumo = sim ? veredito(sim.meses, sim.cortado) : null;
  const opcoesMes = Array.from({ length: MESES_SIMULACAO }, (_, i) => somarMes(mesAtual, i));

  // O leitor de tela ouve o resumo quando a pessoa para de digitar, não a cada tecla
  const textoResumo = resumo ? `${resumo.titulo}. ${resumo.texto}` : "";
  const [anuncio, setAnuncio] = useState("");
  useEffect(() => {
    const espera = setTimeout(() => setAnuncio(textoResumo), 900);
    return () => clearTimeout(espera);
  }, [textoResumo]);

  const mudar =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setOk("");
    };

  /**
   * Abre (ou fecha) a conta do mês sem a linha tocada sair do lugar quando outra conta fecha acima dela.
   * Se a conta abrir abaixo da dobra (linha tocada lá embaixo na tela), rola só o necessário para ela aparecer.
   */
  const alternar = (mes: string, botao: HTMLElement) => {
    const abrindo = mesAberto !== mes;
    const antes = botao.getBoundingClientRect().top;
    flushSync(() => setAberto(abrindo ? mes : null));
    const deslocou = botao.getBoundingClientRect().top - antes;
    if (Math.abs(deslocou) > 1) window.scrollBy(0, deslocou);
    if (abrindo) {
      botao.parentElement?.scrollIntoView({ block: "nearest", behavior: reduzMovimento() ? "auto" : "smooth" });
    }
  };

  /** Setas, Home e End andam entre os meses da lista. */
  const navegar = (e: React.KeyboardEvent<HTMLOListElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;

    const botoes = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".sim-mes-botao")];
    const atual = botoes.indexOf(document.activeElement as HTMLButtonElement);
    if (atual < 0) return;

    e.preventDefault();
    const destino =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? botoes.length - 1
          : Math.min(botoes.length - 1, Math.max(0, atual + (e.key === "ArrowDown" ? 1 : -1)));
    botoes[destino].focus();
  };

  const registrarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sim || registrando || carregando || concluidos.length > 0 || n < 2) return;

    if (!nome.trim()) {
      setErroNome(true);
      campoNome.current?.focus();
      return;
    }

    setRegistrando(true);
    const deuCerto = await registrar({
      nome: nome.trim(),
      valorParcela: sim.parcela,
      totalParcelas: n,
      parcelaAtual: 1,
      mes: mesInicio,
      cartao: cartaoEscolhido,
      categoria: null,
      pessoa: null,
    });
    setRegistrando(false);

    if (!deuCerto) return;

    setOk(`“${nome.trim()}”: ${n}x de ${fmt(sim.parcela)} a partir de ${mesNaFrase(mesInicio)}.`);
    setNome("");
    setValorTotal(0);
    setAberto(undefined);
    // a compra agora é real: busca de novo para ela entrar como parcela que já existe
    setRecarga((r) => r + 1);
  };

  const simularOutra = () => {
    setOk("");
    campoValor.current?.focus();
  };

  const ajudaParcelas = `${id}-parcelas-ajuda`;
  const erroParcelas = `${id}-parcelas-erro`;
  const ajudaDia = `${id}-dia-ajuda`;
  const erroNomeId = `${id}-nome-erro`;
  const avisoConcluido = `${id}-concluido`;

  return (
    <div className="sim">
      <section className="card sim-form" aria-labelledby={`${id}-titulo-form`}>
        <div className="panel-head panel-head--icone">
          <span className="panel-icone panel-icone--blue" aria-hidden="true">
            <IconeCalculadora size={21} />
          </span>
          <div>
            <h2 className="panel-title" id={`${id}-titulo-form`}>
              Qual compra você quer simular?
            </h2>
            <p className="panel-sub">É só um “e se”: nada é salvo. Mudanças ainda não salvas em Este mês ficam de fora.</p>
          </div>
        </div>

        <div className="panel-body sim-form-corpo">
          <div className="sim-campos">
            <div className="field sim-campo--valor">
              <label htmlFor={`${id}-valor`}>Valor total</label>
              <div className="input-wrap input-wrap--valor">
                <span className="input-affix">R$</span>
                <input
                  ref={campoValor}
                  id={`${id}-valor`}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0,00"
                  autoComplete="off"
                  value={valorTotal || ""}
                  onChange={(e) => mudar(setValorTotal)(numero(e.target.value))}
                />
              </div>
            </div>

            <div className="field sim-campo--parcelas">
              <label htmlFor={`${id}-parcelas`}>Parcelas</label>
              <div className={`input-wrap ${parcelasOk || parcelasVazio ? "" : "input-wrap--erro"}`}>
                <input
                  id={`${id}-parcelas`}
                  type="number"
                  min={1}
                  max={MAX_PARCELAS}
                  step={1}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-invalid={(!parcelasOk && !parcelasVazio) || undefined}
                  aria-describedby={parcelasOk || parcelasVazio ? ajudaParcelas : erroParcelas}
                  value={parcelasTexto}
                  onChange={(e) => mudar(setParcelasTexto)(e.target.value)}
                />
                <span className="input-affix end" aria-hidden="true">
                  x
                </span>
              </div>
              {parcelasOk || parcelasVazio ? (
                <span id={ajudaParcelas} className="field-hint sim-previa">
                  {!parcelasOk ? (
                    `De 1 a ${MAX_PARCELAS}`
                  ) : n === 1 ? (
                    "1 = à vista"
                  ) : (
                    <>
                      {n}x de <b>{valorTotal > 0 ? fmt(valorDaParcela(valorTotal, n)) : "R$ …"}</b>
                    </>
                  )}
                </span>
              ) : (
                <span id={erroParcelas} className="field-hint field-hint--erro" role="alert">
                  Use de 1 a {MAX_PARCELAS}.
                </span>
              )}
            </div>

            <div className="field sim-campo--mes">
              <label htmlFor={`${id}-mes`}>{n === 1 ? "Mês da compra" : "Mês da 1ª parcela"}</label>
              <select
                id={`${id}-mes`}
                className="select-categoria sim-select"
                value={mesInicio}
                onChange={(e) => mudar(setMesEscolhido)(e.target.value)}
              >
                {opcoesMes.map((m) => (
                  <option key={m} value={m}>
                    {labelMes(m)}
                  </option>
                ))}
              </select>
            </div>

            <CampoCartao cartoes={cartoes} valor={cartaoEscolhido} onChange={mudar(setCartaoEscolhido)} />

            <div className="field sim-campo--dia">
              <label htmlFor={`${id}-dia`}>
                Dia a dia por mês <span className="sim-opcional">(opcional)</span>
              </label>
              <div className="input-wrap">
                <span className="input-affix">R$</span>
                <input
                  id={`${id}-dia`}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0,00"
                  autoComplete="off"
                  aria-describedby={ajudaDia}
                  value={diaADia || ""}
                  onChange={(e) => mudar(setDiaADia)(numero(e.target.value))}
                />
              </div>
              <span id={ajudaDia} className="field-hint">
                Mercado, transporte etc. Se o mês já tiver mais que isso lançado, vale o lançado.
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="card sim-resultado" aria-labelledby={`${id}-titulo-meses`} aria-busy={carregando}>
        <div className="panel-head">
          <h2 className="panel-title" id={`${id}-titulo-meses`}>
            Mês a mês
            {sim && (
              <span className="panel-badge sim-badge">
                {n === 1 ? `À vista: ${fmt(sim.parcela)}` : `${n}x de ${fmt(sim.parcela)}`}
              </span>
            )}
          </h2>
          <p className="panel-sub">
            {sim
              ? "A barra é a renda do mês inteira. Escolha um mês para ver a conta."
              : "Quanto da renda fica comprometido e quanto sobra em cada mês."}
          </p>
        </div>

        <p className="sim-oculto" aria-live="polite">
          {anuncio}
        </p>

        {!bases ? (
          carregando ? (
            <div className="sim-corpo sim-esqueleto" aria-label="Carregando os meses">
              <span className="esqueleto" />
              <span className="esqueleto" />
              <span className="esqueleto" />
            </div>
          ) : (
            <div className="sim-corpo">
              <p className="auth-msg error" role="alert">
                Não foi possível carregar os meses.{" "}
                <button type="button" className="link-btn" onClick={() => setRecarga((r) => r + 1)}>
                  Tentar de novo
                </button>
              </p>
            </div>
          )
        ) : !sim ? (
          <Vazio
            texto={
              parcelasOk
                ? "Digite o valor da compra para ver quanto ela pesa em cada mês."
                : parcelasVazio
                  ? "Digite em quantas parcelas, de 1 a 60."
                  : `Escolha de 1 a ${MAX_PARCELAS} parcelas para ver mês a mês.`
            }
          />
        ) : (
          <div className={`sim-corpo ${carregando ? "sim-corpo--carregando" : ""}`}>
            {resumo && (
              <div className={`sim-veredito sim-veredito--${resumo.status}`}>
                <span className="sim-veredito-icone" aria-hidden="true">
                  {resumo.status === "ok" ? (
                    <IconeCheck size={19} />
                  ) : resumo.status === "sem-renda" ? (
                    <IconeCarteira size={19} />
                  ) : (
                    <IconeAlerta size={19} />
                  )}
                </span>
                <p className="sim-veredito-texto">
                  <strong>{resumo.titulo}</strong>
                  <span className="sim-veredito-detalhe">{resumo.texto}</span>
                  {resumo.status === "sem-renda" && (
                    <>
                      {" "}
                      <button type="button" className="link-btn" onClick={onCadastrarRenda}>
                        Cadastrar renda fixa
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}

            {semRenda.length > 0 && resumo?.status !== "sem-renda" && (
              <p className="sim-nota">
                {semRenda.length === 1
                  ? `${labelMes(semRenda[0].mes)} está sem renda cadastrada: nele`
                  : `${semRenda.length} meses estão sem renda cadastrada: neles`}{" "}
                não dá para calcular quanto da renda fica comprometido.{" "}
                <button type="button" className="link-btn" onClick={onCadastrarRenda}>
                  Cadastrar renda fixa
                </button>
              </p>
            )}

            {algumaRenda && (
              <ul className="sim-legenda" aria-hidden="true">
                <li>
                  <span className="sim-cor sim-cor--base" />
                  Já comprometido
                </li>
                <li>
                  <span className="sim-cor sim-cor--nova" />
                  Esta compra
                </li>
              </ul>
            )}

            <div className="sim-tabela">
              <div className={`sim-eixo ${algumaRenda ? "" : "sim-eixo--sem-barra"}`} aria-hidden="true">
                <span className="sim-eixo-barra">
                  {algumaRenda && (
                    <>
                      <span className="sim-eixo-limite" style={{ left: `${LIMITE_GASTOS_PERCENT}%` }}>
                        Limite {LIMITE_GASTOS_PERCENT}%
                      </span>
                      <span className="sim-eixo-fim">
                        100%<span className="sim-eixo-fim-extra"> da renda</span>
                      </span>
                    </>
                  )}
                </span>
                <span className="sim-eixo-col sim-eixo-col--pct">% da renda</span>
                <span className="sim-eixo-col sim-eixo-col--sobra">Sobra</span>
              </div>

              <ol className="sim-lista" onKeyDown={navegar}>
                {sim.meses.map((m) => (
                  <LinhaMes
                    key={m.mes}
                    m={m}
                    total={n}
                    aberto={mesAberto === m.mes}
                    botaoId={`${id}-mes-${m.mes}`}
                    contaId={`${id}-conta-${m.mes}`}
                    onAlternar={(botao) => alternar(m.mes, botao)}
                  >
                    <CalculoAberto m={m} total={n} diaADia={diaADia} onCadastrarRenda={onCadastrarRenda} />
                  </LinhaMes>
                ))}
              </ol>
            </div>

            {sim.cortado && (
              <p className="sim-nota">
                Mostrando {sim.meses.length} dos {n} meses da compra.
              </p>
            )}
          </div>
        )}
      </section>

      {(sim || ok) && (
        <section
          className={`card sim-registrar ${!ok && n === 1 ? "sim-registrar--so-aviso" : ""}`}
          aria-labelledby={`${id}-titulo-registrar`}
        >
          <div className="panel-head">
            <h2 className="panel-title" id={`${id}-titulo-registrar`}>
              {ok ? "Compra registrada" : n === 1 ? "Compra à vista" : "Gostou? Registre a compra"}
            </h2>
            {!ok && (
              <p className="panel-sub">
                {n === 1
                  ? "Não vira parcelamento: quando comprar, lance o gasto em Este mês."
                  : "Vira uma compra parcelada de verdade, como as que você lança em Este mês."}
              </p>
            )}
          </div>

          {/* sempre na página (fora do fluxo), para o leitor de tela anunciar quando a compra é registrada */}
          <p role="status" className="sim-oculto">
            {ok && `Compra registrada. ${ok}`}
          </p>

          {(ok || (sim && n > 1)) && (
            <div className="panel-body">
              {ok && (
                <div className="sim-feito">
                  <p className="sim-feito-texto">
                    <IconeCheck size={18} />
                    <span>{ok} Ela já entra na conta de cada mês.</span>
                  </p>
                  <button ref={botaoOutra} type="button" className="btn btn-outline" onClick={simularOutra}>
                    Simular outra compra
                  </button>
                </div>
              )}

              {!ok && sim && n > 1 && (
                <form className="sim-registrar-form" onSubmit={registrarCompra} noValidate>
                  <div className="field">
                    <label htmlFor={`${id}-nome`}>O que você vai comprar?</label>
                    <div className={`input-wrap ${erroNome ? "input-wrap--erro" : ""}`}>
                      <input
                        ref={campoNome}
                        id={`${id}-nome`}
                        type="text"
                        maxLength={80}
                        autoComplete="off"
                        placeholder="Ex.: Geladeira"
                        aria-invalid={erroNome || undefined}
                        aria-describedby={erroNome ? erroNomeId : undefined}
                        value={nome}
                        onChange={(e) => {
                          setNome(e.target.value);
                          setErroNome(false);
                        }}
                      />
                    </div>
                    {erroNome && (
                      <span id={erroNomeId} className="field-hint field-hint--erro" role="alert">
                        Diga o que você vai comprar.
                      </span>
                    )}
                  </div>

                  <p className="sim-resumo-compra">
                    <b>
                      {n}x de {fmt(sim.parcela)}
                    </b>
                    , com a 1ª parcela em {mesNaFrase(mesInicio)}
                    {cartaoEscolhido ? `, no ${cartaoEscolhido}` : ", sem cartão"}.
                    {sim.totalRegistrado !== valorTotal &&
                      ` Total registrado: ${fmt(sim.totalRegistrado)}, por causa do arredondamento dos centavos.`}
                  </p>

                  {concluidos.length > 0 && (
                    <p className="sim-aviso" id={avisoConcluido}>
                      <IconeAlerta size={17} />
                      <span>
                        {concluidos.length === 1
                          ? `${labelMes(concluidos[0].mes)} está concluído.`
                          : `${listaDeMeses(concluidos)} estão concluídos.`}{" "}
                        Para registrar, reabra o mês em Este mês.
                      </span>
                    </p>
                  )}

                  {algumAcima && (
                    <p className="field-hint">
                      Como algum mês passa do limite, você pode receber o e-mail de aviso de limite (se ele estiver
                      ligado nas Preferências).
                    </p>
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={registrando || carregando || concluidos.length > 0}
                    aria-describedby={concluidos.length > 0 ? avisoConcluido : undefined}
                  >
                    {registrando ? "Registrando..." : "Registrar compra"}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Em qual cartão a compra cai (ou em nenhum). Hoje o app tem um cartão; com mais, cada um vira uma
 * opção, e acima de 3 o campo vira uma lista de seleção.
 */
function CampoCartao({
  cartoes,
  valor,
  onChange,
}: {
  cartoes: string[];
  valor: string | null;
  onChange: (cartao: string | null) => void;
}) {
  const id = useId();
  const opcoes: { valor: string | null; rotulo: string }[] = [
    ...cartoes.map((c) => ({ valor: c, rotulo: c })),
    { valor: null, rotulo: "Sem cartão" },
  ];

  if (cartoes.length > 3) {
    return (
      <div className="field sim-campo--cartao">
        <label htmlFor={`${id}-cartao`}>Cartão</label>
        <select
          id={`${id}-cartao`}
          className="select-categoria sim-select"
          value={valor ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
        >
          {opcoes.map((o) => (
            <option key={o.rotulo} value={o.valor ?? ""}>
              {o.rotulo}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <fieldset className="sim-cartao sim-campo--cartao">
      <legend className="field-label">Cartão</legend>
      <div className="segmentos">
        {opcoes.map((o) => (
          <label key={o.rotulo} className="segmento">
            <input
              type="radio"
              className="sim-oculto"
              name={`${id}-cartao`}
              checked={valor === o.valor}
              onChange={() => onChange(o.valor)}
            />
            {o.rotulo}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Resumo da simulação: cabe no limite? Qual o mês mais apertado? */
function veredito(meses: MesSimulado[], cortado: boolean): { status: StatusLimite; titulo: string; texto: string } {
  const comCompra = meses.filter((m) => m.numeroParcela > 0);
  const medidos = comCompra.filter((m) => m.percentual !== null);
  const acima = medidos.filter((m) => m.status === "excedido");
  const perto = medidos.filter((m) => m.status === "atencao");
  const pior = medidos.reduce<MesSimulado | undefined>(
    (a, m) => (!a || (m.percentual ?? 0) > (a.percentual ?? 0) ? m : a),
    undefined
  );
  const umMes = comCompra.length === 1;

  if (!pior) {
    return {
      status: "sem-renda",
      titulo: umMes ? "Sem renda cadastrada no mês" : "Sem renda cadastrada nesses meses",
      texto: "Sem a renda, não dá para saber quanto dela a compra ocupa.",
    };
  }

  const todos =
    medidos.length < comCompra.length ? "todos os meses com renda" : cortado ? "todos os meses mostrados" : "todos os meses";
  const sobra = pior.sobra < 0 ? `faltam ${fmt(-pior.sobra)}` : `sobram ${fmt(pior.sobra)}`;
  const detalhe = `${umMes ? `Em ${mesNaFrase(pior.mes)}` : `O mês mais apertado é ${mesNaFrase(pior.mes)}`}: ${pct(
    pior.percentual ?? 0
  )} da renda comprometida e ${sobra}.`;

  if (acima.length > 0) {
    const quais =
      !umMes && acima.length < medidos.length && acima.length <= 4 ? `Acima do limite: ${listaDeMeses(acima)}. ` : "";
    return {
      status: "excedido",
      titulo: umMes
        ? "Passa do limite do mês"
        : acima.length === medidos.length
          ? `Passa do limite em ${todos}`
          : `Passa do limite em ${quantosMeses(acima.length)}`,
      texto: quais + detalhe,
    };
  }

  if (perto.length > 0) {
    return {
      status: "atencao",
      titulo: umMes ? "Cabe, mas fica perto do limite" : `Cabe, mas fica perto do limite em ${quantosMeses(perto.length)}`,
      texto: detalhe,
    };
  }

  return { status: "ok", titulo: umMes ? "Cabe no limite do mês" : `Cabe no limite em ${todos}`, texto: detalhe };
}

/**
 * Uma linha da linha do tempo: mês, barra da renda (cinza = já comprometido, índigo = esta compra,
 * vazio = o que sobra) com a marca do limite, % e sobra. Tocada, abre a conta do mês logo abaixo.
 */
function LinhaMes({
  m,
  total,
  aberto,
  botaoId,
  contaId,
  onAlternar,
  children,
}: {
  m: MesSimulado;
  total: number;
  aberto: boolean;
  botaoId: string;
  contaId: string;
  onAlternar: (botao: HTMLElement) => void;
  /** a conta do mês, mostrada quando a linha está aberta */
  children: React.ReactNode;
}) {
  const semRenda = m.percentual === null;
  // a barra vai até 100% da renda; acima disso fica cheia (o número mostra o valor real)
  const escala = (v: number) => (m.renda > 0 ? Math.min(100, Math.max(0, (v / m.renda) * 100)) : 0);
  const base = escala(m.comprometido - m.parcelaNova);
  const nova = Math.max(0, escala(m.comprometido) - base);

  return (
    <li className={`sim-mes ${aberto ? "sim-mes--aberto" : ""}`}>
      <button
        type="button"
        id={botaoId}
        className="sim-mes-botao"
        aria-expanded={aberto}
        aria-controls={aberto ? contaId : undefined}
        onClick={(e) => onAlternar(e.currentTarget)}
      >
        {/* o leitor de tela ouve "Dezembro de 2026, parcela 1 de 10, ..." em vez de "dez barra 26" */}
        <strong className="sim-mes-nome">
          <span aria-hidden="true">{labelCurto(m.mes)}</span>
          <span className="sim-oculto">{labelMes(m.mes)}, </span>
        </strong>
        <span className="sim-mes-sub">
          {m.numeroParcela && total === 1 ? (
            <>
              à vista<span className="sim-oculto">, </span>
            </>
          ) : m.numeroParcela ? (
            <>
              <span aria-hidden="true">
                parcela {m.numeroParcela}/{total}
              </span>
              <span className="sim-oculto">
                parcela {m.numeroParcela} de {total},{" "}
              </span>
            </>
          ) : (
            <>
              compra quitada<span className="sim-oculto">, </span>
            </>
          )}
        </span>

        <span className={`sim-barra ${semRenda ? "sim-barra--sem-renda" : ""}`} aria-hidden="true">
          {base > 0 && (
            <span className={`sim-barra-base ${nova > 0 ? "" : "sim-barra-ponta"}`} style={{ width: `${base}%` }} />
          )}
          {nova > 0 && (
            <span
              className={`sim-barra-nova ${base > 0 ? "" : "sim-barra-inicio"}`}
              style={{ left: `${base}%`, width: `${nova}%` }}
            />
          )}
          {!semRenda && <span className="sim-barra-limite" style={{ left: `${LIMITE_GASTOS_PERCENT}%` }} />}
        </span>

        <span className={`sim-mes-pct ${semRenda ? "sim-mes-pct--sem-renda" : ""}`}>
          {semRenda ? (
            <>
              sem renda<span className="sim-oculto">, </span>
            </>
          ) : (
            <>
              {pct(m.percentual ?? 0)}
              <span className="sim-oculto"> da renda comprometida, </span>
            </>
          )}
        </span>
        <span className={`sim-mes-sobra ${m.sobra < 0 ? "sim-negativo" : ""}`}>
          <span className="sim-mes-sobra-rotulo">sobra </span>
          {reais(m.sobra)}
          <span className="sim-oculto">. </span>
        </span>

        <span className="sim-mes-tags">
          {(m.status === "atencao" || m.status === "excedido") && (
            <span className={`sim-tag sim-tag--${m.status}`}>
              {m.status === "excedido" ? <IconeAlerta size={13} /> : <span className="sim-tag-ponto" />}
              {ROTULO_STATUS[m.status]}
              <span className="sim-oculto">. </span>
            </span>
          )}
          {m.concluido && (
            <span className="sim-tag">
              <IconeCheck size={13} />
              Concluído
              <span className="sim-oculto">. </span>
            </span>
          )}
          {m.parcelasQueAcabam.map((nome, i) => (
            <span key={`${nome}-${i}`} className="sim-tag sim-tag--acaba" title={`Última parcela de ${nome}`}>
              <span className="sim-tag-texto">Última parcela: {nome}</span>
              <span className="sim-oculto">. </span>
            </span>
          ))}
        </span>

        <span className="sim-mes-seta" aria-hidden="true">
          <IconeSetaBaixo size={18} />
        </span>
      </button>

      {aberto && (
        <div className="sim-conta" id={contaId}>
          {children}
        </div>
      )}
    </li>
  );
}

/** A conta do mês aberto: renda − já comprometido − esta compra = sobra, nas cores da barra. */
function CalculoAberto({
  m,
  total,
  diaADia,
  onCadastrarRenda,
}: {
  m: MesSimulado;
  total: number;
  diaADia: number;
  onCadastrarRenda: () => void;
}) {
  const variavel = Math.max(m.variaveis, diaADia);
  const usouDiaADia = diaADia > m.variaveis;
  const jaComprometido = arredondar(m.comprometido - m.parcelaNova);
  const limite = limiteDeGastos(m.renda);
  const folga = arredondar(limite - m.comprometido);

  const itens: [string, number, string?][] = [
    ["Contas fixas", m.contasFixas],
    ["Outros gastos fixos", m.outrosFixos],
    [
      usouDiaADia ? "Dia a dia previsto" : "Variáveis e compras lançadas",
      variavel,
      usouDiaADia ? `no lugar dos ${fmt(m.variaveis)} lançados` : undefined,
    ],
    ["Parcelas que já existem", m.parcelas],
  ];

  return (
    <>
      <h3 className="sim-oculto">A conta de {mesNaFrase(m.mes)}</h3>

      <dl className="sim-conta-lista">
        <div className="sim-conta-linha sim-conta-linha--renda">
          <dt>Renda do mês</dt>
          <dd>{fmt(m.renda)}</dd>
        </div>

        <div className="sim-conta-linha sim-conta-linha--grupo">
          <dt>
            <span className="sim-cor sim-cor--base" aria-hidden="true" />− Já comprometido
          </dt>
          <dd>{fmt(jaComprometido)}</dd>
        </div>

        {itens.map(([rotulo, valor, obs]) => (
          <div key={rotulo} className="sim-conta-linha sim-conta-linha--item">
            <dt>
              {rotulo}
              {obs && <small>{obs}</small>}
            </dt>
            <dd>{fmt(valor)}</dd>
          </div>
        ))}

        <div className="sim-conta-linha sim-conta-linha--grupo">
          <dt>
            <span className="sim-cor sim-cor--nova" aria-hidden="true" />− Esta compra
            <small>
              {!m.numeroParcela ? (
                "já quitada"
              ) : total === 1 ? (
                "à vista"
              ) : (
                <>
                  <span aria-hidden="true">
                    parcela {m.numeroParcela}/{total}
                  </span>
                  <span className="sim-oculto">
                    parcela {m.numeroParcela} de {total}
                  </span>
                </>
              )}
            </small>
          </dt>
          <dd>{fmt(m.parcelaNova)}</dd>
        </div>

        <div className={`sim-conta-linha sim-conta-linha--total ${m.sobra < 0 ? "sim-negativo" : ""}`}>
          <dt>= Sobra</dt>
          <dd>{reais(m.sobra)}</dd>
        </div>
      </dl>

      {m.percentual === null ? (
        <p className="sim-conta-nota">
          <IconeCarteira size={16} />
          <span>
            Sem renda cadastrada neste mês: não dá para calcular a porcentagem.{" "}
            <button type="button" className="link-btn" onClick={onCadastrarRenda}>
              Cadastrar renda fixa
            </button>
          </span>
        </p>
      ) : (
        <p className={`sim-conta-nota sim-conta-nota--${m.status}`}>
          {m.status === "ok" ? <IconeCheck size={16} /> : <IconeAlerta size={16} />}
          <span>
            <b>{ROTULO_STATUS[m.status]}:</b> {pct(m.percentual)} da renda comprometida.{" "}
            {folga > 0
              ? `Ainda pode gastar ${fmt(folga)} até o limite de ${LIMITE_GASTOS_PERCENT}% (${fmt(limite)}).`
              : folga === 0
                ? `Chega exatamente ao limite de ${LIMITE_GASTOS_PERCENT}% (${fmt(limite)}).`
                : `${fmt(-folga)} acima do limite de ${LIMITE_GASTOS_PERCENT}% (${fmt(limite)}).`}
          </span>
        </p>
      )}
    </>
  );
}
