import { PALETA_CARTAO, type CorCartao } from "@/lib/cartoes";
import { IconeArquivo } from "./icones";

/** Nome de cada cor, para leitores de tela e para o formulário. */
export const NOME_COR: Record<CorCartao, string> = {
  roxo: "Roxo",
  laranja: "Laranja",
  grafite: "Grafite",
  vermelho: "Vermelho",
  azul: "Azul",
  verde: "Verde",
  rosa: "Rosa",
  dourado: "Dourado",
};

/** { "--cartao-de", "--cartao-ate" } da PALETA_CARTAO; null = cinza neutro (nome fora da lista). */
export function estiloCartao(cor: CorCartao | null): React.CSSProperties {
  if (!cor) {
    return { "--cartao-de": "var(--cartao-neutro-de)", "--cartao-ate": "var(--cartao-neutro-ate)" } as React.CSSProperties;
  }
  const { de, ate } = PALETA_CARTAO[cor];
  return { "--cartao-de": de, "--cartao-ate": ate } as React.CSSProperties;
}

/**
 * Cartão em miniatura, desenhado em CSS na cor escolhida.
 * "icone": decorativo (26×17; 30×19 no KPI). "medio": com o nome (até 2 linhas, com reticências).
 */
export function MiniCartao({
  cor,
  nome,
  tamanho,
  arquivado,
}: {
  cor: CorCartao | null;
  nome?: string;
  tamanho: "icone" | "medio";
  arquivado?: boolean;
}) {
  const classe = [
    "mini-cartao",
    `mini-cartao--${tamanho}`,
    arquivado && "mini-cartao--arquivado",
    cor === null && "mini-cartao--sem-cor",
  ]
    .filter(Boolean)
    .join(" ");

  if (tamanho === "icone") {
    return (
      <span className={classe} style={estiloCartao(cor)} aria-hidden="true">
        <span className="mini-cartao-chip" />
      </span>
    );
  }

  return (
    <span className={classe} style={estiloCartao(cor)}>
      <span className="mini-cartao-nome">{nome}</span>
      <span className="mini-cartao-base" aria-hidden="true">
        <span className="mini-cartao-chip" />
        {arquivado && <IconeArquivo size={14} />}
      </span>
    </span>
  );
}

/** Etiqueta "Arquivado" (lista de cartões e painel da fatura). */
export function SeloArquivado() {
  return (
    <span className="selo-arquivado">
      <IconeArquivo size={12} />
      Arquivado
    </span>
  );
}
