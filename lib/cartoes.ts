import { arredondar } from "@/lib/calculos";

// Este arquivo também roda no navegador (formulários e telas dos cartões). Por isso não importa
// lib/api.ts, que usa o "crypto" do Node: o Next empacotaria um polyfill de ~360 KB na página.
const diaValido = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 31;
/** Valor em reais, zero ou mais (o mesmo que valorNaoNegativo de lib/api.ts). */
const valorValido = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e12;

/**
 * @deprecated Os cartões agora são do usuário (`User.cartoes`, veja `lerCartoes`). Sai na limpeza
 * final dos vários cartões.
 */
export const CARTOES = ["Nubank"] as const;

/** @deprecated Use o nome do cartão (`string`) conferido com `nomeNoMapa`. */
export type Cartao = (typeof CARTOES)[number];

/** @deprecated Use `nomeNoMapa(mapaDoUsuario, nome)`. */
export const cartaoValido = (v: unknown): v is Cartao =>
  typeof v === "string" && (CARTOES as readonly string[]).includes(v);

/** Dados que o usuário informa de cada cartão (todos opcionais). */
export type ConfigCartao = {
  limite: number | null;
  /** dia do mês em que a fatura fecha */
  fechamento: number | null;
  /** dia do mês em que a fatura vence */
  vencimento: number | null;
};

/** Quantos cartões cabem numa conta, contando os arquivados. */
export const MAX_CARTOES = 10;
export const MAX_NOME_CARTAO = 24;

/** Paleta fixa, nesta ordem (a de cartões novos segue a ordem). */
export const CORES_CARTAO = ["roxo", "laranja", "grafite", "vermelho", "azul", "verde", "rosa", "dourado"] as const;
export type CorCartao = (typeof CORES_CARTAO)[number];
export const COR_PADRAO: CorCartao = "roxo";

/** Gradiente de cada cor. Texto branco sobre as duas pontas tem contraste >= 4,5:1 (conferido nos testes). */
export const PALETA_CARTAO: Record<CorCartao, { de: string; ate: string }> = {
  roxo: { de: "#a034f2", ate: "#5b21b6" },
  laranja: { de: "#c2410c", ate: "#7c2d12" },
  grafite: { de: "#4b5563", ate: "#111827" },
  vermelho: { de: "#b91c1c", ate: "#7f1d1d" },
  azul: { de: "#1d4ed8", ate: "#1e3a8a" },
  verde: { de: "#15803d", ate: "#14532d" },
  rosa: { de: "#be185d", ate: "#831843" },
  dourado: { de: "#a16207", ate: "#713f12" },
};

// `type`, não `interface`: o mapa precisa ser aceito como Json do Prisma sem cast.
export type DadosCartao = ConfigCartao & { cor: CorCartao; arquivado?: true };
/** `User.cartoes`: nome do cartão → dados. As compras, parcelamentos e pagamentos guardam o nome. */
export type MapaCartoes = Record<string, DadosCartao>;
export type CartaoSalvo = DadosCartao & { nome: string };
export type CamposCartao = Partial<Pick<DadosCartao, "limite" | "fechamento" | "vencimento" | "cor">>;

