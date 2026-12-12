# Vários cartões de crédito — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O usuário cadastra até 10 cartões (nome, cor, limite, fechamento, vencimento), lança e importa compras escolhendo o cartão e vê/paga a fatura de cada um, sem mudar nada do histórico de quem já usa o Nubank.

**Architecture:** Sem coluna nova: `User.cartoes` (Json) vira a lista de cartões (mapa nome → dados) e `Expense`/`Parcelamento`/`Pagamento` continuam guardando o nome. Toda regra do mapa (validar, ler, criar, editar, mesclar, excluir) é função pura em `lib/cartoes.ts`; a rota `/api/cartoes` só trava a linha do usuário, chama a função pura e, ao renomear, atualiza compras, parcelamentos, pagamentos e a versão dos meses na mesma transação. A tela lê a lista em `GET /api/cartoes` e agrupa as compras do mês por cartão com `faturasDoMes` (pura).

**Tech Stack:** Next.js 16.5 (App Router, route handlers), React 19, Prisma 7.10 (adapter `pg`, transação interativa + `$queryRaw`), Postgres local / Neon, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-varios-cartoes-design.md`

## Global Constraints
- Até **10 cartões** por conta (`MAX_CARTOES = 10`), contando os arquivados.
- Nome: aparado, **1–24 caracteres**, letras/números/espaço e `. & ' + -`; único **sem diferenciar maiúsculas**.
- Paleta fixa, nesta ordem: roxo, laranja, grafite, vermelho, azul, verde, rosa, dourado. Texto branco sobre a cor com contraste **≥ 4,5:1**, nos dois temas. Nada de bandeira, número ou logotipo de banco: só nome e cor.
- `limite`, `fechamento` (1–31) e `vencimento` (1–31) são opcionais.
- **Sem coluna nova.** `User.cartoes` = `{ [nome]: { limite, fechamento, vencimento, cor, arquivado?: true } }`. `Expense.cartao`, `Parcelamento.cartao` e `Pagamento.chave = "fatura:<nome>"` guardam o nome.
- A API aceita qualquer nome do mapa do usuário (**arquivado também**); nome fora do mapa é recusado.
- Ordem: alfabética (pt-BR, sem diferenciar maiúsculas nem acentos).
- Cartão padrão das novas compras: o último usado (`localStorage` `fluxopay-ultimo-cartao`); senão o primeiro ativo.
- Arquivado: some das escolhas de novas compras, do formulário/importação e dos lembretes (e-mail e aviso de vencimento do app); o histórico continua aparecendo; pode ser reativado.
- Renomear: uma transação troca o nome no mapa, em `Expense`, `Parcelamento` e `Pagamento` e sobe `atualizadoEm` dos meses com compras nele. Permitido com meses concluídos.
- Excluir: só se nada usa o cartão; senão vira arquivar.
- `PUT /api/preferencias` com `cartoes` (cliente antigo) só mescla limite/fechamento/vencimento de cartões que já existem — nunca cria, apaga, nem mexe em cor/arquivado.
- Fatura continua sendo "compras do mês" (regra pelo ciclo de fechamento fica fora — decisão A pendente).
- Intactos: salvamento manual do mês, mês concluído (409), limite de 60%, dicas só educativas.
- Migration só de dados, aplicada no **Neon antes do push**.
- Layout conferido em 320, 360, 414, 768, 900, 1024, 1100, 1280, 1440 e 1920 px, claro e escuro.
- Commits só na branch `varios-cartoes`, mensagens em português no estilo do histórico. Push/merge na `main` só quando o usuário pedir (push na main publica).
- Um só `next dev` por pasta: desenvolvedor e designer usam o mesmo servidor (preview `fluxopay-dev`). Testes com usuários de teste no Postgres local, apagados no fim. Nunca mexer nos dados de `joaovictor12`/`jotinha12`.

## Review Focus
1. Cliente antigo (PWA aberto com o JS velho) salvando Preferências com `{ Nubank: {...} }` depois que o Nubank foi renomeado, arquivado ou nunca existiu: nada é criado nem apagado; cor e arquivado ficam. → teste na Tarefa 2.
2. Nomes com `&`, `+`, `'` e acento ("C&A", "Visa+", "D'Ávila") passando por API, HTML e CSV sem virar outro nome. Em query string `?nome=C&A` chega "C" e `?nome=Visa+` chega "Visa ": por isso o DELETE recebe o nome no corpo JSON. → teste na Tarefa 1 + verificação na Tarefa 5.
3. Renomear só trocando maiúsculas (`nubank` → `Nubank`) é permitido; criar/renomear para `NUBANK` com `Nubank` existente é recusado (409). → teste na Tarefa 2.
4. Compras de cartão arquivado ou de nome fora da lista (renomeado em outro aparelho) continuam aparecendo na aba Cartões e somando no total. → teste na Tarefa 9.
5. Nome com acento em forma decomposta (texto colado no iPhone/Mac) ou com espaços nas pontas: "Itaú" vale e é o mesmo nome. → teste na Tarefa 1.

## Riscos e armadilhas
- **Cliente PWA antigo.** Não há service worker: o JS velho só vive enquanto o app fica aberto (no iPhone, pode ser dias). Ele usa "Nubank" fixo e funciona enquanto o Nubank existir no mapa.
- Preferências: o PUT agora só mescla. Pode voltar limite/datas do Nubank para os valores que o app velho leu antes — aceito no design.
- Se o cartão for renomeado, o app velho recebe 409 ao salvar e não vê, na aba dele, as compras dos outros cartões. Os totais continuam certos e nada se perde.
- Na publicação: fechar o app no iPhone (arrastar para cima) e abrir de novo antes de mexer nos cartões.
- `/nubank-card.png` é apagada; no app velho a imagem só some (alt vazio).
- **Conflito de versão do mês.** Renomear sobe a versão dos meses com compras no cartão, então outra aba/aparelho cai no aviso "mudou em outro aparelho" ao salvar e recarrega — agora recarregando também a lista de cartões.
- Compra num cartão que sumiu (renomeado/excluído em outro aparelho) também vira 409 de conflito.
- Na própria aba, renomear/excluir exige o mês salvo, e o mês recarrega depois de renomear.
- A transação de renomear grava meses antes de compras (mesma ordem do `POST /api/finance`) para não dar deadlock.
- **Meses concluídos.**
- Renomear muda o rótulo neles; os totais não mudam.
- Excluir nunca apaga histórico: vira arquivar.
- Marcar/desmarcar fatura em mês concluído continua recusado (`recusarSeAtingeConcluidos`).
- **E-mails de lembrete.**
- O cron lê o mapa limpo e pula arquivados: um item "Fatura <nome>" por cartão com vencimento e valor.
- Nomes já são escapados no HTML (`esc`).
- Renomear leva junto o "pago" (`Pagamento.chave`), então não há lembrete repetido.
- **Export CSV.** Sem mudança de código: a coluna "Cartão" já traz o nome. Depois de renomear, todo o histórico sai com o nome novo. Nome começando com `+`/`-` já é neutralizado por `campo()`.
- **Ordem do deploy.** Sem a migration, quem usa Nubank e nunca preencheu o limite teria as compras recusadas (Nubank fora do mapa). Por isso: migration no Neon e push logo em seguida. Se alguém salvar Preferências no app velho nesse intervalo, a `cor` some e a leitura volta para roxo, sem dano.
- **CSV de outros bancos.** O leitor (`lib/fatura.ts`) entende o formato do Nubank; a janela avisa.
- **Corrida rara.** Salvar o mês no mesmo instante em que outra aba renomeia pode gravar uma compra com o nome antigo. Ela aparece como cartão "fora da lista", e cadastrar um cartão com esse nome a reconecta.

## Decisões em aberto (só o usuário)
1. Os 10 cartões contam os arquivados? Plano: sim (a lista não cresce sem fim). Alternativa: contar só ativos.
2. Mudar o cartão de uma compra já lançada? Não está no design; hoje é apagar e lançar de novo. Plano: fora (o PATCH de parcelamentos continua sem `cartao`).
3. Importar CSV de outros bancos? Plano: só o formato Nubank, com aviso na janela.

## Quem mexe em quê

| Arquivo | Dono | Tarefas |
|---|---|---|
| `lib/cartoes.ts`, `tests/cartoes.test.ts` | desenvolvedor | 1, 2, 14 (o designer só ajusta valores de `PALETA_CARTAO`, na 13) |
| `prisma/migrations/20261209120000_cartoes_nubank/`, `prisma/schema.prisma` (só comentários) | desenvolvedor | 3 |
| `lib/servidor-cartoes.ts`, `app/api/cartoes/route.ts`, `app/api/{finance,parcelamentos,pagamentos,preferencias,cron/lembretes}/route.ts` | desenvolvedor | 4, 5 |
| `lib/fatura-cartao.ts`, `lib/fechamento.ts`, `lib/dicas.ts` + testes | desenvolvedor | 9 |
| `app/dados.ts`, `app/painel.tsx`, `app/fechar-mes.tsx` | desenvolvedor | 9–12 |
| `app/lista-gastos.tsx`, `app/importar-fatura.tsx` | desenvolvedor | 10 |
| `app/preferencias.tsx` | desenvolvedor | 11 |
| `app/novo-gasto.tsx`, `app/simulador.tsx` | desenvolvedor | 12 |
| `README.md`, `tests/validacao.test.ts`, `public/nubank-card.png` | desenvolvedor | 14 |
| `app/app.css`, `app/icones.tsx`, `app/cartao-info.tsx`, `app/lancamentos.tsx`, `app/mini-cartao.tsx` | designer | 6, 13 |
| `app/seletor-cartoes.tsx`, `app/escolha-cartao.tsx` | designer | 7, 13 |
| `app/form-cartao.tsx`, `app/gestao-cartoes.tsx` | designer | 8, 13 |

