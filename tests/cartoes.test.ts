import { describe, expect, it } from "vitest";
import {
  CORES_CARTAO,
  PALETA_CARTAO,
  cartaoPadrao,
  cartoesAtivos,
  corValida,
  criarNoMapa,
  editarNoMapa,
  excluirDoMapa,
  lerCamposCartao,
  lerCartoes,
  limparNomeCartao,
  listarCartoes,
  mesclarConfigAntiga,
  nomeExiste,
  nomeNoMapa,
  proximaCor,
  type CorCartao,
  type DadosCartao,
  type MapaCartoes,
} from "@/lib/cartoes";

const dados = (extra: Partial<DadosCartao> = {}): DadosCartao => ({
  limite: null,
  fechamento: null,
  vencimento: null,
  cor: "roxo",
  ...extra,
});

describe("limparNomeCartao", () => {
  it("apara as pontas", () => {
    expect(limparNomeCartao("  Inter  ")).toBe("Inter");
  });

  it("aceita letras, números, espaço e . & ' + -", () => {
    for (const nome of ["C&A", "Banco do Brasil", "D'Ávila", "Visa+", "Nu-bank", "Cartão 2", "Itaú Pers."]) {
      expect(limparNomeCartao(nome)).toBe(nome);
    }
  });

  it("acento em forma decomposta (colado do iPhone/Mac) vira o mesmo nome", () => {
    const nome = limparNomeCartao("Itau\u0301");
    expect(nome).toBe("Itaú");
    expect(nome).toHaveLength(4);
  });

  it("apóstrofo curvo do teclado do iPhone vira o apóstrofo simples", () => {
    expect(limparNomeCartao("D\u2019Ávila")).toBe("D'Ávila");
    expect(limparNomeCartao("D\u2018Ávila")).toBe("D'Ávila");
  });

  it("espaços repetidos ou especiais no meio viram um espaço só", () => {
    expect(limparNomeCartao("Banco  do\u00a0Brasil")).toBe("Banco do Brasil");
  });

  it("de 1 a 24 caracteres", () => {
    expect(limparNomeCartao("a".repeat(24))).toBe("a".repeat(24));
    expect(limparNomeCartao("a".repeat(25))).toBeNull();
  });

  it("recusa vazio, símbolos fora da lista e o que não é texto", () => {
    for (const v of ["", "   ", "Nubank💜", "a:b", "<b>", "__proto__", 123, null, undefined]) {
      expect(limparNomeCartao(v)).toBeNull();
    }
  });
});

describe("corValida", () => {
  it("só as cores da paleta, escritas como na lista", () => {
    expect(corValida("roxo")).toBe(true);
    expect(corValida("dourado")).toBe(true);
    expect(corValida("Roxo")).toBe(false);
    expect(corValida("preto")).toBe(false);
    expect(corValida(null)).toBe(false);
  });
});

describe("nomeNoMapa", () => {
  it("não confunde nomes herdados de Object com cartões", () => {
    expect(nomeNoMapa({}, "constructor")).toBe(false);
    expect(nomeNoMapa({}, "toString")).toBe(false);
  });

  it("precisa ser a chave exata", () => {
    const mapa = { Nubank: dados() };
    expect(nomeNoMapa(mapa, "Nubank")).toBe(true);
    expect(nomeNoMapa(mapa, "nubank")).toBe(false);
    expect(nomeNoMapa(mapa, 123)).toBe(false);
  });
});

describe("nomeExiste", () => {
  it("compara sem diferenciar maiúsculas e sem os espaços das pontas", () => {
    expect(nomeExiste(["Nubank", "Inter"], " nubank ")).toBe(true);
    expect(nomeExiste(["Itaú"], "ITAÚ")).toBe(true);
    expect(nomeExiste([], "x")).toBe(false);
    expect(nomeExiste(["Nubank"], "Inter")).toBe(false);
  });

  it("acento decomposto e apóstrofo curvo contam como o mesmo nome", () => {
    expect(nomeExiste(["Itaú"], "itau\u0301")).toBe(true);
    expect(nomeExiste(["D'Ávila"], "d\u2019ávila")).toBe(true);
  });

  it("ignora o próprio cartão (renomear só trocando maiúsculas)", () => {
    expect(nomeExiste(["Nubank"], "NUBANK", "Nubank")).toBe(false);
    expect(nomeExiste(["Nubank", "Inter"], "NUBANK", "Inter")).toBe(true);
  });
});

