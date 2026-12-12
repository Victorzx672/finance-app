"use client";

import { useId } from "react";
import { MAX_CARTOES, type CartaoSalvo } from "@/lib/cartoes";
import { IconeArquivo, IconeLapis, IconeLixeira, IconeMais, IconeReativar } from "./icones";
import { MiniCartao, SeloArquivado } from "./mini-cartao";
import { fmt } from "./ui";

function Resumo({ c }: { c: CartaoSalvo }) {
  if (!c.limite && !c.fechamento && !c.vencimento) return <span>Limite e datas não cadastrados</span>;
  return (
    <>
      {c.limite ? (
        <span>
          Limite <b className="gestao-cartao-valor">{fmt(c.limite)}</b>
        </span>
      ) : null}
      {c.fechamento ? <span>Fecha dia {c.fechamento}</span> : null}
      {c.vencimento ? <span>Vence dia {c.vencimento}</span> : null}
    </>
  );
}

/** Cartões nas Preferências: lista com editar, arquivar/reativar e excluir. */
export function GestaoCartoes({
  cartoes,
  onNovo,
  onEditar,
  onArquivar,
  onExcluir,
}: {
  cartoes: CartaoSalvo[];
  onNovo?: () => void;
  onEditar: (c: CartaoSalvo) => void;
  onArquivar: (c: CartaoSalvo, arquivar: boolean) => void;
  onExcluir: (c: CartaoSalvo) => void;
}) {
  const id = useId();
  const ativos = cartoes.filter((c) => !c.arquivado);
  const arquivados = cartoes.filter((c) => c.arquivado);

  const linha = (c: CartaoSalvo) => (
    <li key={c.nome} className={`gestao-cartao${c.arquivado ? " gestao-cartao--arquivado" : ""}`}>
      <MiniCartao tamanho="icone" cor={c.cor} arquivado={!!c.arquivado} />
      <div className="gestao-cartao-textos">
        <span className="gestao-cartao-nome">
          {c.nome}
          {c.arquivado && <SeloArquivado />}
        </span>
        <span className="gestao-cartao-resumo">
          <Resumo c={c} />
        </span>
      </div>
      <div className="gestao-cartao-acoes">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onEditar(c)} aria-label={`Editar ${c.nome}`}>
          <IconeLapis size={15} />
          Editar
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onArquivar(c, !c.arquivado)}
          aria-label={`${c.arquivado ? "Reativar" : "Arquivar"} ${c.nome}`}
        >
          {c.arquivado ? <IconeReativar size={15} /> : <IconeArquivo size={15} />}
          {c.arquivado ? "Reativar" : "Arquivar"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-ghost--perigo"
          onClick={() => onExcluir(c)}
          aria-label={`Excluir ${c.nome}`}
        >
          <IconeLixeira size={15} />
          Excluir
        </button>
      </div>
    </li>
  );

  const botaoNovo = onNovo && (
    <button type="button" className="btn btn-outline btn-sm" onClick={onNovo}>
      <IconeMais size={16} />
      Adicionar cartão
    </button>
  );

  return (
    <section className="card gestao-cartoes" aria-labelledby={`${id}-titulo`}>
      <div className="panel-head gestao-cartoes-cabeca">
        <div>
          <h2 className="panel-title" id={`${id}-titulo`}>
            Cartões de crédito
          </h2>
          <p className="panel-sub">Mudanças nos cartões valem na hora.</p>
        </div>
        {cartoes.length > 0 && botaoNovo}
      </div>

      <div className="panel-body">
        {cartoes.length === 0 ? (
          <div className="gestao-vazio">
            <span className="ficha-nova-cartao" aria-hidden="true">
              <IconeMais size={22} />
            </span>
            <div className="seletor-cartoes-vazio-textos">
              <strong>Nenhum cartão cadastrado</strong>
              <p>Cadastre os cartões que você usa para ver a fatura, o limite e o vencimento de cada um.</p>
              {onNovo && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onNovo}>
                  <IconeMais size={16} />
                  Adicionar cartão
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {ativos.length > 0 && <ul className="gestao-lista">{ativos.map(linha)}</ul>}

            {arquivados.length > 0 && (
              <div className="gestao-grupo">
                <h3 className="gestao-grupo-titulo">Arquivados</h3>
                <p className="gestao-nota">Fora das novas compras e dos lembretes. As compras antigas continuam no histórico.</p>
                <ul className="gestao-lista">{arquivados.map(linha)}</ul>
              </div>
            )}

            <p className="gestao-nota">Excluir só apaga cartões sem compras; com histórico, ele é arquivado.</p>
            {!onNovo && (
              <p className="gestao-nota">
                Você chegou a {MAX_CARTOES} cartões, contando os arquivados. Para cadastrar outro, exclua um que não usa.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