- **Antes de tudo:** o trabalho da aba Simular (outro agente) commitado na `main` — ele mexe em `painel.tsx`, `app.css`, `icones.tsx`, `simulador.tsx`. Depois: `git switch -c varios-cartoes`; `npx vitest run` verde como linha de base.
- **Desenvolvedor:** 1 → 2 → 3 → 4 → 5 → (espera 6) 9 → (espera 7) 10 → (espera 8) 11 → 12 → (espera 13) 14.
- **Designer:** (espera 1) 6 → 7 → 8 → (espera 12) 13.
- Enquanto os dois trabalham em paralelo, `tsc`/`lint` podem acusar arquivo do outro em andamento: confira só os seus. O verde completo é exigido a partir da Tarefa 9.
- O designer não muda lógica de dados; se precisar de algo em arquivo do desenvolvedor, anota para ele. O desenvolvedor não cria CSS: usa os componentes e classes do designer.
- Números de linha citados são aproximados (o simulador pode ter deslocado `painel.tsx`).

---

### Tarefa 1 (desenvolvedor) — `lib/cartoes.ts`: tipos, cores, validação e leitura

**Files:**
- Modify: `lib/cartoes.ts` — só acrescenta. `CARTOES`, `Cartao` e `cartaoValido` ficam, com `/** @deprecated */`, até a Tarefa 14. `ConfigCartao` não muda.
- Create: `tests/cartoes.test.ts`

**Interfaces:**
- Consumes: `inteiroEntre`, `valorNaoNegativo` (`lib/api.ts`); `arredondar` (`lib/calculos.ts`).
- Produces:
```ts
export const MAX_CARTOES = 10;
export const MAX_NOME_CARTAO = 24;
export const CORES_CARTAO = ["roxo", "laranja", "grafite", "vermelho", "azul", "verde", "rosa", "dourado"] as const;
export type CorCartao = (typeof CORES_CARTAO)[number];
export const COR_PADRAO: CorCartao = "roxo";
export const PALETA_CARTAO: Record<CorCartao, { de: string; ate: string }>;
// `type`, não `interface`: o mapa precisa ser aceito como Json do Prisma sem cast (como o ConfigCartao de hoje)
export type DadosCartao = ConfigCartao & { cor: CorCartao; arquivado?: true };
export type MapaCartoes = Record<string, DadosCartao>;
export type CartaoSalvo = DadosCartao & { nome: string };
export type CamposCartao = Partial<Pick<DadosCartao, "limite" | "fechamento" | "vencimento" | "cor">>;
export function limparNomeCartao(v: unknown): string | null;
export const corValida: (v: unknown) => v is CorCartao;
export function nomeNoMapa(mapa: MapaCartoes, nome: unknown): nome is string;
export function nomeExiste(nomes: string[], nome: string, ignorar?: string): boolean;
export function lerCartoes(bruto: unknown): MapaCartoes;
export function listarCartoes(mapa: MapaCartoes): CartaoSalvo[];
export function cartoesAtivos<T extends { arquivado?: true }>(lista: T[]): T[];
export function proximaCor(lista: { cor: CorCartao }[]): CorCartao;
export function cartaoPadrao(ativos: { nome: string }[], ultimo: string | null): string | null;
export function lerCamposCartao(b: Record<string, unknown>): CamposCartao | { erro: string };
```
- `PALETA_CARTAO` (branco sobre cada ponta ≥ 4,5:1, já conferido):
- roxo `#a034f2 → #5b21b6` (o roxo de hoje)
- laranja `#c2410c → #7c2d12`
- grafite `#4b5563 → #111827`
- vermelho `#b91c1c → #7f1d1d`
- azul `#1d4ed8 → #1e3a8a`
- verde `#15803d → #14532d`
- rosa `#be185d → #831843`
- dourado `#a16207 → #713f12`
- Regras:
- `limparNomeCartao`: `normalize("NFC").trim()`, 1 a 24 caracteres, `/^[\p{L}\p{N} .&'+-]+$/u` (o TS do projeto aceita); senão `null`. Sem o NFC, "Itaú" decomposto (5 caracteres) é recusado.
- `nomeNoMapa`: `typeof nome === "string" && Object.hasOwn(mapa, nome)`. Nunca `in`: `"toString" in {}` é true.
- `nomeExiste`: compara `trim().toLocaleLowerCase("pt-BR")`. `ignorar` (comparação exata) é o próprio cartão ao renomear.
- `lerCartoes`:
  - não-objeto → `{}`;
  - pula chave com `limparNomeCartao(chave) !== chave`, valor não-objeto e nome repetido sem diferenciar maiúsculas (fica o primeiro);
  - `limite` > 0, senão `null`; dias inteiros 1–31, senão `null`;
  - cor inválida/ausente → `COR_PADRAO`;
  - `arquivado: true` só se `=== true` (senão a chave nem aparece);
  - não corta em 10.
- `listarCartoes`: `a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })`.
- `proximaCor`: a primeira cor que ninguém usa; todas usadas → `CORES_CARTAO[lista.length % 8]`.
- `cartaoPadrao`: `ultimo` se estiver em `ativos`; senão o primeiro; senão `null`.
- `lerCamposCartao`: olha só as chaves presentes (`!== undefined`).
  - `limite`: `null`/0 → `null`; `valorNaoNegativo` → `arredondar`; senão `"Limite do cartão inválido"`.
  - `fechamento`/`vencimento`: `null` → `null`; `inteiroEntre(v, 1, 31)`; senão `"Dia de fechamento inválido (1 a 31)"` / `"Dia de vencimento inválido (1 a 31)"`.
  - `cor`: inválida → `"Escolha uma das cores da lista."`.

- [ ] **Step 1: testes que falham** (`tests/cartoes.test.ts`):
- **`limparNomeCartao`:**
  - `"  Inter  "` → `"Inter"`.
  - `"C&A"`, `"Banco do Brasil"`, `"D'Ávila"`, `"Visa+"`, `"Nu-bank"`, `"Cartão 2"` → iguais.
  - `"Ita\u0075\u0301"` → `"Itaú"` com `length` 4.
  - `"a".repeat(24)` ok; `"a".repeat(25)` → `null`.
  - `""`, `"   "`, `"Nubank💜"`, `"a:b"`, `"<b>"`, `123`, `null` → `null`.
- **`corValida`:** `"roxo"` true; `"Roxo"`, `"preto"`, `null` false.
- **`nomeNoMapa`:**
  - `({}, "constructor")` e `({}, "toString")` → false.
  - `({ Nubank: x }, "Nubank")` → true; com `"nubank"` → false; com `123` → false.
- **`nomeExiste`:**
  - `(["Nubank", "Inter"], " nubank ")` → true.
  - `(["Nubank"], "NUBANK", "Nubank")` → false.
  - `(["Itaú"], "ITAÚ")` → true.
  - `([], "x")` → false.
- **`lerCartoes`:**
  - `null`, `[]`, `"x"`, `42` → `{}`.
  - Legado `{ Nubank: { limite: 5000, fechamento: 25, vencimento: 5 } }` → `toEqual({ Nubank: { limite: 5000, fechamento: 25, vencimento: 5, cor: "roxo" } })`.
  - `{ Inter: { limite: -1, fechamento: 40, vencimento: "5", cor: "verde", arquivado: "sim" } }` → `{ Inter: { limite: null, fechamento: null, vencimento: null, cor: "verde" } }`.
  - `arquivado: true` é mantido.
  - `{ " Inter": {…}, "Nu:bank": {…}, C6: 5 }` → `{}`.
  - `{ Inter: {…}, inter: {…} }` → uma chave só.
- **`listarCartoes`** de `{ Nubank, itaú, Inter, C6 }` → nomes `["C6", "Inter", "itaú", "Nubank"]`, cada item com `nome` + dados.
- **`cartoesAtivos`** tira os `arquivado: true`.
- **`proximaCor`:** `([])` → `"roxo"`; `([{ cor: "roxo" }])` → `"laranja"`; as 8 usadas → `"roxo"`.
- **`cartaoPadrao`:**
  - `([{ nome: "Inter" }, { nome: "Nubank" }], "Nubank")` → `"Nubank"`.
  - O mesmo com `"Velho"` → `"Inter"`.
  - `([], "Inter")` → `null`.
