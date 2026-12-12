"use client";

import { useId, useState } from "react";
import { TAXA_MENSAL } from "@/lib/calculos";
import { compararPagamento, mesApertado, vereditoPagamento } from "@/lib/comparar-pagamento";
import { MAX_PARCELAS } from "@/lib/parcelas";
import { simularCompra, valorDaParcela, type BaseMes } from "@/lib/simulacao";
import { IconeAlerta, IconeCheck } from "./icones";
import { fmt, numero } from "./ui";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/**
 * À vista ou parcelado? Compara o preço à vista com o valor de hoje das parcelas (se o dinheiro
 * ficasse rendendo enquanto isso) e confere se cada opção cabe no orçamento. Nada é salvo.
 */
export function ComparadorPagamento({
  bases,
  mesInicio,
  diaADia,
  parcelasSugeridas,
  totalSugerido,
}: {
  /** meses do simulador (null enquanto carrega) */
  bases: BaseMes[] | null;
  mesInicio: string;
  diaADia: number;
  /** o que está no simulador, para já vir preenchido */
  parcelasSugeridas: number;
  totalSugerido: number;
}) {
  const id = useId();
  const [aVista, setAVista] = useState(0);
  const [parcelasTexto, setParcelasTexto] = useState("");
  const [modo, setModo] = useState<"total" | "parcela">("total");
  const [valorParcelado, setValorParcelado] = useState<number | null>(null);
  const [rendimento, setRendimento] = useState(TAXA_MENSAL * 100);

  const n = parcelasTexto.trim() === "" ? (parcelasSugeridas > 1 ? parcelasSugeridas : 0) : Number(parcelasTexto);
  const parcelasOk = Number.isInteger(n) && n >= 2 && n <= MAX_PARCELAS;
  // o total do simulador entra como sugestão enquanto a pessoa não digita outro
  const valor = valorParcelado ?? (modo === "total" ? totalSugerido : 0);
  const parcela = parcelasOk && valor > 0 ? (modo === "total" ? valorDaParcela(valor, n) : valor) : 0;

  const pronto = aVista > 0 && parcela > 0;
  const comp = pronto ? compararPagamento({ aVista, parcela, parcelas: n, taxa: rendimento / 100 }) : null;

  let veredito: ReturnType<typeof vereditoPagamento> | null = null;
  if (comp) {
    const aperto = (valorTotal: number, parcelas: number) =>
      bases ? mesApertado(simularCompra(bases, { valorTotal, parcelas, mesInicio, diaADia }).meses) : null;
    veredito = vereditoPagamento(comp, aperto(aVista, 1), aperto(parcela * n, n));
  }

  const ajudaParcelas = `${id}-parc-ajuda`;

  return (
    <section className="card avp" aria-labelledby={`${id}-titulo`}>
      <details className="avp-detalhes">
        <summary className="avp-resumo">
          <span>
            <h2 className="panel-title" id={`${id}-titulo`}>
              À vista ou parcelado?
            </h2>
            <span className="panel-sub">Tem desconto no à vista? Veja qual sai mais barato de verdade.</span>
          </span>
        </summary>

        <div className="panel-body avp-corpo-campos">
          <div className="avp-campos">
            <div className="field">
              <label htmlFor={`${id}-avista`}>Preço à vista</label>
              <div className="input-wrap">
                <span className="input-affix">R$</span>
                <input
                  id={`${id}-avista`}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0,00"
                  autoComplete="off"
                  value={aVista || ""}
                  onChange={(e) => setAVista(numero(e.target.value))}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${id}-parcelas`}>Parcelas</label>
              <div className={`input-wrap ${parcelasOk || parcelasTexto === "" ? "" : "input-wrap--erro"}`}>
                <input
                  id={`${id}-parcelas`}
                  type="number"
                  min={2}
                  max={MAX_PARCELAS}
                  step={1}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="10"
                  aria-invalid={(!parcelasOk && parcelasTexto !== "") || undefined}
                  aria-describedby={ajudaParcelas}
                  value={parcelasTexto === "" && n > 0 ? String(n) : parcelasTexto}
                  onChange={(e) => setParcelasTexto(e.target.value)}
                />
                <span className="input-affix end" aria-hidden="true">
                  x
                </span>
              </div>
              <span id={ajudaParcelas} className={`field-hint ${parcelasOk || parcelasTexto === "" ? "" : "field-hint--erro"}`}>
                De 2 a {MAX_PARCELAS}
              </span>
            </div>

            <div className="field avp-campo-largo">
              <span className="prev-rotulo" id={`${id}-modo`}>
                Parcelado
              </span>
              <div className="segmentos" role="radiogroup" aria-labelledby={`${id}-modo`}>
                {(["total", "parcela"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={modo === m}
                    className="segmento"
                    onClick={() => {
                      setModo(m);
                      setValorParcelado(null);
                    }}
                  >
                    {m === "total" ? "Total" : "Valor da parcela"}
                  </button>
                ))}
              </div>
              <div className="input-wrap">
                <span className="input-affix">R$</span>
                <input
                  id={`${id}-valor`}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0,00"
                  autoComplete="off"
                  aria-label={modo === "total" ? "Total parcelado" : "Valor de cada parcela"}
                  value={valor || ""}
                  onChange={(e) => setValorParcelado(numero(e.target.value))}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${id}-rend`}>Rendimento do seu dinheiro</label>
              <div className="input-wrap">
                <input
                  id={`${id}-rend`}
                  type="number"
                  min={0}
                  max={20}
                  step="0.1"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-describedby={`${id}-rend-ajuda`}
                  value={rendimento}
                  onChange={(e) => setRendimento(Math.min(20, numero(e.target.value)))}
                />
                <span className="input-affix end" aria-hidden="true">
                  % ao mês
                </span>
              </div>
              <span id={`${id}-rend-ajuda`} className="field-hint">
                Quanto o dinheiro renderia guardado enquanto você paga as parcelas.
              </span>
            </div>
          </div>

          <div aria-live="polite">
            {!comp ? (
              <p className="field-hint">Preencha o preço à vista e o parcelado para comparar.</p>
            ) : (
              <div className="avp-corpo">
                <div className={`sim-veredito sim-veredito--${veredito!.alerta ? "atencao" : "ok"}`}>
                  <span className="sim-veredito-icone" aria-hidden="true">
                    {veredito!.alerta ? <IconeAlerta size={19} /> : <IconeCheck size={19} />}
                  </span>
                  <p className="sim-veredito-texto">
                    <strong>{veredito!.texto}</strong>
                    {comp.juros !== null && (
                      <span className="sim-veredito-detalhe">
                        Esse parcelado cobra cerca de {pct(comp.juros * 100)} de juros ao mês.
                      </span>
                    )}
                  </p>
                </div>

                <details className="prev-mes avp-conta">
                  <summary>Ver a conta</summary>
                  <dl className="sim-conta-lista prev-conta">
                    <div className="sim-conta-linha sim-conta-linha--renda">
                      <dt>À vista</dt>
                      <dd>{fmt(aVista)}</dd>
                    </div>
                    <div className="sim-conta-linha sim-conta-linha--grupo">
                      <dt>
                        Parcelado <small className="valor-oculto">{n}x de {fmt(parcela)}</small>
                      </dt>
                      <dd>{fmt(comp.totalParcelado)}</dd>
                    </div>
                    <div className="sim-conta-linha sim-conta-linha--item">
                      <dt>
                        Valor de hoje das parcelas
                        <small>
                          a 1ª no mês da compra; as outras descontadas a {pct(rendimento)} ao mês
                        </small>
                      </dt>
                      <dd>{fmt(comp.valorPresente)}</dd>
                    </div>
                    <div className="sim-conta-linha sim-conta-linha--total">
                      <dt>Diferença</dt>
                      <dd>{fmt(comp.diferenca)}</dd>
                    </div>
                  </dl>
                  <p className="field-hint">
                    Se o parcelado vale menos hoje que o à vista, compensa parcelar e deixar o dinheiro rendendo. O
                    limite do orçamento é conferido com os meses do simulador (à vista em 1x; parcelado em {n}x). É uma
                    conta educativa, não uma recomendação de investimento.
                  </p>
                </details>
              </div>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}
