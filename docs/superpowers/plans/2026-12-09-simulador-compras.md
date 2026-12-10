# Simulador de compras — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba "Simular" que mostra, mês a mês, quanto da renda cadastrada uma compra hipotética comprometeria e quanto sobraria, com o cálculo aberto e botão para registrar a compra de verdade.

**Architecture:** Uma função pura (`lib/simulacao.ts`) monta a "base" de cada mês com a MESMA conta do painel (`resumoDoMes`) e aplica a compra simulada. Uma rota GET fina entrega as bases de 24 meses; a tela (`app/simulador.tsx`) busca uma vez por mês de início e recalcula no cliente a cada digitação.

**Tech Stack:** Next.js 16 (App Router — ler `node_modules/next/dist/docs/` antes de criar a rota), React 19, Prisma 7, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-simulador-compras-design.md` (revisado pelo arquiteto em 2026-12-09)

## Global Constraints
- Nenhuma mudança em `prisma/schema.prisma`.
- Renda e total de gastos do mês = `rendaDoMes` / `resumoDoMes` de `lib/resumo-mes.ts` — o % sem a compra tem que ser igual ao medidor do painel.
- Limite: `passouDoLimite` / `limiteDeGastos` de `lib/calculos.ts` (60%); arredondamento com `arredondar`.
- Parcela = `arredondar(total / n)` — mesma conta de `app/form-compra.tsx:96`, extraída para `lib/` e usada nos dois.
- Busca sempre 24 meses; parcelas de 1 a `MAX_PARCELAS` (60); 1ª parcela só do mês atual em diante.
- Cartão: o app usa `CARTAO = "Nubank"` (painel.tsx:99); sem regra de fechamento nesta versão (decisão A pendente).
- Layout testado em 320, 375, 768, 1280 e 1920 px, claro e escuro.
- Commit/push só quando o usuário pedir (push em main publica em produção).

## Review Focus
- Mês sem renda (renda 0, comum para quem só tem fontes avulsas): sem divisão por zero; "sem renda cadastrada" + link para cadastrar renda fixa.
- Sobra negativa aparece com sinal de menos e cor de alerta + texto.
- Valor que não divide exato (100 em 6x): parcela 16,67 e "total registrado R$ 100,02" quando diferir.
- Mês concluído em qualquer parte da compra: aviso antes do botão; se o POST der 409, mostrar `error`.
- Compra > 23 parcelas: "mostrando 24 de 60 meses".

---

### Task 1: Cálculo da simulação (`lib/simulacao.ts`)

**Files:**
- Create: `lib/simulacao.ts`, `tests/simulacao.test.ts`
- Modify: `app/form-compra.tsx:96` (usar `valorDaParcela`)

**Interfaces:**
- Consumes: `resumoDoMes`, `rendaDoMes`, `parcelasDoMes`, `MesSalvo`, `ContaFixaMes`, `ParcelamentoMes` (`lib/resumo-mes.ts`); `somarMes`, `numeroDaParcela` (`lib/parcelas.ts`); `arredondar`, `passouDoLimite` (`lib/calculos.ts`).
- Produces:
  ```ts
  export const MESES_SIMULACAO = 24;
  export const valorDaParcela = (total: number, n: number) => arredondar(total / n);
  export interface BaseMes { mes: string; renda: number; contasFixas: number; outrosFixos: number;
    variaveis: number /* max(gastosVariaveis, compras lançadas) como no resumo */; parcelas: number;
    totalGastos: number /* = resumoDoMes(...).totalGastos */; concluido: boolean; parcelasQueAcabam: string[] }
  export function basesDosMeses(dados: {
    meses: (MesSalvo & { concluido: boolean })[];        // FinanceData salvos, com soma dos gastos
    parcelamentos: (ParcelamentoMes & { nome: string })[];
    contas: ContaFixaMes[]; rendasFixas: ContaFixaMes[];
  }, inicio: string, quantidade: number): BaseMes[]
  export interface CompraSimulada { valorTotal: number; parcelas: number; mesInicio: string; diaADia: number }
  export interface MesSimulado extends BaseMes { parcelaNova: number; numeroParcela: number /* 0 = fora */;
    comprometido: number; sobra: number; percentual: number | null; passaDoLimite: boolean }
  export function simularCompra(bases: BaseMes[], compra: CompraSimulada):
    { meses: MesSimulado[]; parcela: number; totalRegistrado: number; cortado: boolean }
  ```
- Regras: mês futuro sem `FinanceData` usa `gastosFixos` do último mês salvo antes dele (0 se nenhum) e variáveis 0. `diaADia` > 0: o variável do mês vira `max(variaveis, diaADia)` (não soma). `comprometido = totalGastos − variaveis + max(variaveis, diaADia) + parcelaNova`; `sobra = renda − comprometido`; `percentual = renda > 0 ? comprometido/renda*100 : null`; `passaDoLimite = passouDoLimite(renda, comprometido)`. `meses` = da 1ª parcela até 1 mês depois da última, limitado às bases; `cortado` se faltou.

- [ ] **Step 1: Testes que falham** (`tests/simulacao.test.ts`):
  - `valorDaParcela(100, 6)` → `16.67`; `simularCompra(...).totalRegistrado` → `100.02`; `valorDaParcela(3600, 10)` → `360`.
  - Sem compra (valor 0): `percentual` do mês = `resumoDoMes(...).percentGastos` de um mês salvo com gastos, variáveis, parcelas e contas (paridade com o painel).
  - Renda fixa 5000 com `mesFim` no 2º mês + fonte avulsa 500 no 1º: rendas 5500, 5000, 0.
  - Parcelamento 3x de `2027-01`: entra jan–mar, `parcelasQueAcabam` contém o nome em `2027-03`.
  - Mês futuro sem dados herda `outrosFixos` do último mês salvo.
  - Base `{renda 5000, totalGastos 2500}` + 3600 em 10x → `comprometido 2860`, `sobra 2140`, `percentual 57.2`, `passaDoLimite false`; com `totalGastos 2700` → `61.2`, `true`.
  - `diaADia 1000` num mês com variáveis 800 → comprometido sobe 200 (não 1000).
  - Renda 0 → `percentual null`, `passaDoLimite false`, `sobra` negativa.
  - 60x com 24 bases → 24 meses e `cortado true`; 10x → 11 meses (último com `numeroParcela 0`).
  - `concluido` é repassado.
- [ ] **Step 2:** `npx vitest run tests/simulacao.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `lib/simulacao.ts`; trocar a conta em `app/form-compra.tsx:96` por `valorDaParcela`.
- [ ] **Step 4:** `npx vitest run` → tudo PASS.