- **`lerCamposCartao`:**
  - `{ limite: 1234.567 }` → `{ limite: 1234.57 }`; `{ limite: 0 }` → `{ limite: null }`; `{}` → `{}`.
  - `{ fechamento: 32 }`, `{ vencimento: 2.5 }`, `{ limite: -5 }`, `{ limite: "100" }`, `{ cor: "preto" }` → `{ erro }` com as mensagens acima.
- **Paleta:** toda cor de `CORES_CARTAO` tem entrada, e o contraste WCAG do branco com `de` e com `ate` é ≥ 4,5. A função de contraste fica no próprio teste.
- [ ] **Step 2:** `npx vitest run tests/cartoes.test.ts` → FAIL (funções não existem).
- [ ] **Step 3:** Implementar em `lib/cartoes.ts`.
- [ ] **Step 4:** `npx vitest run` → tudo PASS; `npx tsc --noEmit` sem erros.
- [ ] **Step 5:** `git add lib/cartoes.ts tests/cartoes.test.ts` · `git commit -m "Cartões: tipos, cores, validação e leitura do mapa"`

### Tarefa 2 (desenvolvedor) — criar, editar, mesclar e excluir no mapa (puro)

**Files:** Modify `lib/cartoes.ts`, `tests/cartoes.test.ts`

**Interfaces:**
- Consumes: tudo da Tarefa 1.
- Produces:
```ts
export type Recusa = { erro: string; status: 400 | 404 | 409 };
export function criarNoMapa(mapa: MapaCartoes, entrada: Record<string, unknown>): { mapa: MapaCartoes; cartao: CartaoSalvo } | Recusa;
export function editarNoMapa(mapa: MapaCartoes, entrada: Record<string, unknown>):
  { mapa: MapaCartoes; cartao: CartaoSalvo; renomeado: { de: string; para: string } | null } | Recusa;
/** `nome` precisa existir (a rota devolve 404 antes). */
export function excluirDoMapa(mapa: MapaCartoes, nome: string, emUso: boolean): { mapa: MapaCartoes; acao: "excluido" | "arquivado" };
export function mesclarConfigAntiga(mapa: MapaCartoes, bruto: unknown): MapaCartoes | Recusa;
```
- Regras. Nenhuma altera o `mapa` recebido: todas devolvem cópia.
- **`criarNoMapa`** confere, nesta ordem:
  1. `nome` via `limparNomeCartao` → senão 400 `"Nome do cartão: de 1 a 24 caracteres (letras, números, espaço e . & ' + -)."`;
  2. `cor` obrigatória e válida → senão 400 `"Escolha uma das cores da lista."`;
  3. limite/fechamento/vencimento via `lerCamposCartao` (ausente = `null`; erro → 400);
  4. repetido (`nomeExiste`) → 409 `"Já existe um cartão com esse nome."`;
  5. `Object.keys(mapa).length >= MAX_CARTOES` → 400 `"Você já tem 10 cartões (contando os arquivados). Exclua um que não usa para cadastrar outro."`.

  Cartão novo nunca nasce arquivado.
- **`editarNoMapa`:**
  - `entrada.nome` precisa ser chave exata (`nomeNoMapa`), senão 404 `"Cartão não encontrado."`.
  - `novoNome` (opcional): `limparNomeCartao` (400); repetido com outro cartão (`nomeExiste` com `ignorar = nome`) → 409.
  - Campos via `lerCamposCartao`, só os presentes.
  - `arquivado` presente: precisa ser boolean (senão 400 `"arquivado deve ser verdadeiro ou falso"`); `true` → `arquivado: true`; `false` → remove a chave.
  - `renomeado` só quando `novoNome !== nome`. Mudar só maiúsculas conta como renomear.
- **`excluirDoMapa`:** `emUso` → mesmo cartão com `arquivado: true`, `"arquivado"`; senão sem a chave, `"excluido"`.
- **`mesclarConfigAntiga`:**
  - não-objeto → 400 `"cartoes inválido"`;
  - valor não-objeto → 400 `` `Dados inválidos para ${nome}` ``;
  - limite/fechamento/vencimento validados com `lerCamposCartao` (erro → 400);
  - aplica só nos nomes que existem (`nomeNoMapa`) e só nesses 3 campos. Nunca cria, apaga, nem muda cor/arquivado.

- [ ] **Step 1: testes que falham:**
- **`criarNoMapa`:**
  - `({}, { nome: " Inter ", cor: "laranja", limite: 3000 })` → `cartao` `toEqual({ nome: "Inter", cor: "laranja", limite: 3000, fechamento: null, vencimento: null })`; o mapa novo tem "Inter".
  - Com `{ Nubank }` e `{ nome: "NUBANK", cor: "azul" }` → status 409 (Review Focus 3).
  - `({}, { nome: "constructor", cor: "azul" })` → cria.
  - Mapa com 10 (um deles arquivado) → 400. Sem cor → 400. Cor `"preto"` → 400. Nome com 25 letras → 400.
- **`editarNoMapa`:**
  - `({}, { nome: "toString", limite: 10 })` → 404.
  - `(m, { nome: "Nubank", limite: 6000 })` → só o limite muda, cor e datas iguais, `renomeado` null, e `m` continua igual (`toEqual` com uma cópia feita antes).
  - `{ nome: "Nubank", novoNome: "Roxinho" }` → a chave antiga some, os dados (cor, limite, arquivado) vão junto, `renomeado` `{ de: "Nubank", para: "Roxinho" }`.
  - `{ nome: "nubank", novoNome: "Nubank" }` com `{ nubank }` → permitido, `renomeado` `{ de: "nubank", para: "Nubank" }` (Review Focus 3).
  - `{ nome: "Inter", novoNome: "NUBANK" }` com `{ Inter, Nubank }` → 409.
  - `arquivado: true` → `arquivado: true`; `false` → sem a chave; `"sim"` → 400.
- **`excluirDoMapa`:**
  - `(m, "Inter", true)` → `"arquivado"`, com limite e cor preservados.
  - `(m, "Inter", false)` → sem "Inter", `"excluido"`.
- **`mesclarConfigAntiga`:**
  - `({ Nubank: { cor: "verde", arquivado: true, limite: 5000, fechamento: 25, vencimento: 5 } }, { Nubank: { limite: 6000, fechamento: 20, vencimento: 1 } })` → limite 6000, datas 20 e 1, cor "verde" e `arquivado` preservados (Review Focus 1).
  - `({}, { Nubank: { limite: null, fechamento: null, vencimento: null } })` → `{}`.
  - `({ Roxinho, Inter }, { Nubank: {…} })` → igual ao de entrada.
  - `(m, "x")` → 400.
  - `(m, { Nubank: { vencimento: 40 } })` → 400 `"Dia de vencimento inválido (1 a 31)"`.
- [ ] **Step 2:** `npx vitest run tests/cartoes.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npx vitest run` → PASS; `npx tsc --noEmit` sem erros.
- [ ] **Step 5:** `git add lib/cartoes.ts tests/cartoes.test.ts` · `git commit -m "Cartões: criar, editar, mesclar e excluir no mapa (funções puras)"`

### Tarefa 3 (desenvolvedor) — migration de dados: quem usa o Nubank ganha o cartão roxo

**Files:**
- Create: `prisma/migrations/20261209120000_cartoes_nubank/migration.sql`
- Modify: `prisma/schema.prisma`, só comentários.
- `User.cartoes` (linha 26): `{ "Nubank": { "limite": 5000, "fechamento": 25, "vencimento": 5, "cor": "roxo" } }`, e `"arquivado": true` só quando arquivado.
- `Expense.cartao` (linha 117) e `Pagamento` (linha 185): o nome vem da lista do usuário.
- Comentário não gera migration.

**Interfaces:** Produces o mapa no formato da Tarefa 1 para todo usuário existente.