const NOME_REGEX = /^[\p{L}\p{N} .&'+-]+$/u;

const MSG_NOME = `Nome do cartão: de 1 a ${MAX_NOME_CARTAO} caracteres (letras, números, espaço e . & ' + -).`;
const MSG_COR = "Escolha uma das cores da lista.";
const MSG_REPETIDO = "Já existe um cartão com esse nome.";
const MSG_LIMITE = `Você já tem ${MAX_CARTOES} cartões (contando os arquivados). Exclua um que não usa para cadastrar outro.`;

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Forma única de escrever um nome: acentos compostos (texto colado do iPhone/Mac vem decomposto),
 * apóstrofo curvo (teclado do iPhone) como o simples e espaços repetidos ou especiais como um só.
 */
const normalizarNome = (v: string) =>
  v.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();

/** Nome do cartão já limpo (1 a 24 caracteres: letras, números, espaço e . & ' + -), ou null. */
export function limparNomeCartao(v: unknown): string | null {
  if (typeof v !== "string") return null;

  const nome = normalizarNome(v);
  return nome.length >= 1 && nome.length <= MAX_NOME_CARTAO && NOME_REGEX.test(nome) ? nome : null;
}

export const corValida = (v: unknown): v is CorCartao =>
  typeof v === "string" && (CORES_CARTAO as readonly string[]).includes(v);

/** O nome é exatamente uma chave do mapa (nunca `in`: "toString" in {} é true). */
export function nomeNoMapa(mapa: MapaCartoes, nome: unknown): nome is string {
  return typeof nome === "string" && Object.hasOwn(mapa, nome);
}

const chaveDoNome = (nome: string) => normalizarNome(nome).toLocaleLowerCase("pt-BR");

/** Já existe um cartão com esse nome, sem diferenciar maiúsculas? `ignorar` é o próprio cartão (ao renomear). */
export function nomeExiste(nomes: string[], nome: string, ignorar?: string): boolean {
  const procurado = chaveDoNome(nome);
  return nomes.some((n) => n !== ignorar && chaveDoNome(n) === procurado);
}

/** Lê `User.cartoes` do banco já limpo: ignora o que não for um cartão válido e completa a cor. */
export function lerCartoes(bruto: unknown): MapaCartoes {
  const saida: MapaCartoes = {};
  if (!ehObjeto(bruto)) return saida;

  for (const [nome, c] of Object.entries(bruto)) {
    if (limparNomeCartao(nome) !== nome || !ehObjeto(c) || nomeExiste(Object.keys(saida), nome)) continue;

    saida[nome] = {
      limite: valorValido(c.limite) && c.limite > 0 ? c.limite : null,
      fechamento: diaValido(c.fechamento) ? c.fechamento : null,
      vencimento: diaValido(c.vencimento) ? c.vencimento : null,
      cor: corValida(c.cor) ? c.cor : COR_PADRAO,
      ...(c.arquivado === true ? { arquivado: true as const } : {}),
    };
  }

  return saida;
}

/** Os cartões em ordem alfabética (pt-BR, sem diferenciar maiúsculas nem acentos), com o nome em cada um. */
export function listarCartoes(mapa: MapaCartoes): CartaoSalvo[] {
  return Object.entries(mapa)
    .map(([nome, dados]) => ({ nome, ...dados }))
    .sort(
      (a, b) =>
        a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base", numeric: true }) || a.nome.localeCompare(b.nome, "pt-BR")
    );
}

export function cartoesAtivos<T extends { arquivado?: true }>(lista: T[]): T[] {
  return lista.filter((c) => !c.arquivado);
}

/** Cor sugerida para um cartão novo: a primeira da paleta que ninguém usa. */
export function proximaCor(lista: { cor: CorCartao }[]): CorCartao {
  return CORES_CARTAO.find((cor) => !lista.some((c) => c.cor === cor)) ?? CORES_CARTAO[lista.length % CORES_CARTAO.length];
}

/** Cartão que já vem escolhido nas compras novas: o último usado, se ainda ativo; senão o primeiro. */
export function cartaoPadrao(ativos: { nome: string }[], ultimo: string | null): string | null {
  return ativos.find((c) => c.nome === ultimo)?.nome ?? ativos[0]?.nome ?? null;
}

/** Confere limite, fechamento, vencimento e cor, só os que vieram (`undefined` = não mexe). */
export function lerCamposCartao(b: Record<string, unknown>): CamposCartao | { erro: string } {
  const campos: CamposCartao = {};

  if (b.limite !== undefined) {
    if (b.limite === null) campos.limite = null;
    else if (valorValido(b.limite)) campos.limite = arredondar(b.limite) || null;
    else return { erro: "Limite do cartão inválido" };
  }

  for (const campo of ["fechamento", "vencimento"] as const) {
    const v = b[campo];
    if (v === undefined) continue;
    if (v !== null && !diaValido(v)) return { erro: `Dia de ${campo} inválido (1 a 31)` };
    campos[campo] = v;
  }

  if (b.cor !== undefined) {
    if (!corValida(b.cor)) return { erro: MSG_COR };
    campos.cor = b.cor;
  }

  return campos;
}

// Mudanças no mapa (a rota /api/cartoes grava o resultado). Nenhuma altera o mapa recebido.

export type Recusa = { erro: string; status: 400 | 404 | 409 };

const recusa = (erro: string, status: Recusa["status"] = 400): Recusa => ({ erro, status });

export function criarNoMapa(
  mapa: MapaCartoes,
  entrada: Record<string, unknown>
): { mapa: MapaCartoes; cartao: CartaoSalvo } | Recusa {
  const nome = limparNomeCartao(entrada.nome);
  if (!nome) return recusa(MSG_NOME);

  const { cor } = entrada;
  if (!corValida(cor)) return recusa(MSG_COR);

  const campos = lerCamposCartao(entrada);
  if ("erro" in campos) return recusa(campos.erro);

  if (nomeExiste(Object.keys(mapa), nome)) return recusa(MSG_REPETIDO, 409);
  if (Object.keys(mapa).length >= MAX_CARTOES) return recusa(MSG_LIMITE);

  // cartão novo nunca nasce arquivado
  const dados: DadosCartao = { limite: null, fechamento: null, vencimento: null, ...campos, cor };

  return { mapa: { ...mapa, [nome]: dados }, cartao: { nome, ...dados } };
}

export function editarNoMapa(
  mapa: MapaCartoes,
  entrada: Record<string, unknown>
): { mapa: MapaCartoes; cartao: CartaoSalvo; renomeado: { de: string; para: string } | null } | Recusa {
  const { nome } = entrada;
  if (!nomeNoMapa(mapa, nome)) return recusa("Cartão não encontrado.", 404);

  let novoNome = nome;

  if (entrada.novoNome !== undefined) {
    const limpo = limparNomeCartao(entrada.novoNome);
    if (!limpo) return recusa(MSG_NOME);
    // o próprio cartão não conta: dá para renomear só trocando maiúsculas
    if (nomeExiste(Object.keys(mapa), limpo, nome)) return recusa(MSG_REPETIDO, 409);
    novoNome = limpo;
  }

  const campos = lerCamposCartao(entrada);
  if ("erro" in campos) return recusa(campos.erro);

  const dados: DadosCartao = { ...mapa[nome], ...campos };

  if (entrada.arquivado !== undefined) {
    if (typeof entrada.arquivado !== "boolean") return recusa("arquivado deve ser verdadeiro ou falso");
    if (entrada.arquivado) dados.arquivado = true;
    else delete dados.arquivado;
  }

  const novoMapa = { ...mapa };
  delete novoMapa[nome];
  novoMapa[novoNome] = dados;

  return {
    mapa: novoMapa,
    cartao: { nome: novoNome, ...dados },
    renomeado: novoNome !== nome ? { de: nome, para: novoNome } : null,
  };
}

/** Exclui o cartão; se algo usa ele (`emUso`), arquiva em vez de excluir. `nome` precisa existir (a rota devolve 404 antes). */
export function excluirDoMapa(
  mapa: MapaCartoes,
  nome: string,
  emUso: boolean
): { mapa: MapaCartoes; acao: "excluido" | "arquivado" } {
  const novoMapa = { ...mapa };

  if (emUso) {
    novoMapa[nome] = { ...mapa[nome], arquivado: true };
    return { mapa: novoMapa, acao: "arquivado" };
  }

  delete novoMapa[nome];
  return { mapa: novoMapa, acao: "excluido" };
}

/**
 * `PUT /api/preferencias` com `cartoes` (app antigo, que só conhecia o Nubank): atualiza limite,
 * fechamento e vencimento dos cartões que já existem. Nunca cria, apaga, nem mexe em cor/arquivado.
 * O mapa vem dentro de `{ mapa }`: um cartão chamado "erro" faria o mapa puro parecer uma Recusa.
 */
export function mesclarConfigAntiga(mapa: MapaCartoes, bruto: unknown): { mapa: MapaCartoes } | Recusa {
  if (!ehObjeto(bruto)) return recusa("cartoes inválido");

  const novoMapa = { ...mapa };

  for (const [nome, c] of Object.entries(bruto)) {
    if (!ehObjeto(c)) return recusa(`Dados inválidos para ${nome}`);

    const campos = lerCamposCartao({ limite: c.limite, fechamento: c.fechamento, vencimento: c.vencimento });
    if ("erro" in campos) return recusa(campos.erro);

    if (nomeNoMapa(mapa, nome)) novoMapa[nome] = { ...mapa[nome], ...campos };
  }

  return { mapa: novoMapa };
}
