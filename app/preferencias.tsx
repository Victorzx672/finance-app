"use client";

import { useState } from "react";
import { CATEGORIAS } from "@/lib/categorias";
import { MAX_NOME_PESSOA, MAX_PESSOAS, limparPessoas } from "@/lib/pessoas";
import type { Preferencias } from "./dados";
import { ExcluirConta } from "./excluir-conta";
import { numero } from "./ui";

/** Alertas por e-mail, pessoas, orçamento por categoria e os cartões (gravados à parte). */
export function PainelPreferencias({
  prefs,
  onSalvar,
  secaoCartoes,
  atalhosLigados,
  onAtalhos,
  onContaExcluida,
}: {
  prefs: Preferencias;
  onSalvar: (novas: Preferencias) => Promise<string | null>;
  /** cadastro dos cartões, que grava na hora pela rota própria */
  secaoCartoes: React.ReactNode;
  /** atalhos de uma tecla (N, O, T, 1–6, setas): vale só neste aparelho e muda na hora */
  atalhosLigados: boolean;
  onAtalhos: (ligados: boolean) => void;
  /** a conta acabou de ser excluída: encerrar a sessão */
  onContaExcluida: () => void;
}) {
  const [alertaEmail, setAlertaEmail] = useState(prefs.alertaEmail);
  const [lembreteEmail, setLembreteEmail] = useState(prefs.lembreteEmail);
  // sempre MAX_PESSOAS campos; os em branco são ignorados ao salvar
  const [pessoas, setPessoas] = useState<string[]>(() =>
    Array.from({ length: MAX_PESSOAS }, (_, i) => prefs.pessoas[i] ?? "")
  );
  const [orcamentos, setOrcamentos] = useState<Record<string, number>>(prefs.orcamentos);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const salvar = async () => {
    const falha = await onSalvar({
      alertaEmail,
      lembreteEmail,
      pessoas: limparPessoas(pessoas),
      orcamentos,
    });
    setMensagem(falha ? { tipo: "error", texto: falha } : { tipo: "ok", texto: "Preferências salvas." });
  };

  return (
    <div className="prefs-layout">
      <section className="card">
        <div className="panel-head">
          <h2 className="panel-title">Avisos por e-mail</h2>
          <p className="panel-sub">Você recebe no e-mail da sua conta.</p>
        </div>

        <div className="panel-body">
          <label className="check-row">
            <input type="checkbox" checked={alertaEmail} onChange={(e) => setAlertaEmail(e.target.checked)} />
            Avisar por e-mail quando os gastos do mês passarem do limite (uma vez por mês)
          </label>

          <label className="check-row">
            <input type="checkbox" checked={lembreteEmail} onChange={(e) => setLembreteEmail(e.target.checked)} />
            Lembrar por e-mail das contas e das faturas que vencem hoje ou amanhã
          </label>
        </div>
      </section>

      <section className="card">
        <div className="panel-head">
          <h2 className="panel-title">Quem divide os gastos</h2>
          <p className="panel-sub">
            Cadastre os nomes (até {MAX_PESSOAS}) para marcar quem fez cada compra e ver quanto cada um gastou. Deixe
            tudo em branco para não usar.
          </p>
        </div>

        <div className="panel-body prefs-grid">
          {pessoas.map((nome, i) => (
            <label key={i} className="field">
              <span className="field-label">Pessoa {i + 1}</span>
              <div className="input-wrap">
                <input
                  type="text"
                  maxLength={MAX_NOME_PESSOA}
                  placeholder={i === 0 ? "Ex.: Vitinho" : i === 1 ? "Ex.: Iele" : "Opcional"}
                  value={nome}
                  onChange={(e) => setPessoas((p) => p.map((v, j) => (j === i ? e.target.value : v)))}
                />
              </div>
            </label>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="panel-head">
          <h2 className="panel-title">Orçamento por categoria</h2>
          <p className="panel-sub">
            Quanto você quer gastar, no máximo, em cada categoria por mês. Deixe em branco para não limitar.
          </p>
        </div>

        <div className="panel-body prefs-grid">
          {CATEGORIAS.map((cat) => (
            <label key={cat} className="field">
              <span className="field-label">{cat}</span>
              <div className="input-wrap">
                <span className="input-affix">R$</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Sem limite"
                  value={orcamentos[cat] || ""}
                  onChange={(e) => setOrcamentos((o) => ({ ...o, [cat]: numero(e.target.value) }))}
                />
              </div>
            </label>
          ))}
        </div>
      </section>

      {secaoCartoes}

      <section className="card">
        <div className="panel-head">
          <h2 className="panel-title">Teclado</h2>
          <p className="panel-sub">Vale só neste aparelho e muda na hora.</p>
        </div>

        <div className="panel-body">
          <label className="check-row">
            <input type="checkbox" checked={atalhosLigados} onChange={(e) => onAtalhos(e.target.checked)} />
            Usar atalhos de uma tecla (N, O, T, 1 a 6 e setas para trocar o mês). Ctrl+S continua salvando.
          </label>
        </div>
      </section>

      <ExcluirConta onExcluida={onContaExcluida} />

      <div className="prefs-salvar">
        <button className="btn btn-primary" onClick={salvar}>
          Salvar preferências
        </button>
        {mensagem && <span className={`auth-msg ${mensagem.tipo}`} role={mensagem.tipo === "error" ? "alert" : "status"}>{mensagem.texto}</span>}
      </div>
    </div>
  );
}
