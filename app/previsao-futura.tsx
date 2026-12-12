"use client";

import { useEffect, useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TAXA_MENSAL, arredondar } from "@/lib/calculos";
import { labelCurto, labelMes } from "@/lib/meses";
import { mesQueAtingeMetas, preverFuturo } from "@/lib/previsao-futura";
import type { ContaFixaMes, ParcelamentoMes } from "@/lib/resumo-mes";
import { CustomTooltip, Degrade, TabelaGrafico, tema } from "./graficos";
import { IconeAlerta, IconeTendencia } from "./icones";
import { fmt, numero } from "./ui";

interface DadosPrevisao {
  rendasFixas: ContaFixaMes[];
  contas: ContaFixaMes[];
  parcelamentos: ParcelamentoMes[];
  metas: { id: number; nome: string; alvo: number; guardado: number }[];
  guardadoHoje: number;
  diaADia: number;
  percentual: number;
  mesesNaMedia: number;
}

/** Eixo em milhares com 1 casa ("3,4k"), para valores próximos não virarem o mesmo rótulo. */
const eixoMil = (v: number) =>
  Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(v);

/** Reais com o sinal de menos tipográfico (−). */
const reais = (v: number) => (v < 0 ? `−${fmt(-v)}` : fmt(v));

/**
 * "E daqui pra frente?": sobra e guardado previstos mês a mês, com o que já está cadastrado
 * (renda fixa, contas fixas e parcelas) e um dia a dia estimado. Nada é salvo.
 */
