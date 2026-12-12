"use client";

import { useId, useRef, useState } from "react";
import {
  CORES_CARTAO,
  MAX_NOME_CARTAO,
  limparNomeCartao,
  nomeExiste,
  type CartaoSalvo,
  type CorCartao,
} from "@/lib/cartoes";
import { IconeCheck } from "./icones";
import { MiniCartao, NOME_COR, estiloCartao } from "./mini-cartao";
import { Modal } from "./modal";
import { numero } from "./ui";

export interface DadosFormCartao {
  nome: string;
  cor: CorCartao;
  limite: number | null;
  fechamento: number | null;
  vencimento: number | null;
}

const MSG_REPETIDO = "Já existe um cartão com esse nome.";
const MSG_DIA = "Use um dia de 1 a 31.";

/** "" = sem dia; undefined = inválido */
const lerDia = (v: string): number | null | undefined => {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
};

/** Por que o nome não vale (já sabendo que limparNomeCartao recusou). */
const motivoNome = (v: string) => {
  const t = v.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!t) return "Dê um nome ao cartão.";
  if (t.length > MAX_NOME_CARTAO) return `Use até ${MAX_NOME_CARTAO} caracteres.`;
  return "Use só letras, números, espaços e os sinais . & ' + -";
};

/** Cadastrar ou editar um cartão, com a prévia ao vivo do cartão. */
export function FormCartao({
  inicial,
  corSugerida,
  nomesExistentes,
  onSalvar,
  onFechar,
}: {
  inicial: CartaoSalvo | null;
  corSugerida: CorCartao;
  nomesExistentes: string[];
  onSalvar: (d: DadosFormCartao) => Promise<string | null>;
  onFechar: () => void;
}) {
  const id = useId();
  const campoNome = useRef<HTMLInputElement>(null);
  const campoFech = useRef<HTMLInputElement>(null);
  const campoVenc = useRef<HTMLInputElement>(null);

  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [cor, setCor] = useState<CorCartao>(inicial?.cor ?? corSugerida);
  const [limite, setLimite] = useState(inicial?.limite ?? 0);
  const [fechamento, setFechamento] = useState(inicial?.fechamento ? String(inicial.fechamento) : "");
  const [vencimento, setVencimento] = useState(inicial?.vencimento ? String(inicial.vencimento) : "");
  const [tentou, setTentou] = useState(false);
  const [erroGeral, setErroGeral] = useState("");
  const [enviando, setEnviando] = useState(false);

  // erros na hora, enquanto digita (nome vazio só depois de tentar salvar)
  const nomeLimpo = limparNomeCartao(nome);
  const erroNome = !nome.trim()
    ? tentou
      ? "Dê um nome ao cartão."
      : ""
    : !nomeLimpo
      ? motivoNome(nome)
      : nomeExiste(nomesExistentes, nomeLimpo, inicial?.nome)
        ? MSG_REPETIDO
        : "";
  const erroFech = lerDia(fechamento) === undefined ? MSG_DIA : "";
  const erroVenc = lerDia(vencimento) === undefined ? MSG_DIA : "";
  const renomeando = !!inicial && !!nomeLimpo && nomeLimpo !== inicial.nome;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;

    const f = lerDia(fechamento);
    const v = lerDia(vencimento);
    if (!nomeLimpo || erroNome || f === undefined || v === undefined) {
      setTentou(true);
      (!nomeLimpo || erroNome ? campoNome : f === undefined ? campoFech : campoVenc).current?.focus();
      return;
    }

    setErroGeral("");
    setEnviando(true);
    let falha: string | null;
    try {
      falha = await onSalvar({ nome: nomeLimpo, cor, limite: limite > 0 ? limite : null, fechamento: f, vencimento: v });
    } catch {
      falha = "Não foi possível conectar ao servidor. Tente de novo.";
    }
    setEnviando(false);

    if (falha) setErroGeral(falha);
    else onFechar();
  };

  const dia = (
    rotulo: string,
    valor: string,
    mudar: (v: string) => void,
    erro: string,
    ref: React.RefObject<HTMLInputElement | null>,
    exemplo: string,
    chave: string
  ) => (
    <div className="field">
      <label htmlFor={`${id}-${chave}`}>
        {rotulo} <span className="campo-opcional">(opcional)</span>
      </label>
      <div className={`input-wrap${erro ? " input-wrap--erro" : ""}`}>
        <input
          ref={ref}
          id={`${id}-${chave}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={2}
          autoComplete="off"
          placeholder={exemplo}
          value={valor}
          aria-invalid={!!erro}
          aria-describedby={erro ? `${id}-${chave}-erro` : undefined}
          onChange={(e) => mudar(e.target.value.replace(/\D/g, ""))}
        />
      </div>
      {erro && (
        <span id={`${id}-${chave}-erro`} className="field-hint field-hint--erro">
          {erro}
        </span>
      )}
    </div>
  );

  return (
    <Modal
      titulo={inicial ? "Editar cartão" : "Novo cartão"}
      descricao={
        inicial?.arquivado
          ? "Este cartão está arquivado: não aparece nas novas compras."
          : inicial
            ? undefined
            : "O nome e a cor bastam. Limite e datas podem ficar para depois."
      }
      onFechar={onFechar}
      folha
    >
      <form className="form-cartao" onSubmit={enviar} noValidate>
        <div className="form-cartao-previa" style={estiloCartao(cor)} aria-hidden="true">
          <MiniCartao tamanho="medio" cor={cor} nome={nome.trim() || "Nome do cartão"} />
        </div>

        <div className="field">
          <label htmlFor={`${id}-nome`}>Nome</label>
          <div className={`input-wrap${erroNome ? " input-wrap--erro" : ""}`}>
            <input
              ref={campoNome}
              id={`${id}-nome`}
              type="text"
              maxLength={MAX_NOME_CARTAO}
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              placeholder="Ex.: Nubank, Inter Black"
              value={nome}
              aria-invalid={!!erroNome}
              aria-describedby={`${id}-nome-info`}
              onChange={(e) => setNome(e.target.value.normalize("NFC"))}
              data-autofocus
            />
          </div>
          <div className="form-cartao-nome-rodape" id={`${id}-nome-info`}>
            <span className="field-hint field-hint--erro" aria-live="polite">
              {erroNome}
            </span>
            <span className="form-cartao-contador">
              <span aria-hidden="true">
                {nome.length}/{MAX_NOME_CARTAO}
              </span>
              <span className="so-leitor">
                {nome.length} de {MAX_NOME_CARTAO} caracteres
              </span>
            </span>
          </div>
          {renomeando && (
            <span className="field-hint">O nome novo vale para todo o histórico, inclusive meses concluídos.</span>
          )}
        </div>

        <fieldset className="form-cartao-cores">
          <legend>
            Cor <span className="form-cartao-cor-nome">{NOME_COR[cor]}</span>
          </legend>
          <div className="cor-amostras">
            {CORES_CARTAO.map((c) => (
              <label key={c} className="cor-amostra" title={NOME_COR[c]}>
                <input
                  type="radio"
                  className="so-leitor"
                  name={`${id}-cor`}
                  value={c}
                  checked={cor === c}
                  onChange={() => setCor(c)}
                  aria-label={NOME_COR[c]}
                />
                <MiniCartao tamanho="icone" cor={c} />
                <span className="cor-amostra-check" aria-hidden="true">
                  <IconeCheck size={14} />
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor={`${id}-limite`}>
            Limite <span className="campo-opcional">(opcional)</span>
          </label>
          <div className="input-wrap">
            <span className="input-affix">R$</span>
            <input
              id={`${id}-limite`}
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              placeholder="0,00"
              value={limite || ""}
              onChange={(e) => setLimite(numero(e.target.value))}
            />
          </div>
        </div>

        <div className="form-cartao-dias">
          {dia("Fecha no dia", fechamento, setFechamento, erroFech, campoFech, "Ex.: 25", "fech")}
          {dia("Vence no dia", vencimento, setVencimento, erroVenc, campoVenc, "Ex.: 5", "venc")}
        </div>
        <p className="field-hint form-cartao-dica">Os dois dias estão na fatura, no app do banco. Eles servem para os lembretes e a dica de melhor dia de compra; a fatura de cada mês no app soma as compras lançadas naquele mês.</p>

        {erroGeral && (
          <p className="auth-msg error" role="alert">
            {erroGeral}
          </p>
        )}

        <div className="modal-acoes modal-acoes--linha">
          <button type="button" className="btn btn-outline" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={enviando}>
            {enviando ? <span className="btn-spinner" /> : inicial ? "Salvar alterações" : "Adicionar cartão"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
