"use client";

import { useEffect, useRef } from "react";
import type { CorCartao } from "@/lib/cartoes";
import { Dinheiro, reduzMovimento } from "./animacao";
import { IconeCheck, IconeMais, IconeSetaDir, IconeSetaEsq } from "./icones";
import { MiniCartao } from "./mini-cartao";
import { fmt } from "./ui";

export interface ItemSeletorCartao {
  nome: string;
  cor: CorCartao | null;
  total: number;
  arquivado: boolean;
  paga: boolean;
}

/** "Nubank, fatura R$ 1.234,56, paga" */
const nomeAcessivel = (i: ItemSeletorCartao) =>
  [i.nome, `fatura ${fmt(i.total)}`, i.paga && "paga", i.arquivado && "arquivado", i.cor === null && "não cadastrado"]
    .filter(Boolean)
    .join(", ");

/** Rola só a faixa (nunca a página) até o elemento ficar inteiro à vista. */
function revelar(faixa: HTMLElement, el: HTMLElement, suave: boolean) {
  const margem = (parseFloat(getComputedStyle(faixa).paddingLeft) || 0) + 4;
  const a = faixa.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  let delta = 0;
  if (b.left < a.left + margem) delta = b.left - a.left - margem;
  else if (b.right > a.right - margem) delta = b.right - a.right + margem;
  if (delta) faixa.scrollBy({ left: delta, behavior: suave && !reduzMovimento() ? "smooth" : "auto" });
}

/**
 * Faixa rolável com os cartões do mês (mini-cartão + total da fatura). É um grupo de opções:
 * setas e Home/End trocam o cartão, o Tab entra só no escolhido.
 */
export function SeletorCartoes({
  itens,
  selecionado,
  onSelecionar,
  onAdicionar,
}: {
  itens: ItemSeletorCartao[];
  selecionado: string | null;
  onSelecionar: (nome: string) => void;
  onAdicionar?: () => void;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const faixa = useRef<HTMLDivElement>(null);
  const primeiraVez = useRef(true);
  const quantos = itens.length;
  const comAdicionar = !!onAdicionar;

  // marca se há cartões escondidos à esquerda/direita (esmaece a borda e mostra as setas)
  useEffect(() => {
    const f = faixa.current;
    const r = raiz.current;
    if (!f || !r) return;
    const medir = () => {
      const max = f.scrollWidth - f.clientWidth;
      r.toggleAttribute("data-inicio", f.scrollLeft > 4);
      r.toggleAttribute("data-fim", f.scrollLeft < max - 4);
    };
    medir();
    f.addEventListener("scroll", medir, { passive: true });
    const obs = new ResizeObserver(medir);
    obs.observe(f);
    for (const filho of Array.from(f.children)) obs.observe(filho);
    return () => {
      f.removeEventListener("scroll", medir);
      obs.disconnect();
    };
  }, [quantos, comAdicionar]);

  // o escolhido sempre à vista (sem animação na primeira vez e com movimento reduzido)
  useEffect(() => {
    // espera o quadro seguinte: na primeira vez a faixa ainda não tem a largura final
    const quadro = requestAnimationFrame(() => {
      const suave = !primeiraVez.current;
      primeiraVez.current = false;
      const f = faixa.current;
      const item = f?.querySelector<HTMLElement>('[aria-checked="true"]');
      if (f && item) revelar(f, item, suave);
    });
    return () => cancelAnimationFrame(quadro);
  }, [selecionado]);

  if (quantos === 0) {
    return (
      <div className="seletor-cartoes seletor-cartoes--vazio">
        <span className="ficha-nova-cartao" aria-hidden="true">
          <IconeMais size={22} />
        </span>
        <div className="seletor-cartoes-vazio-textos">
          <strong>Cadastre seu primeiro cartão</strong>
          <p>Cada cartão tem a própria fatura, com limite, fechamento e vencimento.</p>
          {onAdicionar ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onAdicionar}>
              <IconeMais size={16} />
              Adicionar cartão
            </button>
          ) : (
            <p>Cadastre seus cartões em Preferências.</p>
          )}
        </div>
      </div>
    );
  }

  const indiceAtivo = Math.max(0, itens.findIndex((i) => i.nome === selecionado));

  const teclar = (i: number) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    let j: number;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        j = (i + 1) % quantos;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        j = (i - 1 + quantos) % quantos;
        break;
      case "Home":
        j = 0;
        break;
      case "End":
        j = quantos - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    const f = faixa.current;
    const alvo = f?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j];
    if (f && alvo) {
      alvo.focus({ preventScroll: true });
      revelar(f, alvo, true);
    }
    onSelecionar(itens[j].nome);
  };

  const rolar = (sentido: 1 | -1) => {
    const f = faixa.current;
    if (f) f.scrollBy({ left: sentido * f.clientWidth * 0.8, behavior: reduzMovimento() ? "auto" : "smooth" });
  };

  return (
    <div className="seletor-cartoes" ref={raiz}>
      <button
        type="button"
        className="seletor-cartoes-seta seletor-cartoes-seta--esq"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => rolar(-1)}
      >
        <IconeSetaEsq size={16} />
      </button>

      <div className="seletor-cartoes-faixa" ref={faixa}>
        <div className="seletor-cartoes-grupo" role="radiogroup" aria-label="Fatura de qual cartão">
          {itens.map((item, i) => (
            <button
              key={item.nome}
              type="button"
              role="radio"
              aria-checked={item.nome === selecionado}
              aria-label={nomeAcessivel(item)}
              tabIndex={i === indiceAtivo ? 0 : -1}
              className="ficha-cartao"
              onClick={() => onSelecionar(item.nome)}
              onKeyDown={teclar(i)}
            >
              <span className="ficha-cartao-check" aria-hidden="true">
                <IconeCheck size={12} />
              </span>
              <MiniCartao tamanho="medio" cor={item.cor} nome={item.nome} arquivado={item.arquivado} />
              <span className="ficha-cartao-textos">
                <span className={`ficha-cartao-total${item.total === 0 ? " ficha-cartao-total--zero" : ""}`}>
                  <Dinheiro valor={item.total} />
                </span>
                <span className="ficha-cartao-marcas">
                  {item.paga && (
                    <span className="ficha-marca ficha-marca--paga">
                      <IconeCheck size={12} />
                      Paga
                    </span>
                  )}
                  {item.arquivado && <span className="ficha-marca">Arquivado</span>}
                  {item.cor === null && <span className="ficha-marca ficha-marca--alerta">Não cadastrado</span>}
                </span>
              </span>
            </button>
          ))}
        </div>

        {onAdicionar && (
          <button type="button" className="ficha-cartao ficha-nova" onClick={onAdicionar}>
            <span className="ficha-nova-cartao" aria-hidden="true">
              <IconeMais size={20} />
            </span>
            <span className="ficha-nova-rotulo">Adicionar cartão</span>
          </button>
        )}
      </div>

      <button
        type="button"
        className="seletor-cartoes-seta seletor-cartoes-seta--dir"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => rolar(1)}
      >
        <IconeSetaDir size={16} />
      </button>
    </div>
  );
}