export function PainelPrevisao({ mesAtual, escuro }: { mesAtual: string; escuro: boolean }) {
  const id = useId();
  const idGrafico = id.replace(/[^a-zA-Z0-9_-]/g, "");
  const c = tema(escuro);

  const [dados, setDados] = useState<DadosPrevisao | null | "erro">(null);
  const [recarga, setRecarga] = useState(0);
  const [meses, setMeses] = useState(12);
  // null = usar o valor sugerido pelos dados
  const [diaADia, setDiaADia] = useState<number | null>(null);
  const [percentual, setPercentual] = useState<number | null>(null);

  useEffect(() => {
    let cancelado = false;
    fetch(`/api/previsao?inicio=${mesAtual}`)
      .then(async (res) => (res.ok ? ((await res.json()) as DadosPrevisao) : "erro" as const))
      .catch(() => "erro" as const)
      .then((d) => {
        if (!cancelado) setDados(d);
      });
    return () => {
      cancelado = true;
    };
  }, [mesAtual, recarga]);

  const cabecalho = (
    <div className="panel-head panel-head--icone">
      <span className="panel-icone panel-icone--teal" aria-hidden="true">
        <IconeTendencia size={21} />
      </span>
      <div>
        <h2 className="panel-title" id={`${id}-titulo`}>
          Previsão
        </h2>
        <p className="panel-sub">
          Quanto deve sobrar e quanto você teria guardado nos próximos meses, se tudo seguir como está. É uma
          estimativa: nada é salvo.
        </p>
      </div>
    </div>
  );

  if (dados === null || dados === "erro") {
    return (
      <section className="card" aria-labelledby={`${id}-titulo`} aria-busy={dados === null}>
        {cabecalho}
        <div className="panel-body">
          {dados === null ? (
            <div className="sim-esqueleto" aria-label="Carregando a previsão">
              <span className="esqueleto" />
              <span className="esqueleto" />
            </div>
          ) : (
            <p className="auth-msg error" role="alert">
              Não foi possível carregar a previsão.{" "}
              <button type="button" className="link-btn" onClick={() => setRecarga((r) => r + 1)}>
                Tentar de novo
              </button>
            </p>
          )}
        </div>
      </section>
    );
  }

  // a média vem com várias casas (ex.: 4742,4); arredonda para centavos
  const dia = diaADia ?? arredondar(dados.diaADia);
  const pctGuardar = Math.min(100, percentual ?? dados.percentual);
  const serie = preverFuturo({ ...dados, inicio: mesAtual, meses, diaADia: dia, percentual: pctGuardar });
  const metas = mesQueAtingeMetas(serie, dados.metas).filter((m) => !m.jaAtingida);
  const ultimo = serie.at(-1)!;
  const negativos = serie.filter((m) => m.sobra < 0);
  const semRenda = serie.every((m) => m.renda === 0);
  const pontos = serie.map((m) => ({ mes: labelCurto(m.mes), "Guardado previsto": m.guardado }));

  return (
    <section className="card prev" aria-labelledby={`${id}-titulo`}>
      {cabecalho}

      <div className="panel-body prev-corpo">
        <div className="prev-destaque" aria-live="polite">
          <p>
            Em {labelMes(ultimo.mes).toLowerCase()}, o guardado chega a{" "}
            <strong className="valor-oculto">{fmt(ultimo.guardado)}</strong> (hoje:{" "}
            <span className="valor-oculto">{fmt(dados.guardadoHoje)}</span>).
          </p>
          {metas.length > 0 && (
            <ul className="prev-metas">
              {metas.map((m) => (
                <li key={m.id}>
                  <b>{m.nome}</b>:{" "}
                  {m.mes ? `atingida em ${labelMes(m.mes).toLowerCase()}` : `não chega em ${meses} meses`}
                </li>
              ))}
            </ul>
          )}
          {metas.length > 0 && (
            <p className="field-hint">As metas entram na ordem em que foram criadas, somando os alvos.</p>
          )}
        </div>

        {semRenda && (
          <p className="sim-nota">Sem renda fixa cadastrada: a previsão considera renda zero.</p>
        )}
        {negativos.length > 0 && !semRenda && (
          <p className="sim-aviso">
            <IconeAlerta size={17} aria-hidden="true" />
            <span>
              {negativos.length === 1 ? "Em 1 mês" : `Em ${negativos.length} de ${serie.length} meses`} falta dinheiro
              para as contas. O guardado não entra para cobrir.
            </span>
          </p>
        )}

        <div className="prev-controles">
          <div className="field">
            <span className="prev-rotulo" id={`${id}-periodo`}>
              Período
            </span>
            <div className="segmentos" role="radiogroup" aria-labelledby={`${id}-periodo`}>
              {[12, 24].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={meses === n}
                  className="segmento"
                  onClick={() => setMeses(n)}
                >
                  {n} meses
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor={`${id}-dia`}>Dia a dia por mês</label>
            <div className="input-wrap">
              <span className="input-affix">R$</span>
              <input
                id={`${id}-dia`}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                autoComplete="off"
                aria-describedby={`${id}-dia-ajuda`}
                value={diaADia === null ? (dia ? dia.toFixed(2) : "") : diaADia || ""}
                placeholder="0,00"
                onChange={(e) => setDiaADia(numero(e.target.value))}
              />
            </div>
            <span id={`${id}-dia-ajuda`} className="field-hint">
              {dados.mesesNaMedia > 0
                ? `${diaADia === null ? `${fmt(dia)}: média` : "A média é"} de variáveis e compras ${dados.mesesNaMedia === 1 ? "do último mês salvo" : `dos últimos ${dados.mesesNaMedia} meses salvos`}${diaADia === null ? "" : ` (${fmt(arredondar(dados.diaADia))})`}.`
                : "Sem mês salvo para tirar a média: digite quanto costuma gastar."}
            </span>
          </div>

          <div className="field">
            <label htmlFor={`${id}-pct`}>Guardar da sobra</label>
            <div className="input-wrap">
              <input
                id={`${id}-pct`}
                type="number"
                min={0}
                max={100}
                step={1}
                inputMode="numeric"
                autoComplete="off"
                aria-describedby={`${id}-pct-ajuda`}
                value={pctGuardar || ""}
                placeholder="0"
                onChange={(e) => setPercentual(Math.min(100, numero(e.target.value)))}
              />
              <span className="input-affix end" aria-hidden="true">
                %
              </span>
            </div>
            <span id={`${id}-pct-ajuda`} className="field-hint">
              Rendendo {(TAXA_MENSAL * 100).toLocaleString("pt-BR")}% ao mês.
            </span>
          </div>
        </div>

        <div className="grafico">
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={pontos} margin={{ top: 8, right: 16, left: -6, bottom: 8 }}>
              <Degrade id={`${idGrafico}-prev`} cor={c.verde} />
              <CartesianGrid stroke={c.grade} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="mes" tick={c.eixo} axisLine={false} tickLine={false} minTickGap={12} />
              <YAxis tick={c.eixo} axisLine={false} tickLine={false} tickFormatter={eixoMil} />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="Guardado previsto"
                stroke={c.verde}
                strokeWidth={2}
                fill={`url(#${idGrafico}-prev)`}
                dot={{ r: 3, fill: c.verde, strokeWidth: 0 }}
                activeDot={{ r: 5, strokeWidth: 0 }}
              />
            </AreaChart>
          </ResponsiveContainer>
          <TabelaGrafico
            legenda="Previsão de sobra e guardado por mês"
            colunas={["Mês", "Sobra prevista", "Guardado previsto"]}
            linhas={serie.map((m) => [labelMes(m.mes), m.sobra, m.guardado])}
          />
        </div>

        <h3 className="prev-subtitulo">Mês a mês</h3>
        <ul className="prev-lista">
          {serie.map((m, i) => (
            <li key={m.mes}>
              <details className="prev-mes">
                <summary>
                  <span className="prev-mes-nome">
                    <span aria-hidden="true">{labelCurto(m.mes)}</span>
                    <span className="sim-oculto">{labelMes(m.mes)}</span>
                  </span>
                  <span className={`prev-mes-valor ${m.sobra < 0 ? "sim-negativo" : ""}`}>
                    <small>{m.sobra < 0 ? "falta " : "sobra "}</small>
                    {fmt(Math.abs(m.sobra))}
                  </span>
                  <span className="prev-mes-valor">
                    <small>guardado </small>
                    {fmt(m.guardado)}
                  </span>
                </summary>

                <dl className="sim-conta-lista prev-conta">
                  <div className="sim-conta-linha sim-conta-linha--renda">
                    <dt>Renda fixa</dt>
                    <dd>{fmt(m.renda)}</dd>
                  </div>
                  <div className="sim-conta-linha sim-conta-linha--item">
                    <dt>− Contas fixas</dt>
                    <dd>{fmt(m.contasFixas)}</dd>
                  </div>
                  <div className="sim-conta-linha sim-conta-linha--item">
                    <dt>− Parcelas que já existem</dt>
                    <dd>{fmt(m.parcelas)}</dd>
                  </div>
                  <div className="sim-conta-linha sim-conta-linha--item">
                    <dt>− Dia a dia</dt>
                    <dd>{fmt(m.diaADia)}</dd>
                  </div>
                  <div className={`sim-conta-linha sim-conta-linha--total ${m.sobra < 0 ? "sim-negativo" : ""}`}>
                    <dt>= Sobra</dt>
                    <dd>{reais(m.sobra)}</dd>
                  </div>
                  <div className="sim-conta-linha sim-conta-linha--item">
                    <dt>
                      Guardado antes{" "}
                      <small>+ {(TAXA_MENSAL * 100).toLocaleString("pt-BR")}% de rendimento</small>
                    </dt>
                    <dd>{fmt(i === 0 ? dados.guardadoHoje : serie[i - 1].guardado)}</dd>
                  </div>
                  <div className="sim-conta-linha sim-conta-linha--item">
                    <dt>
                      + Guardar {pctGuardar}% da sobra
                      {m.sobra < 0 && <small>sobra negativa: nada a guardar</small>}
                    </dt>
                    <dd>{fmt(m.aporte)}</dd>
                  </div>
                  <div className="sim-conta-linha sim-conta-linha--grupo">
                    <dt>= Guardado no fim do mês</dt>
                    <dd>{fmt(m.guardado)}</dd>
                  </div>
                </dl>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
