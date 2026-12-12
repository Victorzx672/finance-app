"use client";

import { useId } from "react";
import type { CorCartao } from "@/lib/cartoes";
import { IconeCarteira } from "./icones";
import { MiniCartao } from "./mini-cartao";

/**
 * Em qual cartão a compra cai (ou em nenhum). Rádios de verdade com cara de segmentos: as setas
 * trocam a escolha e o Tab entra só na marcada. Mostra o `rotulo` como legenda visível do grupo.
 */
export function EscolhaCartao({
  cartoes,
  valor,
  onChange,
  rotulo,
  rotuloSemCartao,
  compacto,
}: {
  cartoes: { nome: string; cor: CorCartao }[];
  valor: string | null;
  onChange: (v: string | null) => void;
  rotulo: string;
  rotuloSemCartao: string;
  compacto?: boolean;
}) {
  const id = useId();
  if (cartoes.length === 0) return null;

  return (
    <fieldset className={`escolha-cartao${compacto ? " escolha-cartao--compacta" : ""}`}>
      <legend className="escolha-cartao-rotulo">{rotulo}</legend>
      <div className="segmentos escolha-cartao-opcoes">
        {cartoes.map((c) => (
          <label key={c.nome} className="segmento escolha-cartao-opcao">
            <input
              type="radio"
              className="so-leitor"
              name={id}
              value={c.nome}
              checked={valor === c.nome}
              onChange={() => onChange(c.nome)}
            />
            <MiniCartao tamanho="icone" cor={c.cor} />
            <span className="escolha-cartao-nome">{c.nome}</span>
          </label>
        ))}
        <label className="segmento escolha-cartao-opcao">
          <input type="radio" className="so-leitor" name={id} value="" checked={valor === null} onChange={() => onChange(null)} />
          {!compacto && <IconeCarteira size={17} />}
          <span className="escolha-cartao-nome">{rotuloSemCartao}</span>
        </label>
      </div>
    </fieldset>
  );
}