describe("lerCartoes", () => {
  it("o que não é objeto vira mapa vazio", () => {
    for (const v of [null, undefined, [], "x", 42]) {
      expect(lerCartoes(v)).toStrictEqual({});
    }
  });

  it("formato antigo (sem cor) ganha o roxo", () => {
    expect(lerCartoes({ Nubank: { limite: 5000, fechamento: 25, vencimento: 5 } })).toStrictEqual({
      Nubank: { limite: 5000, fechamento: 25, vencimento: 5, cor: "roxo" },
    });
  });

  it("limpa valores inválidos e só aceita arquivado === true", () => {
    const bruto = {
      Inter: { limite: -1, fechamento: 40, vencimento: "5", cor: "verde", arquivado: "sim" },
      Pan: { limite: 0, fechamento: 0, vencimento: 31, cor: "azul", arquivado: false },
    };

    expect(lerCartoes(bruto)).toStrictEqual({
      Inter: { limite: null, fechamento: null, vencimento: null, cor: "verde" },
      Pan: { limite: null, fechamento: null, vencimento: 31, cor: "azul" },
    });
  });

  it("mantém arquivado: true e troca cor desconhecida pelo roxo", () => {
    expect(lerCartoes({ Velho: { limite: 300, cor: "preto", arquivado: true } })).toStrictEqual({
      Velho: { limite: 300, fechamento: null, vencimento: null, cor: "roxo", arquivado: true },
    });
  });

  it("pula nomes fora do formato e valores que não são objeto", () => {
    expect(lerCartoes({ " Inter": { cor: "azul" }, "Nu:bank": { cor: "azul" }, C6: 5, Pan: null })).toStrictEqual({});
  });

  it("nome repetido sem diferenciar maiúsculas: fica o primeiro", () => {
    const lido = lerCartoes({ Inter: { cor: "laranja" }, inter: { cor: "azul" } });
    expect(Object.keys(lido)).toEqual(["Inter"]);
    expect(lido.Inter.cor).toBe("laranja");
  });

  it("__proto__ vindo do banco não vira cartão nem mexe no protótipo", () => {
    const lido = lerCartoes(JSON.parse('{"__proto__": {"cor": "azul"}, "Inter": {"cor": "verde"}}'));
    expect(Object.keys(lido)).toEqual(["Inter"]);
    expect(Object.getPrototypeOf(lido)).toBe(Object.prototype);
  });

  it("não corta em 10 cartões", () => {
    const bruto = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Cartao ${i + 1}`, { cor: "azul" }]));
    expect(Object.keys(lerCartoes(bruto))).toHaveLength(12);
  });
});

describe("listarCartoes", () => {
  it("ordem alfabética sem diferenciar maiúsculas nem acentos, com o nome em cada item", () => {
    const lista = listarCartoes({
      Nubank: dados({ limite: 5000 }),
      itaú: dados({ cor: "laranja" }),
      Inter: dados({ cor: "verde" }),
      C6: dados({ cor: "grafite", arquivado: true }),
    });

    expect(lista.map((c) => c.nome)).toEqual(["C6", "Inter", "itaú", "Nubank"]);
    expect(lista[0]).toStrictEqual({
      nome: "C6",
      limite: null,
      fechamento: null,
      vencimento: null,
      cor: "grafite",
      arquivado: true,
    });
    expect(lista[3]).toStrictEqual({ nome: "Nubank", limite: 5000, fechamento: null, vencimento: null, cor: "roxo" });
  });

  it("nomes que só diferem no acento ficam sempre na mesma ordem", () => {
    expect(listarCartoes({ Itaú: dados(), Itau: dados() }).map((c) => c.nome)).toEqual(["Itau", "Itaú"]);
    expect(listarCartoes({ Itau: dados(), Itaú: dados() }).map((c) => c.nome)).toEqual(["Itau", "Itaú"]);
  });
});

describe("cartoesAtivos", () => {
  it("tira os arquivados", () => {
    const lista = [
      { nome: "Inter", arquivado: undefined },
      { nome: "Velho", arquivado: true as const },
      { nome: "Nubank" },
    ];

    expect(cartoesAtivos(lista).map((c) => c.nome)).toEqual(["Inter", "Nubank"]);
  });
});

describe("proximaCor", () => {
  it("a primeira cor da paleta que ninguém usa", () => {
    expect(proximaCor([])).toBe("roxo");
    expect(proximaCor([{ cor: "roxo" }])).toBe("laranja");
    expect(proximaCor([{ cor: "roxo" }, { cor: "grafite" }])).toBe("laranja");
  });

  it("com todas usadas, segue a paleta pela quantidade", () => {
    const todas = CORES_CARTAO.map((cor) => ({ cor }));
    expect(proximaCor(todas)).toBe("roxo");
    expect(proximaCor([...todas, { cor: "roxo" as CorCartao }])).toBe("laranja");
  });
});

describe("cartaoPadrao", () => {
  const ativos = [{ nome: "Inter" }, { nome: "Nubank" }];

  it("o último usado, se ainda estiver ativo", () => {
    expect(cartaoPadrao(ativos, "Nubank")).toBe("Nubank");
  });

  it("senão o primeiro ativo; sem ativos, nenhum", () => {
    expect(cartaoPadrao(ativos, "Velho")).toBe("Inter");
    expect(cartaoPadrao(ativos, null)).toBe("Inter");
    expect(cartaoPadrao([], "Inter")).toBeNull();
  });
});

describe("lerCamposCartao", () => {
  it("arredonda o limite; zero ou nulo vira sem limite", () => {
    expect(lerCamposCartao({ limite: 1234.567 })).toStrictEqual({ limite: 1234.57 });
    expect(lerCamposCartao({ limite: 0 })).toStrictEqual({ limite: null });
    expect(lerCamposCartao({ limite: 0.001 })).toStrictEqual({ limite: null });
    expect(lerCamposCartao({ limite: null })).toStrictEqual({ limite: null });
  });

  it("só olha os campos presentes e ignora os outros", () => {
    expect(lerCamposCartao({})).toStrictEqual({});
    expect(lerCamposCartao({ nome: "X", arquivado: true, limite: 10 })).toStrictEqual({ limite: 10 });
    expect(lerCamposCartao({ fechamento: 25, vencimento: null, cor: "azul" })).toStrictEqual({
      fechamento: 25,
      vencimento: null,
      cor: "azul",
    });
  });

  it("recusa valores inválidos com a mensagem de cada campo", () => {
    expect(lerCamposCartao({ fechamento: 32 })).toStrictEqual({ erro: "Dia de fechamento inválido (1 a 31)" });
    expect(lerCamposCartao({ fechamento: 0 })).toStrictEqual({ erro: "Dia de fechamento inválido (1 a 31)" });
    expect(lerCamposCartao({ vencimento: 2.5 })).toStrictEqual({ erro: "Dia de vencimento inválido (1 a 31)" });
    expect(lerCamposCartao({ limite: -5 })).toStrictEqual({ erro: "Limite do cartão inválido" });
    expect(lerCamposCartao({ limite: "100" })).toStrictEqual({ erro: "Limite do cartão inválido" });
    expect(lerCamposCartao({ cor: "preto" })).toStrictEqual({ erro: "Escolha uma das cores da lista." });
    expect(lerCamposCartao({ cor: null })).toStrictEqual({ erro: "Escolha uma das cores da lista." });
  });
});

describe("paleta dos cartões", () => {
  // Contraste WCAG 2.x do texto branco sobre a cor
  const canal = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminancia = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => canal(parseInt(hex.slice(i, i + 2), 16) / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrasteComBranco = (hex: string) => 1.05 / (luminancia(hex) + 0.05);

  it("o contraste confere com valores conhecidos", () => {
    expect(contrasteComBranco("#000000")).toBeCloseTo(21, 5);
    expect(contrasteComBranco("#777777")).toBeCloseTo(4.48, 2);
  });

  it("toda cor tem as duas pontas e o texto branco fica legível (>= 4,5:1) nas duas", () => {
    for (const cor of CORES_CARTAO) {
      const { de, ate } = PALETA_CARTAO[cor];
      expect(de, cor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(ate, cor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrasteComBranco(de), `${cor} ${de}`).toBeGreaterThanOrEqual(4.5);
      expect(contrasteComBranco(ate), `${cor} ${ate}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

const MSG_NOME = "Nome do cartão: de 1 a 24 caracteres (letras, números, espaço e . & ' + -).";
const MSG_COR = "Escolha uma das cores da lista.";
const MSG_REPETIDO = "Já existe um cartão com esse nome.";
const MSG_LIMITE = "Você já tem 10 cartões (contando os arquivados). Exclua um que não usa para cadastrar outro.";

/** 10 cartões, o primeiro arquivado. */
const dezCartoes = (): MapaCartoes =>
  Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [`Cartao ${i + 1}`, dados(i === 0 ? { arquivado: true } : {})])
  );

describe("criarNoMapa", () => {
  it("cria com o nome limpo, deixa vazio o que não veio e não mexe no mapa recebido", () => {
    const mapa: MapaCartoes = { Nubank: dados() };
    const copia = structuredClone(mapa);

    const r = criarNoMapa(mapa, { nome: " Inter ", cor: "laranja", limite: 3000 });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.cartao).toStrictEqual({ nome: "Inter", cor: "laranja", limite: 3000, fechamento: null, vencimento: null });
    expect(r.mapa).toStrictEqual({
      Nubank: dados(),
      Inter: { cor: "laranja", limite: 3000, fechamento: null, vencimento: null },
    });
    expect(mapa).toStrictEqual(copia);
  });

  it("cartão novo nunca nasce arquivado", () => {
    const r = criarNoMapa({}, { nome: "Inter", cor: "azul", arquivado: true });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.mapa.Inter).toStrictEqual({ cor: "azul", limite: null, fechamento: null, vencimento: null });
  });

  it("nome que existe em Object (constructor) é um nome como outro qualquer", () => {
    const r = criarNoMapa({}, { nome: "constructor", cor: "azul" });

    if ("erro" in r) throw new Error(r.erro);
    expect(Object.keys(r.mapa)).toEqual(["constructor"]);
  });

  it("nome repetido em outra caixa é recusado com 409", () => {
    expect(criarNoMapa({ Nubank: dados() }, { nome: "NUBANK", cor: "azul" })).toStrictEqual({
      erro: MSG_REPETIDO,
      status: 409,
    });
  });

  it("até 10 cartões, contando os arquivados", () => {
    const mapa = dezCartoes();
    expect(criarNoMapa(mapa, { nome: "Inter", cor: "azul" })).toStrictEqual({ erro: MSG_LIMITE, status: 400 });

    delete mapa["Cartao 10"];
    expect("erro" in criarNoMapa(mapa, { nome: "Inter", cor: "azul" })).toBe(false);
  });

  it("nome repetido é avisado antes do limite de 10", () => {
    expect(criarNoMapa(dezCartoes(), { nome: "cartao 3", cor: "azul" })).toStrictEqual({
      erro: MSG_REPETIDO,
      status: 409,
    });
  });

  it("recusa nome, cor e campos inválidos", () => {
    expect(criarNoMapa({}, { nome: "a".repeat(25), cor: "azul" })).toStrictEqual({ erro: MSG_NOME, status: 400 });
    expect(criarNoMapa({}, { cor: "azul" })).toStrictEqual({ erro: MSG_NOME, status: 400 });
    expect(criarNoMapa({}, { nome: "Inter" })).toStrictEqual({ erro: MSG_COR, status: 400 });
    expect(criarNoMapa({}, { nome: "Inter", cor: "preto" })).toStrictEqual({ erro: MSG_COR, status: 400 });
    expect(criarNoMapa({}, { nome: "Inter", cor: "azul", vencimento: 40 })).toStrictEqual({
      erro: "Dia de vencimento inválido (1 a 31)",
      status: 400,
    });
  });
});