- [ ] **Step 1:** Criar 4 usuários de teste no Postgres local (script `pg` + `bcryptjs` no scratchpad, com `emailVerificado` preenchido):
- `teste_cartao_a`: um `FinanceData` 2026-11 + `Expense` com `cartao` "Nubank".
- `teste_cartao_b`: `cartoes = {"Nubank":{"limite":null,"fechamento":null,"vencimento":null}}`, sem uso.
- `teste_cartao_c`: `cartoes` com limite 5000, fechamento 25, vencimento 5, sem uso.
- `teste_cartao_d`: só um `Pagamento` `"fatura:Nubank"` em 2026-11.
- [ ] **Step 2:** Escrever `migration.sql` exatamente assim:
```sql
-- Vários cartões: User.cartoes passa a ser a lista de cartões (nome -> dados).
-- 1) Quem já usa o Nubank (compra, parcelamento ou fatura paga) ou preencheu limite/fechamento/vencimento
--    ganha o cartão "Nubank" roxo, mantendo o que já tinha preenchido.
UPDATE "User" AS u
SET "cartoes" =
  (CASE WHEN jsonb_typeof(u."cartoes") = 'object' THEN u."cartoes" ELSE '{}'::jsonb END)
  || jsonb_build_object(
       'Nubank',
       jsonb_build_object('limite', NULL, 'fechamento', NULL, 'vencimento', NULL, 'cor', 'roxo')
       || (CASE WHEN jsonb_typeof(u."cartoes" -> 'Nubank') = 'object' THEN u."cartoes" -> 'Nubank' ELSE '{}'::jsonb END)
     )
WHERE EXISTS (SELECT 1 FROM "Expense" e JOIN "FinanceData" f ON f."id" = e."financeId"
              WHERE f."userId" = u."id" AND e."cartao" = 'Nubank')
   OR EXISTS (SELECT 1 FROM "Parcelamento" p WHERE p."userId" = u."id" AND p."cartao" = 'Nubank')
   OR EXISTS (SELECT 1 FROM "Pagamento" g WHERE g."userId" = u."id" AND g."chave" = 'fatura:Nubank')
   OR COALESCE(u."cartoes" -> 'Nubank' ->> 'limite',
               u."cartoes" -> 'Nubank' ->> 'fechamento',
               u."cartoes" -> 'Nubank' ->> 'vencimento') IS NOT NULL;

-- 2) O "Nubank" vazio (gravado ao salvar as Preferências) de quem nunca usou sai: começa sem cartão.
UPDATE "User"
SET "cartoes" = "cartoes" - 'Nubank'
WHERE jsonb_typeof("cartoes") = 'object'
  AND ("cartoes" -> 'Nubank') IS NOT NULL
  AND ("cartoes" -> 'Nubank' -> 'cor') IS NULL;
```
Cabe rodar mais de uma vez: a cor que já existe vence o padrão, e quem tem `cor` não perde o cartão.
- [ ] **Step 3:** `npx prisma migrate status` → mostra `20261209120000_cartoes_nubank` pendente. Depois `npx prisma migrate deploy` (banco local do `.env`) → "All migrations have been successfully applied." Use `deploy`, não `migrate dev`: migration escrita à mão, e o `dev` pode oferecer apagar o banco se achar diferença.
- [ ] **Step 4:** Script que imprime só o `cartoes` dos 4 usuários de teste:
- a e d → `{"Nubank":{"cor":"roxo","limite":null,"fechamento":null,"vencimento":null}}`;
- b → `{}`;
- c → `{"Nubank":{"cor":"roxo","limite":5000,"fechamento":25,"vencimento":5}}`.

Da conta `joaovictor12`, imprimir só `cartoes -> 'Nubank' ->> 'cor'` (esperado `roxo` se ela usava o Nubank), nada além disso.
- [ ] **Step 5:** Apagar os 4 usuários de teste (cascade); `npx vitest run` verde.
- [ ] **Step 6:** `git add prisma/migrations/20261209120000_cartoes_nubank prisma/schema.prisma` · `git commit -m "Cartões: migration que dá o Nubank roxo a quem já usava"`. **O Neon fica para a Tarefa 14.**

### Tarefa 4 (desenvolvedor) — conferir o cartão pelo mapa do usuário nas rotas que já existem

**Files:**
- Create: `lib/servidor-cartoes.ts`
- Modify:
- `app/api/finance/route.ts`: `gastoValido` (45-59), checagem depois da validação dos gastos (108).
- `app/api/parcelamentos/route.ts`: POST (80).
- `app/api/pagamentos/route.ts`: 28-29.
- `app/api/preferencias/route.ts`: tirar o `lerCartoes` local (26-42); GET (60); PUT (109-132).
- `app/api/cron/lembretes/route.ts`: 41-56.

**Interfaces:**
- Consumes: `lerCartoes`, `nomeNoMapa`, `listarCartoes`, `cartoesAtivos`, `mesclarConfigAntiga`, `MapaCartoes` (Tarefas 1–2).
- Produces (`lib/servidor-cartoes.ts`, só servidor):
```ts
/** Mapa limpo do usuário (1 consulta). */
export async function cartoesDoUsuario(userId: number): Promise<MapaCartoes>;
/** Transação com a linha do usuário travada: lê o mapa limpo e chama fn. Quem grava o mapa é fn (tx.user.update). */
export async function comCartoes<T>(userId: number, fn: (tx: Prisma.TransactionClient, mapa: MapaCartoes) => Promise<T>): Promise<T>;
```
`comCartoes` = `prisma.$transaction(async (tx) => { await tx.$queryRaw\`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE\`; … })`. `$queryRaw` existe no `TransactionClient` do Prisma 7. Duas edições do mapa ao mesmo tempo (duas abas) ficam em fila, e nenhuma se perde.
- Mudanças:
- **finance POST:**
  - `gastoValido` confere só o formato: `x.cartao == null || typeof x.cartao === "string"`.
  - Depois da validação, junta os nomes distintos não nulos. Se houver algum, `cartoesDoUsuario(userId)` — uma consulta por salvamento, só quando há compra em cartão.
  - Nome fora do mapa → `Response.json({ error: MSG_CARTOES, conflito: true }, { status: 409 })`, com `MSG_CARTOES = "Os cartões mudaram em outro aparelho. Recarregue para ver a versão mais nova."`. A tela já trata `conflito` oferecendo recarregar.
  - Arquivado vale.
- **parcelamentos POST:** `cartao != null && !nomeNoMapa(await cartoesDoUsuario(userId), cartao)` → `erro("Cartão não encontrado. Recarregue a página.")`. O PATCH não muda: não recebe `cartao`.
- **pagamentos PUT:** com `tipo === "fatura"`, a mesma checagem em `alvo`. Nome de cartão não tem `:`, então o `split(":")` continua certo.
- **preferencias:**
  - GET devolve `cartoes: lerCartoes(user.cartoes)` (clientes antigos ainda leem).
  - PUT valida os outros campos antes. Com `b.cartoes !== undefined`: `comCartoes(userId, async (tx, mapa) => { const r = mesclarConfigAntiga(mapa, b.cartoes); if ("erro" in r) return r; await tx.user.update({ where: { id: userId }, data: { ...dados, cartoes: r } }); return null; })`. Recusa → `erro(r.erro, r.status)`.
  - Sem `cartoes`, o PUT segue como hoje.
- **cron:** `cartoesAtivos(listarCartoes(lerCartoes(user.cartoes))).filter((c) => c.vencimento)`, montando `{ nome, vencimento, faturaPorMes }` como hoje. Lista vazia → pula o `groupBy`.

