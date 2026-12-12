"use client";

import { useEffect, useId, useRef, useState } from "react";
import { IconeX } from "./icones";

// Janelas abertas, da mais antiga à de cima. Só a de cima responde ao Esc e prende o Tab;
// a rolagem da página só volta quando fecham todas.
const pilha: HTMLElement[] = [];

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** O que o Tab alcança dentro da janela, na ordem: visíveis e, nos rádios, só o marcado do grupo. */
function focaveis(caixa: HTMLElement) {
  return [...caixa.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => {
    if (el.tabIndex < 0 || el.getClientRects().length === 0) return false;
    if (el instanceof HTMLInputElement && el.type === "radio" && !el.checked && el.name) {
      const grupo = caixa.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(el.name)}"]`);
      return ![...grupo].some((r) => r.checked) && grupo[0] === el;
    }
    return true;
  });
}

/**
 * Janela por cima da página: fecha com Esc, clique fora ou no X, trava a rolagem do fundo,
 * prende o foco dentro dela (Tab e Shift+Tab dão a volta) e devolve o foco para onde estava. No celular, `folha` vira uma gaveta que sobe de baixo.
 */
export function Modal({
  titulo,
  descricao,
  onFechar,
  children,
  larga,
  folha,
}: {
  titulo: string;
  descricao?: React.ReactNode;
  onFechar: () => void;
  children: React.ReactNode;
  larga?: boolean;
  folha?: boolean;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(onFechar);

  useEffect(() => {
    fechar.current = onFechar;
  });

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const anterior = document.activeElement as HTMLElement | null;
    const alvo =
      el.querySelector<HTMLElement>("[data-autofocus]") ??
      el.querySelector<HTMLElement>("input, select, textarea, button:not(.modal-x)") ??
      el;
    alvo.focus({ preventScroll: true });

    const noTopo = () => pilha[pilha.length - 1] === el;

    const aoTeclar = (e: KeyboardEvent) => {
      if (!noTopo()) return;

      if (e.key === "Escape") {
        e.stopPropagation();
        fechar.current();
        return;
      }

      if (e.key !== "Tab") return;
      const lista = focaveis(el);
      if (lista.length === 0) {
        e.preventDefault();
        el.focus({ preventScroll: true });
        return;
      }

      const primeiro = lista[0];
      const ultimo = lista[lista.length - 1];
      const ativo = document.activeElement;
      const fora = !el.contains(ativo) || ativo === el;

      if (e.shiftKey && (fora || ativo === primeiro)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (fora || ativo === ultimo)) {
        e.preventDefault();
        primeiro.focus();
      }
    };

    // foco que escapou (clique em algo que some, script...) volta para a janela de cima
    const aoFocar = (e: FocusEvent) => {
      if (noTopo() && e.target instanceof Node && !el.contains(e.target)) {
        (focaveis(el)[0] ?? el).focus({ preventScroll: true });
      }
    };

    pilha.push(el);
    document.body.classList.add("sem-rolagem");
    document.addEventListener("keydown", aoTeclar);
    document.addEventListener("focusin", aoFocar);

    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("focusin", aoFocar);
      pilha.splice(pilha.indexOf(el), 1);
      if (pilha.length === 0) document.body.classList.remove("sem-rolagem");
      if (anterior?.isConnected) anterior.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className={`modal-fundo ${folha ? "modal-fundo--folha" : ""}`} role="presentation" onClick={() => fechar.current()}>
      <div
        ref={caixa}
        className={`modal ${larga ? "modal--larga" : ""} ${folha ? "modal--folha" : ""}`}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={`${id}-titulo`}
        onClick={(e) => e.stopPropagation()}
      >
        {folha && <span className="modal-alca" aria-hidden="true" />}

        <div className="modal-cabeca">
          <div>
            <h2 id={`${id}-titulo`}>{titulo}</h2>
            {descricao && <p className="modal-desc">{descricao}</p>}
          </div>
          <button type="button" className="btn-icon modal-x" onClick={() => fechar.current()} aria-label="Fechar">
            <IconeX size={18} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

export interface PedidoConfirmacao {
  titulo: string;
  texto: React.ReactNode;
  /** texto do botão de confirmar (padrão: "Confirmar") */
  botao?: string;
  /** ação destrutiva: o botão fica vermelho */
  perigo?: boolean;
}

/**
 * Substitui o window.confirm por uma janela do próprio app.
 * `await confirmar({...})` devolve true se a pessoa confirmou.
 */
export function useConfirmacao() {
  const [pedido, setPedido] = useState<(PedidoConfirmacao & { responder: (ok: boolean) => void }) | null>(null);

  const confirmar = (p: PedidoConfirmacao) =>
    new Promise<boolean>((resolve) =>
      setPedido({
        ...p,
        responder: (ok) => {
          setPedido(null);
          resolve(ok);
        },
      })
    );

  const dialogo = pedido && (
    <Modal titulo={pedido.titulo} onFechar={() => pedido.responder(false)}>
      <p className="modal-texto">{pedido.texto}</p>
      <div className="modal-acoes modal-acoes--linha">
        {/* em ação destrutiva, o Enter sem querer cai no "Cancelar" */}
        <button className="btn btn-outline" onClick={() => pedido.responder(false)} data-autofocus={pedido.perigo || undefined}>
          Cancelar
        </button>
        <button
          className={`btn ${pedido.perigo ? "btn-perigo" : "btn-primary"}`}
          onClick={() => pedido.responder(true)}
          data-autofocus={!pedido.perigo || undefined}
        >
          {pedido.botao ?? "Confirmar"}
        </button>
      </div>
    </Modal>
  );

  return { confirmar, dialogo };
}