describe("editarNoMapa", () => {
  const base = (): MapaCartoes => ({
    Nubank: dados({ limite: 5000, fechamento: 25, vencimento: 5 }),
    Inter: dados({ cor: "laranja", arquivado: true, limite: 1000 }),
  });
  const NAO_ENCONTRADO = { erro: "Cartão não encontrado.", status: 404 };

  it("cartão fora do mapa (inclusive nomes de Object ou em outra caixa) dá 404", () => {
    expect(editarNoMapa({}, { nome: "toString", limite: 10 })).toStrictEqual(NAO_ENCONTRADO);
    expect(editarNoMapa(base(), { nome: "nubank", limite: 10 })).toStrictEqual(NAO_ENCONTRADO);
    expect(editarNoMapa(base(), { limite: 10 })).toStrictEqual(NAO_ENCONTRADO);
  });

  it("muda só o que veio e não mexe no mapa recebido", () => {
    const mapa = base();
    const copia = structuredClone(mapa);

    const r = editarNoMapa(mapa, { nome: "Nubank", limite: 6000 });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.cartao).toStrictEqual({ nome: "Nubank", limite: 6000, fechamento: 25, vencimento: 5, cor: "roxo" });
    expect(r.mapa).toStrictEqual({ ...copia, Nubank: { limite: 6000, fechamento: 25, vencimento: 5, cor: "roxo" } });
    expect(r.renomeado).toBeNull();
    expect(mapa).toStrictEqual(copia);
  });

  it("renomear leva cor, limite e arquivado para o nome novo", () => {
    const r = editarNoMapa(base(), { nome: "Inter", novoNome: " Inter Black " });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.renomeado).toStrictEqual({ de: "Inter", para: "Inter Black" });
    expect(Object.keys(r.mapa).sort()).toEqual(["Inter Black", "Nubank"]);
    expect(r.mapa["Inter Black"]).toStrictEqual({
      limite: 1000,
      fechamento: null,
      vencimento: null,
      cor: "laranja",
      arquivado: true,
    });
    expect(r.cartao.nome).toBe("Inter Black");
  });

  it("renomear só trocando maiúsculas é permitido", () => {
    const r = editarNoMapa({ nubank: dados() }, { nome: "nubank", novoNome: "Nubank" });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.renomeado).toStrictEqual({ de: "nubank", para: "Nubank" });
    expect(Object.keys(r.mapa)).toEqual(["Nubank"]);
  });

  it("novoNome igual ao atual depois de limpo não conta como renomear", () => {
    const r = editarNoMapa(base(), { nome: "Nubank", novoNome: " Nubank " });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.renomeado).toBeNull();
    expect(Object.keys(r.mapa).sort()).toEqual(["Inter", "Nubank"]);
  });

  it("recusa renomear para o nome de outro cartão (409) ou para nome inválido (400)", () => {
    expect(editarNoMapa(base(), { nome: "Inter", novoNome: "NUBANK" })).toStrictEqual({
      erro: MSG_REPETIDO,
      status: 409,
    });
    expect(editarNoMapa(base(), { nome: "Inter", novoNome: "a:b" })).toStrictEqual({ erro: MSG_NOME, status: 400 });
  });

  it("arquiva, reativa e recusa arquivado que não é booleano", () => {
    const arquivar = editarNoMapa(base(), { nome: "Nubank", arquivado: true });
    const reativar = editarNoMapa(base(), { nome: "Inter", arquivado: false });

    if ("erro" in arquivar || "erro" in reativar) throw new Error("recusado");
    expect(arquivar.mapa.Nubank.arquivado).toBe(true);
    expect(reativar.mapa.Inter).toStrictEqual({ limite: 1000, fechamento: null, vencimento: null, cor: "laranja" });
    expect(editarNoMapa(base(), { nome: "Nubank", arquivado: "sim" })).toStrictEqual({
      erro: "arquivado deve ser verdadeiro ou falso",
      status: 400,
    });
  });

  it("troca a cor e recusa campos inválidos", () => {
    const r = editarNoMapa(base(), { nome: "Nubank", cor: "azul", vencimento: null });

    if ("erro" in r) throw new Error(r.erro);
    expect(r.cartao).toStrictEqual({ nome: "Nubank", limite: 5000, fechamento: 25, vencimento: null, cor: "azul" });
    expect(editarNoMapa(base(), { nome: "Nubank", fechamento: 0 })).toStrictEqual({
      erro: "Dia de fechamento inválido (1 a 31)",
      status: 400,
    });
    expect(editarNoMapa(base(), { nome: "Nubank", cor: "preto" })).toStrictEqual({ erro: MSG_COR, status: 400 });
  });
});

