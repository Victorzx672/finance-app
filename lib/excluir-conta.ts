// Excluir a própria conta: a parte sem banco de dados (rota em app/api/conta/route.ts).

/** A pessoa precisa digitar exatamente EXCLUIR para confirmar. */
export const PALAVRA_EXCLUIR = "EXCLUIR";

export const confirmacaoExcluirValida = (texto: unknown) =>
  typeof texto === "string" && texto.trim() === PALAVRA_EXCLUIR;

/**
 * Registros de limite (TentativaLogin e RegistroEnvio) não têm ligação com o usuário no banco,
 * só a chave com o id (veja lib/tentativas-login.ts e lib/limite-envios.ts). `iguais` e
 * `prefixos` servem para a consulta; `pertence` diz se uma chave é desta conta.
 */
export function chavesDoUsuario(id: number) {
  const iguais = [`usuario:${id}`, `recuperacao:${id}`, `verificacao:${id}`, `resumo:${id}`];
  const prefixos = [`usuario:${id}|`, `lembrete:${id}:`];
  return {
    iguais,
    prefixos,
    pertence: (chave: string) => iguais.includes(chave) || prefixos.some((p) => chave.startsWith(p)),
  };
}
