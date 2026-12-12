# Vários cartões de crédito — design

> O usuário pediu "a opção de colocar mais cartões além do Nubank", com design caprichado ("site de ponta"),
> e saiu do computador dando autonomia total. As escolhas abaixo são minhas (Claude) e ficam registradas
> para ele revisar.

## Intenção
Hoje o app só conhece um cartão, fixo no código (`CARTOES = ["Nubank"]`, `CARTAO = "Nubank"` no painel).
Quem tem Inter, Itaú, C6 etc. não consegue separar as faturas. O objetivo é deixar o usuário cadastrar
os próprios cartões, cada um com limite, fechamento, vencimento e cor, e ver/pagar a fatura de cada um.

## Objetivos
- Cadastrar, editar (inclusive renomear), arquivar e excluir cartões. Até **10 cartões** por conta.
- Cada cartão: nome (1–24 caracteres), cor (paleta fixa), limite, dia de fechamento, dia de vencimento — os 3 últimos opcionais.
- Lançar compra e compra parcelada escolhendo o cartão; importar fatura CSV escolhendo o cartão.
- "Este mês": aba **Cartões** com um seletor visual (mini-cartões com o total da fatura de cada um) e, embaixo, a fatura do cartão escolhido (uso do limite, fechamento/vencimento, marcar paga, lista de compras).
- Fechar mês: uma linha de fatura por cartão com compras.
- Lembretes por e-mail: um por fatura que vence (já funciona por cartão; ignorar arquivados).
- Simulador: escolher o cartão (ou "sem cartão").
- Dica de limite (lib/dicas.ts): avaliar o cartão mais usado em % do limite.

## Não-objetivos
- Bandeira, número, logotipos de bancos (nada de marca registrada; só nome e cor).
- Regra de fatura pelo ciclo de fechamento (continua a decisão A pendente).
- Limite compartilhado entre cartões, cartões adicionais/virtuais.

## Anti-objetivos
- Perder ou mudar o histórico de quem já usa o Nubank: tudo que existe continua igual depois do deploy.
- Um cliente antigo (PWA em cache) apagar cartões novos ao salvar preferências.

## Modelo de dados (sem coluna nova)
- `User.cartoes` (Json, já existe) continua sendo um mapa nome → config, agora com campos extras:
  `{ limite, fechamento, vencimento, cor: CorCartao, arquivado?: true }`.
- `Expense.cartao`, `Parcelamento.cartao` e `Pagamento.chave = "fatura:<nome>"` continuam guardando o **nome**.
- Nome válido: aparado, 1–24 caracteres, letras/números/espaço e `. & ' + -`; único sem diferenciar maiúsculas.
- `cartaoValido` deixa de ser lista fixa: a API confere se o nome está no mapa do usuário (arquivado também vale para salvar meses antigos).
- **Migration de dados**: quem tem compra, parcelamento ou pagamento com "Nubank" (ou já configurou o Nubank) ganha a chave "Nubank" com cor roxa no mapa. Quem nunca usou começa sem cartão. Aplicar no Neon antes do deploy.

## Regras
- **Renomear**: numa transação, troca a chave no mapa e atualiza `Expense.cartao`, `Parcelamento.cartao` e `Pagamento.chave`; sobe a versão (`atualizadoEm`) dos meses afetados para outra aba aberta cair no aviso de conflito e recarregar. Permitido mesmo com meses concluídos (é só o rótulo; os totais não mudam) — escolha minha.
- **Excluir**: só se nada usa o cartão; senão a ação vira **arquivar** (some das escolhas de novas compras e dos lembretes; o histórico continua aparecendo). Arquivado pode ser reativado.
- `PUT /api/preferencias` com `cartoes` (clientes antigos) passa a **mesclar** só os campos limite/fechamento/vencimento de cartões que já existem — nunca apaga nem cria.
- Cartão padrão das novas compras: o último usado (guardado no navegador); senão o primeiro ativo.
- Ordem: alfabética (jsonb não guarda ordem de chaves).

## Abordagens consideradas
1. **Mapa no Json existente + rota própria `/api/cartoes` (escolhida)**: sem coluna nova, compatível com o que já existe; só uma migration de dados.
2. Tabela `Cartao` com id e chave estrangeira em Expense/Parcelamento: mais "correto", mas exige migrar todas as compras e mexer em todas as rotas e no payload do mês — risco alto para ganho pequeno.
3. Lista fixa de bancos no código: não atende quem tem dois cartões do mesmo banco nem bancos fora da lista.

## Design (para o designer)
- Mini-cartão em CSS (gradiente da cor escolhida, "chip", nome) substitui a imagem `/nubank-card.png` em todo lugar, para todos os cartões ficarem iguais.
- Paleta de cores com nomes (roxo, laranja, grafite, vermelho, azul, verde, rosa, dourado), todas com texto legível (contraste ≥ 4,5:1) nos dois temas.
- Seletor da aba Cartões: faixa horizontal rolável com os mini-cartões + um "Adicionar cartão"; o selecionado tem destaque; acessível por teclado (radiogroup).
- Estado vazio: convite para cadastrar o primeiro cartão.
- Formulário de cartão em modal (nome, cor, limite, fechamento, vencimento) com prévia ao vivo do mini-cartão.
- Testar 320–1920 px, claro e escuro.