describe("excluirDoMapa", () => {
  const base = (): MapaCartoes => ({ Inter: dados({ cor: "laranja", limite: 1000 }), Nubank: dados() });

  it("em uso: arquiva, mantendo limite e cor, sem mexer no mapa recebido", () => {
    const mapa = base();
    const copia = structuredClone(mapa);

    const r = excluirDoMapa(mapa, "Inter", true);

    expect(r.acao).toBe("arquivado");
    expect(r.mapa).toStrictEqual({
      Inter: { limite: 1000, fechamento: null, vencimento: null, cor: "laranja", arquivado: true },
      Nubank: dados(),
    });
    expect(mapa).toStrictEqual(copia);
  });

  it("sem uso: tira do mapa", () => {
    const mapa = base();

    const r = excluirDoMapa(mapa, "Inter", false);

    expect(r.acao).toBe("excluido");
    expect(r.mapa).toStrictEqual({ Nubank: dados() });
    expect(Object.keys(mapa)).toEqual(["Inter", "Nubank"]);
  });
});

describe("mesclarConfigAntiga (Preferências salvas por um app antigo)", () => {
  it("atualiza limite e datas do cartão que existe e preserva cor e arquivado", () => {
    const mapa: MapaCartoes = {
      Nubank: { cor: "verde", arquivado: true, limite: 5000, fechamento: 25, vencimento: 5 },
    };
    const copia = structuredClone(mapa);

    expect(mesclarConfigAntiga(mapa, { Nubank: { limite: 6000, fechamento: 20, vencimento: 1 } })).toStrictEqual({
      mapa: { Nubank: { cor: "verde", arquivado: true, limite: 6000, fechamento: 20, vencimento: 1 } },
    });
    expect(mapa).toStrictEqual(copia);
  });

  it("nunca cria cartão (nem com nomes de Object) nem apaga os que não vieram", () => {
    expect(mesclarConfigAntiga({}, { Nubank: { limite: null, fechamento: null, vencimento: null } })).toStrictEqual({
      mapa: {},
    });
    expect(mesclarConfigAntiga({}, { constructor: { limite: 1 } })).toStrictEqual({ mapa: {} });

    const mapa: MapaCartoes = { Roxinho: dados({ limite: 5000 }), Inter: dados({ cor: "laranja" }) };
    expect(mesclarConfigAntiga(mapa, { Nubank: { limite: 6000, fechamento: 20, vencimento: 1 } })).toStrictEqual({
      mapa: { Roxinho: dados({ limite: 5000 }), Inter: dados({ cor: "laranja" }) },
    });
  });

  it("ignora cor e arquivado mandados junto", () => {
    const mapa: MapaCartoes = { Nubank: dados({ cor: "verde", arquivado: true }) };

    expect(mesclarConfigAntiga(mapa, { Nubank: { limite: 100, cor: "preto", arquivado: false } })).toStrictEqual({
      mapa: { Nubank: dados({ cor: "verde", arquivado: true, limite: 100 }) },
    });
  });

  it("cartão chamado erro ou status não faz o resultado parecer uma recusa", () => {
    const r = mesclarConfigAntiga({ erro: dados(), status: dados() }, { erro: { limite: 10 } });

    expect("erro" in r).toBe(false);
    expect(r).toStrictEqual({ mapa: { erro: dados({ limite: 10 }), status: dados() } });
  });

  it("recusa formato inválido", () => {
    const mapa: MapaCartoes = { Nubank: dados() };

    expect(mesclarConfigAntiga(mapa, "x")).toStrictEqual({ erro: "cartoes inválido", status: 400 });
    expect(mesclarConfigAntiga(mapa, [])).toStrictEqual({ erro: "cartoes inválido", status: 400 });
    expect(mesclarConfigAntiga(mapa, { Nubank: 5 })).toStrictEqual({ erro: "Dados inválidos para Nubank", status: 400 });
    expect(mesclarConfigAntiga(mapa, { Nubank: { vencimento: 40 } })).toStrictEqual({
      erro: "Dia de vencimento inválido (1 a 31)",
      status: 400,
    });
  });
});
