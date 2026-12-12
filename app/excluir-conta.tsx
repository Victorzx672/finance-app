"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { PALAVRA_EXCLUIR, confirmacaoExcluirValida } from "@/lib/excluir-conta";
import { Modal } from "./modal";

/** Aviso que a tela de login mostra depois que a conta foi excluída (sobrevive ao signOut). */
export const AVISO_CONTA_EXCLUIDA = "fluxopay:conta-excluida";

/** Zona de perigo das Preferências: excluir a conta para sempre, pedindo a senha e EXCLUIR. */
export function ExcluirConta({ onExcluida }: { onExcluida: () => void }) {
  const [aberta, setAberta] = useState(false);
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const fechar = () => {
    if (enviando) return;
    setAberta(false);
    setSenha("");
    setConfirmacao("");
    setErro(null);
  };

  const pode =
    senha.length > 0 && confirmacaoExcluirValida(confirmacao) && !enviando;

  const excluir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pode) return;
    setEnviando(true);
    setErro(null);

    try {
      const res = await fetch("/api/conta", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senha, confirmacao }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setErro(data.error ?? "Não foi possível excluir a conta.");
        setEnviando(false);
        return;
      }

      sessionStorage.setItem(AVISO_CONTA_EXCLUIDA, "1");
      onExcluida();
    } catch {
      setErro("Não foi possível conectar ao servidor.");
      setEnviando(false);
    }
  };

  return (
    <section className="card zona-perigo" aria-labelledby="zona-perigo-titulo">
      <div className="panel-head">
        <h2 className="panel-title" id="zona-perigo-titulo">
          Zona de perigo
        </h2>
        <p className="panel-sub">
          Excluir a conta apaga para sempre todos os seus meses, compras,
          cartões, contas e rendas fixas, metas e o dinheiro guardado. Não dá
          para desfazer.
        </p>
      </div>

      <div className="panel-body">
        <button
          type="button"
          className="btn btn-perigo"
          onClick={() => setAberta(true)}
        >
          Excluir minha conta
        </button>
      </div>

      {/* no body: a animação de entrada das abas deixa um transform que prenderia a janela */}
      {aberta &&
        createPortal(
          <Modal
            titulo="Excluir sua conta para sempre?"
            descricao="Todos os seus dados serão apagados e não poderão ser recuperados."
            onFechar={fechar}
          >
            <form className="excluir-conta-form" onSubmit={excluir} noValidate>
              <label className="field">
                <span className="field-label">Senha atual</span>
                <div className="input-wrap">
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    data-autofocus
                  />
                </div>
              </label>

              <label className="field">
                <span className="field-label">
                  Digite <strong>{PALAVRA_EXCLUIR}</strong> para confirmar
                </span>
                <div className="input-wrap">
                  <input
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={confirmacao}
                    onChange={(e) => setConfirmacao(e.target.value)}
                  />
                </div>
              </label>

              {erro && (
                <p className="auth-msg error" role="alert">
                  {erro}
                </p>
              )}

              <div className="modal-acoes modal-acoes--linha">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={fechar}
                  disabled={enviando}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-perigo"
                  disabled={!pode}
                >
                  {enviando ? "Excluindo..." : "Excluir para sempre"}
                </button>
              </div>
            </form>
          </Modal>,
          document.body,
        )}
    </section>
  );
}