### Task 2: Rota `GET /api/simulacao`

**Files:** Create `app/api/simulacao/route.ts`

**Interfaces:**
- Consumes: `basesDosMeses`, `MESES_SIMULACAO` (Task 1); `getUserIdFromSession`, `erro`, `naoAutorizado`, `MES_REGEX`, `somarMes`.
- Produces: `GET /api/simulacao?inicio=AAAA-MM` → `200 { bases: BaseMes[] }` (24 meses); 401 sem sessão; 400 `inicio` inválido.

- [ ] **Step 1:** Ler o guia de route handlers em `node_modules/next/dist/docs/`.
- [ ] **Step 2:** Implementar no padrão do GET de `app/api/parcelamentos/route.ts`. As 4 consultas com `where: { userId }` explícito e `select` só dos campos usados. `financeData`: meses `≤ fim da janela` (para achar o último salvo antes de `inicio`), com `renda, gastosFixos, gastosVariaveis, percentualInvestimento, concluidoEm` e a soma dos gastos (`gastos: { select: { valor: true } }`).
- [ ] **Step 3:** No navegador com usuário de teste: `?inicio=2026-12` → 24 bases; `?inicio=2026-13` → 400; sem login → 401; outro usuário não vê dados do primeiro.

### Task 3: Tela "Simular"

**Files:**
- Create: `app/simulador.tsx`
- Modify: `app/navegacao.tsx` (`ABAS` + `{ id: "simular", rotulo: "Simular compra", curto: "Simular", Icone: IconeCalculadora }`, **só no menu lateral**; a barra do celular continua com 5 abas — filtrar a lista antes de calcular o índice do destaque, navegacao.tsx:83), `app/icones.tsx` (`IconeCalculadora`), `app/painel.tsx` (`SUBTITULO_ABA` :138, atalho de teclado :771, render da aba, botão "Simular compra" em "Este mês" para o celular), `app/atalhos.tsx:9`, `app/app.css` (barra do celular :2045/:2059 continua com 5).

**Interfaces:**
- Consumes: `GET /api/simulacao`, `simularCompra`, `valorDaParcela` (Tasks 1–2); `POST /api/parcelamentos` (`{ nome, valorParcela, totalParcelas, parcelaAtual: 1, mes, cartao, categoria: null, pessoa: null }`); `chamar` do painel (lê `error`).
- Produces: `export function Simulador(props: { mesAtual: string; cartao: string; registrar: (corpo: object) => Promise<boolean> })` — `registrar` é uma função do painel que usa `chamar` e depois `carregarParcelas(mesSelecionado)` + `carregarHistorico()` (como `adicionarParcelado`, painel.tsx:841).

- [ ] **Step 1:** Formulário: valor total, parcelas (1–60, padrão 1), no cartão (sim/não), mês da 1ª parcela (padrão e mínimo = mês atual), dia a dia por mês (opcional). Busca bases ao mudar o mês de início (ignorar resposta atrasada, como o painel faz). Aviso: "Usa o que está salvo; mudanças ainda não salvas não entram."
- [ ] **Step 2:** Linha do tempo (skill `dataviz`): rótulo do mês, barra de % com marca dos 60%, % e sobra; "passa do limite" com cor + texto; "acaba: <nome>"; "sem renda cadastrada" com link; "mês concluído" marcado; "mostrando 24 de N meses" quando `cortado`.
- [ ] **Step 3:** Cálculo aberto do mês selecionado (linha clicável e acessível por teclado): renda − já comprometido (contas fixas, outros fixos, dia a dia/variáveis, parcelas atuais) − parcela nova = sobra.
- [ ] **Step 4:** "Registrar essa compra": exige nome e ≥ 2 parcelas; desabilitado com aviso se algum mês da compra estiver concluído; mostra "total registrado" quando ≠ valor digitado; aviso de que pode disparar o e-mail de limite. 1x → dica "Compra à vista: lance em Este mês quando comprar."
- [ ] **Step 5:** Agente **designer** confere no navegador (usuário de teste temporário): os 5 casos da Review Focus, 320–1920 px, claro/escuro, menu lateral com 6 itens e barra do celular intacta.
- [ ] **Step 6:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build` verdes; revisão de código final (skill code-review); apagar usuário de teste.