- [ ] **Step 1:** Implementar `lib/servidor-cartoes.ts` e as mudanças acima.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint` → verdes.
- [ ] **Step 3: Verificação no navegador.**
- Preparar o usuário de teste `teste_cartoes`, criado por script com `cartoes = { Nubank: {…, cor: "roxo"}, Inter: {…, cor: "laranja"}, Velho: {…, cor: "grafite", arquivado: true} }`.
- Logar com ele e, no console, definir:
  `const j = (m, u, b) => fetch(u, { method: m, headers: { "Content-Type": "application/json" }, body: b && JSON.stringify(b) }).then(async (r) => [r.status, await r.json()]);`
- **`POST /api/finance`** (mês 2026-12, gasto de 10):
  - `cartao: "Inter"` → 200;
  - `"Velho"` → 200;
  - `"Fantasma"` → 409 com `conflito: true`;
  - sem cartão → 200.
- **`POST /api/parcelamentos`:** `cartao: "Fantasma"` → 400 `"Cartão não encontrado. Recarregue a página."`; `"Inter"` → 200.
- **`PUT /api/pagamentos`:** `fatura:Inter` → 200; `fatura:Fantasma` e `fatura:constructor` → 400.
- **`PUT /api/preferencias`** com `{ alertaEmail: false, cartoes: { Nubank: { limite: 6000, fechamento: 20, vencimento: 1 }, Fantasma: { limite: 1, fechamento: null, vencimento: null } } }` → 200. Depois o GET mostra:
  - Nubank com limite 6000 e cor roxo;
  - Inter e Velho intactos;
  - sem "Fantasma";
  - `alertaEmail` false.
- [ ] **Step 4:** `git add lib/servidor-cartoes.ts app/api/finance/route.ts app/api/parcelamentos/route.ts app/api/pagamentos/route.ts app/api/preferencias/route.ts app/api/cron/lembretes/route.ts` · `git commit -m "Cartões: rotas conferem o cartão pela lista do usuário; preferências só mesclam"`

### Tarefa 5 (desenvolvedor) — rota `/api/cartoes`

**Files:**
- Modify: `lib/servidor-cartoes.ts`
- Create: `app/api/cartoes/route.ts` (ler antes `node_modules/next/dist/docs/app/api-reference/file-conventions/route.md`)

**Interfaces:**
- Consumes: `comCartoes`, `cartoesDoUsuario` (T4); `criarNoMapa`, `editarNoMapa`, `excluirDoMapa`, `listarCartoes`, `nomeNoMapa` (T1–2).
- Produces:
- `GET /api/cartoes` → `200 { cartoes: CartaoSalvo[] }` (ativos e arquivados, em ordem alfabética).
- `POST /api/cartoes` `{ nome, cor, limite?, fechamento?, vencimento? }` → `200 { success: true, cartao }` | 400/409.
- `PATCH /api/cartoes` `{ nome, novoNome?, cor?, limite?, fechamento?, vencimento?, arquivado? }` → `200 { success: true, cartao }` | 400/404/409.
- `DELETE /api/cartoes` com **corpo JSON** `{ nome }` (nunca na URL: `&` e `+` quebram) → `200 { success: true, acao: "excluido" | "arquivado" }` | 404.
- Todos: 401 sem sessão.
- Em `lib/servidor-cartoes.ts`:
  ```ts
  /** Troca o nome nas compras, parcelamentos e pagamentos do usuário e sobe a versão dos meses com compras nele. */
  export async function renomearNoBanco(tx: Prisma.TransactionClient, userId: number, de: string, para: string): Promise<void>;
  /** Alguma compra, parcelamento ou pagamento de fatura usa esse nome? */
  export async function cartaoEmUso(tx: Prisma.TransactionClient, userId: number, nome: string): Promise<boolean>;
  ```
- `renomearNoBanco`, **nesta ordem** (meses antes das compras, como o `POST /api/finance`, para não dar deadlock):
1. `ids` = `tx.financeData.findMany({ where: { userId, gastos: { some: { cartao: de } } }, select: { id: true } })`.
2. Se houver: `tx.financeData.updateMany({ where: { id: { in: ids } }, data: { atualizadoEm: new Date() } })` — a versão muda, então outra aba cai no aviso de conflito e recarrega.
3. `tx.expense.updateMany({ where: { financeId: { in: ids }, cartao: de }, data: { cartao: para } })`.
4. `tx.parcelamento.updateMany({ where: { userId, cartao: de }, data: { cartao: para } })`.
5. `tx.pagamento.updateMany({ where: { userId, chave: \`fatura:${de}\` }, data: { chave: \`fatura:${para}\` } })`.

Meses concluídos entram (é só o rótulo). São sempre 1 leitura + 4 `updateMany`, sem N+1. Também daria para usar `updateMany` com `where: { finance: { userId } }` (o tipo aceita), mas os ids são necessários para a versão.
- `cartaoEmUso`: três `findFirst` com `select: { id: true }`, um depois do outro (não `Promise.all` dentro da transação):
- `Expense { cartao: nome, finance: { userId } }`;
- `Parcelamento { userId, cartao: nome }`;
- `Pagamento { userId, chave: \`fatura:${nome}\` }`.
- Rota fina, no padrão de `app/api/parcelamentos/route.ts`, sem config de rota (GET é dinâmico por padrão): sessão → `lerJson` → `comCartoes` → função pura → `tx.user.update({ where: { id: userId }, data: { cartoes: novoMapa } })`.
- PATCH: com `renomeado`, chama `renomearNoBanco` antes de gravar o mapa. `Prisma.PrismaClientKnownRequestError` P2002 (pagamento repetido com o nome novo) → 409 `"Não foi possível renomear agora. Tente outro nome."`.
- DELETE: `!nomeNoMapa` → 404 `"Cartão não encontrado."`; senão `excluirDoMapa(mapa, nome, await cartaoEmUso(tx, userId, nome))`.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint` → verdes.
- [ ] **Step 3: Verificação no navegador** (usuário de teste, helper `j` da Tarefa 4):
- **Criar e listar:**
  - `POST { nome: "C&A", cor: "laranja", limite: 3000, vencimento: 10 }` → 200;
  - `POST { nome: "c&a", cor: "azul" }` → 409;
  - `POST { nome: "Visa+", cor: "verde" }` → 200;
  - GET → em ordem, com os nomes intactos (Review Focus 2).
- **Preparar o rename:** salvar 2026-12 com uma compra no "C&A", criar um parcelamento no "C&A", marcar `fatura:C&A` como paga e anotar a `versao` (`GET /api/finance?mes=2026-12`).
- **Renomear:** `PATCH { nome: "C&A", novoNome: "C&A Black" }` → 200. Conferir:
  - `GET /api/finance?mes=2026-12` → compra "C&A Black" e `versao` diferente;
  - `GET /api/parcelamentos?mes=2026-12` → "C&A Black";
  - `GET /api/contas-fixas?mes=2026-12` → `pagos` com `"fatura:C&A Black"`;
  - `POST /api/finance` com a `versao` antiga → 409 `conflito: true`.
- **Mês concluído:** concluir o mês (`POST /api/finance/concluir`) e renomear de novo → 200, e o mês concluído mostra o nome novo.
- **Excluir e arquivar:**
  - `DELETE { nome: "C&A Black" }` → `acao: "arquivado"`;
  - `PATCH { nome: "C&A Black", arquivado: false }` → reativado;
  - `DELETE { nome: "Visa+" }` (sem uso) → `"excluido"`;
  - `DELETE { nome: "Visa+" }` de novo → 404.
- **Limites e acesso:**
  - criar até 10 → o 11º dá 400;
  - deslogado → 401 nos 4 métodos;
  - outro usuário de teste não vê nem altera os cartões do primeiro.
- [ ] **Step 4:** Rodar a skill `security-review` no diff (rota nova + rotas alteradas) e corrigir o que for real.
- [ ] **Step 5:** `git add lib/servidor-cartoes.ts app/api/cartoes/route.ts` · `git commit -m "Cartões: rota /api/cartoes com renomear em transação e excluir ou arquivar"`

### Tarefa 6 (designer) — cor do cartão, mini-cartão e ícone

Começa depois da Tarefa 1 e do commit do simulador (`app.css`/`icones.tsx`).

**Files:**
- Create: `app/mini-cartao.tsx`
- Modify:
- `app/app.css`:
  - `.cartao-visual` (1232-1258) usa `var(--cartao-de)`/`var(--cartao-ate)`, com o roxo de hoje como reserva, e a sombra derivada da cor;
  - classes do mini-cartão;
  - tirar `--grad-nubank` se ficar sem uso;
  - valores novos entram na regra `.oculto` (~1940-1960).
- `app/icones.tsx`: `IconeCartao` novo.
- `app/cartao-info.tsx`: o `CartaoVisual` usa `estiloCartao`; selo "Arquivado".
- `app/lancamentos.tsx`: ícone da aba "cartao" vira `IconeCartao` (18-23); subtítulo "Contas fixas, compras nos cartões e gastos avulsos." (49).

**Interfaces:**
- Consumes: `CorCartao`, `PALETA_CARTAO`, `ConfigCartao` (Tarefa 1).
- Produces:
```ts
// app/mini-cartao.tsx
/** { "--cartao-de", "--cartao-ate" } da PALETA_CARTAO; null = cinza neutro (nome fora da lista). */
export function estiloCartao(cor: CorCartao | null): React.CSSProperties;
export function MiniCartao(props: { cor: CorCartao | null; nome?: string; tamanho: "icone" | "medio"; arquivado?: boolean }): React.JSX.Element;
// app/icones.tsx
export const IconeCartao: ({ size }: { size?: number }) => React.JSX.Element;
// app/cartao-info.tsx — compatível com o painel atual (só acrescenta opcionais):
//   config?: (ConfigCartao & { cor?: CorCartao; arquivado?: true }) | null   // sem cor = roxo; null = fora da lista (cinza)
//   onConfigurar?: () => void                                                // ausente = esconde "Cadastrar limite..."
```
- Regras:
- "icone": decorativo (`aria-hidden`), no tamanho da imagem de hoje (26×17 em segmentos/aba, 30×19 no KPI), e substitui `/nubank-card.png`.
- "medio": mostra o nome com reticências; serve ao seletor e à prévia do formulário.
- A cor só aparece como fundo de cartão (texto branco) ou detalhe não textual (bolinha, borda), nunca como cor de texto sobre o fundo da página. Assim o teste de contraste da Tarefa 1 vale nos dois temas.
- Respeitar `prefers-reduced-motion`.
- Outros tons para a paleta: anotar e trocar só na Tarefa 13.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** Prévia temporária `app/previa-cartoes/page.tsx` (não commitar; apagar no fim): as 8 cores nos dois tamanhos + `CartaoInfo` de cada cor, claro/escuro, 320–1920 px.
- [ ] **Step 3:** `npx tsc --noEmit` e `npm run lint` sem erros nos seus arquivos; apagar a prévia.
- [ ] **Step 4:** `git add app/mini-cartao.tsx app/app.css app/icones.tsx app/cartao-info.tsx app/lancamentos.tsx` · `git commit -m "Cartões: cor por cartão e mini-cartão em CSS no lugar da imagem"`

### Tarefa 7 (designer) — seletor da aba Cartões e escolha de cartão

**Files:** Create `app/seletor-cartoes.tsx`, `app/escolha-cartao.tsx`; Modify `app/app.css`

**Interfaces:**
- Consumes: `MiniCartao`, `estiloCartao` (T6); `CorCartao`; `Dinheiro` (`app/animacao.tsx`).
- Produces:
```ts
export interface ItemSeletorCartao { nome: string; cor: CorCartao | null; total: number; arquivado: boolean; paga: boolean }
export function SeletorCartoes(props: {
  itens: ItemSeletorCartao[];          // já em ordem
  selecionado: string | null;
  onSelecionar: (nome: string) => void;
  onAdicionar?: () => void;            // ausente = sem botão "Adicionar cartão"
}): React.JSX.Element;                 // itens = [] → estado vazio com convite ("Cadastre seu primeiro cartão")

export function EscolhaCartao(props: {
  cartoes: { nome: string; cor: CorCartao }[];   // só ativos
  valor: string | null;                          // null = sem cartão
  onChange: (v: string | null) => void;
  rotulo: string;                                // nome acessível do grupo ("Como pagou")
  rotuloSemCartao: string;                       // "Pix, débito ou dinheiro" | "Não"
  compacto?: boolean;                            // versão menor (simulador)
}): React.JSX.Element | null;                    // cartoes = [] → null (quem usa mostra a dica)
```
- **Seletor:**
- Faixa horizontal rolável (scroll-snap); cada item mostra mini-cartão + total (`Dinheiro`) + marca de "paga"/"arquivado".
- O selecionado se destaca por mais que a cor (borda/check).
- Radiogroup com ←/→, Home/End; o Tab entra só no selecionado.
- Nome acessível de cada item: "Nubank, fatura R$ 1.234,56, paga".
- O selecionado rola para a vista (sem animação com reduce-motion).
- "Adicionar cartão" é um botão depois do grupo.
- Alvos ≥ 44 px no celular; totais entram na regra `.oculto`.
- **EscolhaCartao:**
- Visual dos `.segmentos`; quebra linha com 10 cartões em 320 px.
- Grupo acessível por teclado.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** Prévia temporária (não commitar) com 0, 1, 3 e 10 cartões, nome de 24 caracteres, arquivado, paga; claro/escuro; 320–1920.
- [ ] **Step 3:** `tsc`/`lint` sem erros nos seus arquivos; apagar a prévia.
- [ ] **Step 4:** `git add app/seletor-cartoes.tsx app/escolha-cartao.tsx app/app.css` · `git commit -m "Cartões: seletor da aba Cartões e escolha do cartão"`

### Tarefa 8 (designer) — formulário do cartão e gestão nas Preferências

**Files:** Create `app/form-cartao.tsx`, `app/gestao-cartoes.tsx`; Modify `app/app.css`

**Interfaces:**
- Consumes: `MiniCartao` (T6); `CORES_CARTAO`, `CorCartao`, `CartaoSalvo`, `MAX_NOME_CARTAO`, `limparNomeCartao`, `nomeExiste` (T1); `Modal` (`app/modal.tsx`); `numero` (`app/ui.tsx`).
- Produces:
```ts
export interface DadosFormCartao { nome: string; cor: CorCartao; limite: number | null; fechamento: number | null; vencimento: number | null }
export function FormCartao(props: {
  inicial: CartaoSalvo | null;           // null = cartão novo
  corSugerida: CorCartao;                // proximaCor(...) para cartão novo
  nomesExistentes: string[];             // todos, ativos e arquivados
  onSalvar: (d: DadosFormCartao) => Promise<string | null>;   // erro, ou null → o próprio FormCartao chama onFechar
  onFechar: () => void;
}): React.JSX.Element;

export function GestaoCartoes(props: {
  cartoes: CartaoSalvo[];                // todos, em ordem
  onNovo?: () => void;                    // ausente = já tem 10
  onEditar: (c: CartaoSalvo) => void;
  onArquivar: (c: CartaoSalvo, arquivar: boolean) => void;   // arquivar / reativar
  onExcluir: (c: CartaoSalvo) => void;   // o painel confirma e avisa se virou "arquivado"
}): React.JSX.Element;                    // <section className="card">
```
- **FormCartao** (`Modal`):
- Campos:
  - nome (máx. 24, com contador);
  - cores em radiogroup (8 amostras com nome acessível "Roxo", "Laranja"…);
  - limite (R$);
  - fechamento e vencimento (1–31, opcionais).
- Prévia ao vivo: `MiniCartao` "medio" com o nome digitado (ou "Nome do cartão").
- Antes de enviar, confere:
  - `limparNomeCartao`;
  - `nomeExiste(nomesExistentes, nome, inicial?.nome)` → `"Já existe um cartão com esse nome."`;
  - dias 1–31.
- Mostra o erro do `onSalvar`; "Salvar" fica desabilitado enquanto envia.
- **GestaoCartoes:**
- Lista: mini-cartão, nome, resumo de limite/datas, selo "Arquivado".
- Ações: Editar · Arquivar/Reativar · Excluir; botão "Adicionar cartão".
- Textos: "Mudanças nos cartões valem na hora." e "Excluir só apaga cartões sem compras; com histórico, ele é arquivado."
- Estado vazio.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** Prévia temporária (não commitar): novo, editar, nome repetido, 10 cartões, arquivado; teclado; claro/escuro; 320–1920.
- [ ] **Step 3:** `tsc`/`lint` sem erros nos seus arquivos; apagar a prévia.
- [ ] **Step 4:** `git add app/form-cartao.tsx app/gestao-cartoes.tsx app/app.css` · `git commit -m "Cartões: formulário com prévia e gestão nas Preferências"`

### Tarefa 9 (desenvolvedor) — cálculos por cartão e painel com N cartões

Começa depois do commit do simulador e da Tarefa 6.

**Files:**
- Modify:
- `lib/fatura-cartao.ts`: + `faturasDoMes`.
- `lib/fechamento.ts`: 49-81.
- `lib/dicas.ts`: 34-35 e 159-167.
- Testes: `tests/fatura-cartao.test.ts`, `tests/fechamento.test.ts` (90-143), `tests/dicas.test.ts` (15-16 e 87-98).
- `app/dados.ts`: + `buscarCartoes`.
- `app/painel.tsx`: 265-267, 304-322, 364-372, 388-400, 1494-1510, 1630, 1652-1697, 1863-1882. `const CARTAO` fica até a Tarefa 12.
- `app/fechar-mes.tsx`: 161-199, 379-397, 443.

**Interfaces:**
- Consumes: `CartaoSalvo`, `DadosCartao`, `cartoesAtivos`, `cartaoPadrao` (T1); `MiniCartao` (T6); `GET /api/cartoes` (T5).
- Produces:
```ts
// lib/fatura-cartao.ts
export interface FaturaDoMes<T> { nome: string; config: DadosCartao | null /* null = nome fora da lista */; compras: T[]; total: number; paga: boolean }
export function faturasDoMes<T extends { cartao?: string | null; valor: number }>(cartoes: CartaoSalvo[], compras: T[], pagos: string[]): FaturaDoMes<T>[];
// lib/fechamento.ts
//   pendenciasDoFechamento: entrada troca { fatura, faturaPaga } por { faturas: { nome: string; total: number; paga: boolean }[] }
//   Pendencias.fatura vira faturas: { nome: string; total: number }[]   (só em aberto e com total > 0, arredondado)
//   quantasPendencias conta cada fatura em aberto como 1
// lib/dicas.ts
//   EntradaDicas troca { limiteCartao, usadoCartao } por cartoes: { nome: string; limite: number; usado: number }[]
// app/dados.ts
export async function buscarCartoes(): Promise<CartaoSalvo[]>;   // GET /api/cartoes, cache "no-store"; [] se falhar
// app/fechar-mes.tsx — JanelaFechamento troca cartao/onPagarFatura por:
//   faturas: { nome: string; total: number; paga: boolean }[]   (só cartões com total > 0)
//   onPagarFatura: (nome: string) => Promise<unknown>
```
- Regras:
- **`faturasDoMes`:**
  - um item por cartão ativo (mesmo com R$ 0), mais arquivados e nomes fora da lista que tenham compras no mês;
  - compras com `cartao` nulo ficam de fora;
  - `total` = `arredondar(soma)`; `paga` = `pagos.includes(\`fatura:${nome}\`)`;
  - ordem alfabética (pt-BR, base).
- **`gerarDicas`:** entre `cartoes` com `limite > 0`, pega o maior `usado / limite`. Se for ≥ 70%, gera a dica `limite-cartao` com título `` `Cartão ${nome} perto do limite` `` e o nome no texto; o resto fica como hoje.
- **painel:**
  - **Estado:** `const [cartoes, setCartoes] = useState<CartaoSalvo[] | null>(null)`, carregado num efeito próprio com dependência `[recarga]` (roda ao abrir e depois de recarregar por conflito).
  - **Cálculo:** `faturas = faturasDoMes(cartoes ?? [], todosGastos, pagos)`; `totalCartoes` = soma.
  - **Vencimentos:** um item `` `Fatura ${nome}` `` por fatura com `config`, não arquivada, com `vencimento`, `total > 0` e não paga.
  - **Pendências:** `faturas.filter((f) => f.total > 0).map(({ nome, total, paga }) => ({ nome, total, paga }))`.
  - **Dicas:** `cartoes: faturas.filter((f) => f.config?.limite).map((f) => ({ nome: f.nome, limite: f.config!.limite!, usado: f.total }))`.
  - **KPI** (só se `totalCartoes > 0`):
    - um cartão com compras → igual a hoje (`` `Cartão ${nome}` ``, % do limite ou "N compras");
    - mais de um → rótulo "Cartões", sub `` `${n} faturas · maior: ${nome} (${fmt(total)})` ``;
    - ícone `<MiniCartao tamanho="icone" cor={maior.config?.cor ?? null} />` no lugar do `<img>`.
  - **Lançamentos:** aba `{ id: "cartao", rotulo: "Cartões", quantidade, total: totalCartoes }`.
    - Conteúdo provisório, até a Tarefa 10: a fatura de `cartaoPadrao(cartoesAtivos(cartoes ?? []), null)` (ou a primeira de `faturas`) com `CartaoInfo`/`ListaGastos`/`ImportarFatura` como hoje, mas usando `fatura.config`, `fatura.compras`, `fatura.paga` e `` pagar(`fatura:${nome}`) ``.
    - `onConfigurar` continua indo para Preferências.
    - Sem cartões: `<Vazio texto="Nenhum cartão cadastrado." />`.
  - **JanelaFechamento:**
    - `faturas` com `total > 0`; `onPagarFatura={(nome) => pagar(\`fatura:${nome}\`, true)}`;
    - uma `Checagem` por fatura: paga → ok "Fatura do X paga"; em aberto → "Fatura do X em aberto" + valor + "Marcar como paga" (`ocupado` = `` `fatura:${nome}` ``);
    - "Nada pendente" usa `faturas.length === 0`.
  - O painel deixa de ler `prefs.cartoes` (o campo some na Tarefa 11).

- [ ] **Step 1: testes que falham:**
- **`faturasDoMes`** (Review Focus 4):
  - Cartões: Inter (ativo), Nubank (ativo), Velho (arquivado), Antigo (arquivado, sem compras).
  - Compras: Nubank 100 e 50,5; Velho 30; "Sumido" 20; avulsa (`cartao` null) 999. `pagos`: `["fatura:Nubank"]`.
  - Esperado:
    - nomes `["Inter", "Nubank", "Sumido", "Velho"]`;
    - Inter com total 0;
    - Nubank com 150.5 e `paga` true;
    - Sumido com `config` null;
    - Velho com `config.arquivado` true;
    - Antigo ausente;
    - soma dos totais 200.5.
- **Pendências:**
  - Faturas `[Nubank 950.1 em aberto, Inter 300 em aberto, C6 100 paga, Zero 0 em aberto]` → `faturas` = `[{ nome: "Nubank", total: 950.1 }, { nome: "Inter", total: 300 }]` e `quantasPendencias` 2.
  - Os 3 testes atuais passam a usar `faturas: []` ou `[{ nome: "Nubank", total: 950.1, paga: false }]`; o de 4 pendências continua dando 4.
- **Dicas:**
  - `base.cartoes = []`.
  - O teste atual (87-98) passa a usar `cartoes: [{ nome: "Nubank", limite: 2000, usado: 1600 }]`.
  - `[{ Nubank 5000/2500 }, { Inter 1000/800 }]` → `limite-cartao` com "Inter" no título.
  - Só `{ Nubank 5000/2500 }` → sem `limite-cartao`.
- [ ] **Step 2:** `npx vitest run` → os novos falham.
- [ ] **Step 3:** Implementar a lib → `npx vitest run` → PASS.
- [ ] **Step 4:** `dados.ts`, `painel.tsx`, `fechar-mes.tsx` → `npx tsc --noEmit`, `npm run lint` verdes.
- [ ] **Step 5: No navegador** (usuário de teste):
- com 1 cartão, KPI e aba iguais aos de hoje;
- com 2 cartões com compras: KPI "Cartões", aviso de vencimento por cartão, "Concluir mês" com 2 linhas de fatura e contador certo.
- [ ] **Step 6:** `git add lib/fatura-cartao.ts lib/fechamento.ts lib/dicas.ts tests/fatura-cartao.test.ts tests/fechamento.test.ts tests/dicas.test.ts app/dados.ts app/painel.tsx app/fechar-mes.tsx` · `git commit -m "Cartões: totais, vencimentos, fechamento e dicas por cartão"`

### Tarefa 10 (desenvolvedor) — aba Cartões: seletor, fatura do escolhido e importação

**Files:**
- Modify:
- `app/painel.tsx`: conteúdo da aba "cartao"; `importarFatura` (897-950); `adicionarGasto`/`adicionarParcelado` (841-869).
- `app/lista-gastos.tsx`: 119 e 204-213.
- `app/importar-fatura.tsx`: props e textos (111-119).

**Interfaces:**
- Consumes: `SeletorCartoes`, `ItemSeletorCartao` (T7); `faturasDoMes` (T9); `cartaoPadrao`, `cartoesAtivos`, `MAX_CARTOES` (T1).
- Produces:
- `ListaGastos`: `onAdicionar?` passa a ser opcional; ausente → o formulário (`FormularioCompra`) não aparece.
- `ImportarFatura`: prop nova `cartao: string`.
  - Título: `` `Importar fatura do ${cartao}` ``.
  - Texto: "Use o CSV da fatura exportado pelo app do banco. O FluxoPay lê o formato do Nubank (fatura → exportar); arquivos de outros bancos podem não ser reconhecidos. As compras entram no cartão **{cartao}**, em MM/AAAA, como alterações do mês: depois é só conferir e clicar em Salvar."
- painel:
  - `importarFatura(cartao: string, itens: ItemImportado[], pessoa: string | null)`;
  - `lembrarCartao(nome: string)` atualiza o estado `ultimoCartao` e faz `gravarArmazenado("fluxopay-ultimo-cartao", nome)`. É chamado em `adicionarGasto`/`adicionarParcelado` quando `cartao !== null` e em `importarFatura`.
- Regras:
- **Estado:** `const [cartaoAba, setCartaoAba] = useState<string | null>(null)`; `ultimoCartao` começa com `lerArmazenado("fluxopay-ultimo-cartao")`.
- **Escolhido:** `faturas.find((f) => f.nome === cartaoAba) ?? faturas.find((f) => f.nome === cartaoPadrao(cartoesAtivos(cartoes ?? []), ultimoCartao)) ?? faturas[0] ?? null`.
- **Aba:**
  - Com `cartoes === null` → `<div className="esqueleto esqueleto--bloco" />`.
  - Depois: `<SeletorCartoes itens={…} selecionado={sel?.nome ?? null} onSelecionar={setCartaoAba} />`. O `onAdicionar` só entra na Tarefa 11.
  - Com escolhido: `<ListaGastos key={sel.nome} … />`, com `podeLancar = !!sel.config && !sel.config.arquivado` decidindo `onAdicionar`, `onAdicionarParcelado` e o botão de importar.
  - O invólucro `somente-leitura` do mês concluído continua.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint` verdes.
- [ ] **Step 3: No navegador** (3 cartões, um arquivado com compras):
- escolher por mouse e teclado;
- o arquivado mostra o histórico sem formulário nem importar;
- lançar no Inter → depois de recarregar, o Inter vem como padrão;
- importar vai para o cartão escolhido;
- mês concluído: sem formulário, sem pagar, sem importar.
- [ ] **Step 4:** `git add app/painel.tsx app/lista-gastos.tsx app/importar-fatura.tsx` · `git commit -m "Cartões: aba Cartões com seletor, fatura do escolhido e importação"`

### Tarefa 11 (desenvolvedor) — cadastrar, editar, arquivar e excluir pela tela

**Files:**
- Modify:
- `app/painel.tsx`: 140-146, 1157-1161, 1350-1355 e raiz.
- `app/preferencias.tsx`: 4, 31-42, 46-69, 87, 148-203.
- `app/dados.ts`: 180-206.

**Interfaces:**
- Consumes: `FormCartao`, `DadosFormCartao`, `GestaoCartoes` (T8); `/api/cartoes` (T5); `proximaCor`, `MAX_CARTOES` (T1).
- Produces:
- `PainelPreferencias({ prefs, onSalvar, secaoCartoes }: { …; secaoCartoes: React.ReactNode })`:
  - mostra `secaoCartoes` onde ficava "Cartão Nubank";
  - `salvar` envia só `{ alertaEmail, lembreteEmail, pessoas, orcamentos }`, nunca `cartoes`;
  - texto do lembrete: "Lembrar por e-mail das contas e das faturas que vencem hoje ou amanhã".
- `Preferencias` (`dados.ts`) sem `cartoes`; `buscarPreferencias` pega só os 4 campos conhecidos.
- painel:
  - estado `formCartao: { cartao: CartaoSalvo | null } | null`;
  - `salvarCartao(d: DadosFormCartao): Promise<string | null>`;
  - `arquivarCartao(c: CartaoSalvo, arquivar: boolean): Promise<void>`;
  - `excluirCartao(c: CartaoSalvo): Promise<void>`;
  - `recarregarCartoes(): Promise<CartaoSalvo[]>`.
- Regras:
- **Novo:** `POST { nome, cor, limite, fechamento, vencimento }`.
- **Editar:** `PATCH { nome: atual, ...(d.nome !== atual ? { novoNome: d.nome } : {}), cor, limite, fechamento, vencimento }`.
- **Renomear ou excluir com `alterado`:** devolve/mostra "Salve as alterações do mês antes de renomear ou excluir um cartão." sem chamar a API.
- **Depois de renomear:**
  - `recarregarCartoes()`;
  - `setRecarga((n) => n + 1)` (o mês volta com os nomes e a versão novos);
  - `cartaoAba` e `ultimoCartao` seguem o nome novo.
- **Excluir:**
  1. `confirmar({ titulo: \`Excluir o cartão ${nome}?\`, texto: "Se ele tiver compras ou faturas no histórico, ele será arquivado em vez de excluído: some das novas compras e dos lembretes, e o histórico continua.", botao: "Excluir", perigo: true })`;
  2. `chamar("/api/cartoes", "DELETE", { nome })`;
  3. `recarregarCartoes()`. Se o cartão continua na lista, o aviso é `` `${nome} tem histórico, então foi arquivado.` ``; senão, `` `Cartão ${nome} excluído.` ``.
- **Arquivar/reativar:** `PATCH { nome, arquivado }` + aviso.
- **Ligações:**
  - `SeletorCartoes.onAdicionar` e `GestaoCartoes.onNovo` só quando `(cartoes?.length ?? 0) < MAX_CARTOES`;
  - `CartaoInfo.onConfigurar` abre o `FormCartao` do cartão (ausente para nome fora da lista);
  - `secaoCartoes` = `cartoes ? <GestaoCartoes …/> : <div className="card esqueleto esqueleto--bloco" />`;
  - `SUBTITULO_ABA.prefs` = "Avisos, pessoas, orçamentos e cartões.";
  - `<FormCartao>` na raiz (como o `NovoGasto`), com `corSugerida={proximaCor(cartoes ?? [])}` e `nomesExistentes={(cartoes ?? []).map((c) => c.nome)}`.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint` verdes.
- [ ] **Step 3: No navegador:**
- **Criar e limites:**
  - criar com prévia ao vivo;
  - nome repetido (outra caixa) é recusado;
  - com 10 cartões, o "Adicionar" some.
- **Renomear:**
  - com mês alterado → mensagem;
  - sem → o mês recarrega com o nome novo;
  - outra aba no mesmo mês → ao Salvar, aparece o aviso de conflito e ela recarrega.
- **Arquivar e excluir:**
  - arquivar e reativar;
  - excluir sem uso → some;
  - excluir com uso → arquivado.
- **Preferências:** salvar → `GET /api/preferencias` mostra os cartões intactos.
- [ ] **Step 4:** `git add app/painel.tsx app/preferencias.tsx app/dados.ts` · `git commit -m "Cartões: cadastrar, editar, arquivar e excluir pela tela"`

### Tarefa 12 (desenvolvedor) — escolher o cartão no Novo gasto e no Simulador

**Files:**
- Modify:
- `app/novo-gasto.tsx`: 10-21, 27-46, 61, 112-136, 219-224.
- `app/simulador.tsx`: 28-44, 108-117, 203-215, 311-313.
- `app/painel.tsx`: tirar `CARTAO` (101); `lancarRapido` (872-891); `Simulador` (1343); `NovoGasto` (1884-1894).

**Interfaces:**
- Consumes: `EscolhaCartao` (T7); `cartaoPadrao`, `cartoesAtivos` (T1); `lembrarCartao` (T10).
- Produces:
- **`NovoGastoDados`:** `destino` vira `cartao: string | null` (null = Pix/débito/dinheiro); `parcelas` só com `cartao !== null`.
- **`NovoGasto`:** a prop `cartao: string` vira `cartoes: { nome: string; cor: CorCartao }[]` (ativos) e `cartaoInicial: string | null`. `DestinoGasto` sai.
- **`Simulador`:**
  - a prop `cartao: string` vira `cartoes: { nome: string; cor: CorCartao }[]` e `cartaoInicial: string | null`;
  - estado `cartaoEscolhido: string | null`, que vai no registro como `cartao`;
  - texto `` ` no ${cartaoEscolhido}` ``.
- Regras:
- **Sem cartão ativo:**
  - `NovoGasto` começa em "Pix, débito ou dinheiro", com a dica "Sem cartão cadastrado. Cadastre em Este mês → Cartões.";
  - `Simulador` fica sem a escolha, com "Sem cartão cadastrado: a compra é registrada sem cartão."
- **painel:**
  - `cartaoInicial = cartaoPadrao(cartoesAtivos(cartoes ?? []), ultimoCartao)`;
  - `lancarRapido` usa `d.cartao` e chama `lembrarCartao` quando não for nulo.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** `grep -rn "CARTAO\b\|DestinoGasto\|nubank-card" app` → nada.
- [ ] **Step 3:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint` verdes.
- [ ] **Step 4: No navegador:**
- tecla N → vem o último cartão usado; dá para trocar;
- parcelado só com cartão;
- 0 cartões;
- simulador registra no cartão escolhido (aparece na aba Cartões) e "Não" registra sem cartão.
- [ ] **Step 5:** `git add app/novo-gasto.tsx app/simulador.tsx app/painel.tsx` · `git commit -m "Cartões: escolher o cartão no Novo gasto e no Simulador"`

### Tarefa 13 (designer) — revisão visual no navegador

**Files:**
- Só arquivos do designer: `app/app.css`, `app/mini-cartao.tsx`, `app/seletor-cartoes.tsx`, `app/escolha-cartao.tsx`, `app/form-cartao.tsx`, `app/gestao-cartoes.tsx`, `app/cartao-info.tsx`, `app/lancamentos.tsx`, `app/icones.tsx`.
- Se precisar, valores de `PALETA_CARTAO` em `lib/cartoes.ts`, com `npx vitest run tests/cartoes.test.ts` verde.
- Problema em outro arquivo → anotar para o desenvolvedor.

- [ ] **Step 1: Usuário de teste:**
- versões com 0, 1, 3 e 10 cartões, cobrindo todas as cores;
- um arquivado com compras e um nome de 24 caracteres;
- compras, parcelas e uma fatura paga.
- [ ] **Step 2: Varrer** 320, 360, 414, 768, 900, 1024, 1100, 1280, 1440 e 1920 × claro/escuro:
- **Este mês:** KPIs, as 3 abas de lançamentos, seletor com 10 cartões, arquivado, estado vazio.
- **Preferências:** gestão de cartões.
- **Janelas:** Novo gasto com 10 cartões, `FormCartao`, Importar, Concluir mês com 3 faturas.
- **Simular.**
- **Como medir:** procurar `scrollWidth > clientWidth`, sobreposição e campo esmagado; screenshot antes de medir, animações desligadas.
- [ ] **Step 3: Teclado e acessibilidade:**
- seletor (←/→, Home/End, Tab), cores, `EscolhaCartao`;
- foco visível; ≥ 44 px no celular;
- "Ocultar valores" esconde os totais novos;
- reduce-motion.
- [ ] **Step 4:** Corrigir; `tsc`/`lint`; apagar o usuário de teste.
- [ ] **Step 5:** `git add <arquivos do designer alterados>` · `git commit -m "Cartões: ajustes visuais da revisão"`

### Tarefa 14 (desenvolvedor) — limpeza, verificação final e publicação

**Files:**
- Modify:
- `lib/cartoes.ts`: tirar `CARTOES`, `Cartao`, `cartaoValido`.
- `tests/validacao.test.ts`: linhas 2 e 43-44; o teste de categorias fica.
- `README.md`: 13-14 viram "Cartões (vários)" e 92 vira "Cartões: o usuário cadastra; regras em `lib/cartoes.ts`".
- Delete: `public/nubank-card.png`

- [ ] **Step 1:** `grep -rn "cartaoValido\|CARTOES\b\|nubank-card\|gastosNubank\|totalNubank" app lib tests` → nada.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build` → verdes.
- [ ] **Step 3:** Revisão da branch inteira: skill `code-review` + `security-review`. Corrigir o que for real.
- [ ] **Step 4:** `git add lib/cartoes.ts tests/validacao.test.ts README.md public/nubank-card.png` · `git commit -m "Cartões: limpeza da lista fixa e da imagem do Nubank"`
- [ ] **Step 5: Publicar — só quando o usuário pedir** (push na main = produção):
1. `DATABASE_URL="$(grep -E '^NUVEM_DATABASE_URL=' .env | cut -d= -f2- | tr -d '\r"')" npx prisma migrate status` → `20261209120000_cartoes_nubank` pendente. Nunca imprimir a URL.
2. Mesmo prefixo com `npx prisma migrate deploy` → aplicada.
3. Logo em seguida, sem usar o app no meio: merge de `varios-cartoes` na `main` e push.
4. Conferir o deploy no site (rota e bundle). Avisar o usuário: no iPhone, fechar o app (arrastar para cima) e abrir de novo antes de renomear ou cadastrar cartões.
