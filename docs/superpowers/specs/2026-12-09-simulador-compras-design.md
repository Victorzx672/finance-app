# Simulador de compras — design

## Intenção
Antes de fazer uma compra (à vista ou parcelada), o usuário quer ver **quanto da renda cadastrada
ela comprometeria em cada mês** e **quanto sobraria em reais**, com o cálculo aberto para entender
de onde sai cada número. Nada é salvo: é um "e se". Se gostar, pode registrar a compra de verdade.

## Objetivos
- Simular valor total, nº de parcelas (1 = à vista) e cartão (opcional).
- Linha do tempo dos meses afetados: % da renda comprometida, sobra em R$, aviso se passar do limite (60%).
- Mostrar o cálculo de um mês aberto: renda − contas fixas − parcelas atuais − parcela nova = sobra.
- Destacar quando outras parcelas acabam (o comprometimento cai).
- Botão "Registrar essa compra" que cria o Parcelamento real (mesma rota/validações de hoje).

## Não-objetivos
- Juros, CET, comparação de financiamentos.
- Salvar simulações.
- Prever gasto variável de meses futuros (não temos dado confiável).

## Anti-objetivos
- Misturar simulação com lançamento: nada é gravado sem o clique explícito em "Registrar".
- Números diferentes dos que o painel mostra para o mesmo mês.

## Restrições
- Sem mudança no schema do Prisma (só leitura de RendaFixa, ContaFixa, Parcelamento, FinanceData).
- Layout de 320 a 1920 px, modo escuro, dentro do design system atual.
- Mês concluído: a simulação pode mostrá-lo, mas "Registrar" respeita a trava que já existe (409).

## Abordagens consideradas
1. **Aba própria "Simular" (escolhida)**: espaço para linha do tempo e cálculo aberto; vira compra real com um botão.
2. Prévia dentro do formulário de compra parcelada: rápida, mas mistura simular com lançar e não cabe o cálculo.
3. Modal no painel: leve, mas apertado no celular.

## Como funciona
- **Renda do mês**: igual ao painel (`rendaDoMes`): rendas fixas vigentes + fontes avulsas salvas no mês.
- **Já comprometido**: o total de gastos do mês igual ao painel (`resumoDoMes`): contas fixas, outros
  fixos, variáveis, compras lançadas e parcelas. Meses futuros sem dados repetem os "outros gastos fixos"
  do último mês salvo (o app já sugere isso ao abrir um mês novo) — decisão minha, ajustável.
- **Parcela nova** = `arredondar(valor ÷ parcelas)`, a mesma conta do formulário de compra parcelada
  (é o que será gravado). Primeira parcela no mês escolhido (padrão: mês atual; só do mês atual em diante),
  como o app já faz hoje com compras de cartão — sem regra de fechamento por enquanto (ligada à decisão A
  pendente da revisão).
- **Gasto do dia a dia** (opcional): o variável do mês passa a ser o MAIOR entre o que já está no mês e o
  dia a dia digitado (não soma os dois, como em lib/previsao.ts). Entra no % e na sobra.
- **Sobra** = renda − (já comprometido + parcela nova). **%** = (já comprometido + parcela nova) ÷ renda.
- Busca sempre 24 meses; mostra a compra + 1 mês de alívio, com "mostrando 24 de N meses" se cortar.
- Aviso de que alterações não salvas no painel não entram na simulação.

## Peças
- `lib/simulacao.ts`: função pura `simularCompra(entrada)` → lista de meses {renda, comprometido,
  parcelaNova, sobra, percentual, passaDoLimite, parcelasQueAcabam[]}. Testada com Vitest.
- `GET /api/simulacao?inicio=AAAA-MM&meses=N`: devolve, por mês, renda e comprometido já calculados
  no servidor (reusa a lógica de vigência de contas/rendas fixas e lib/parcelas).
- `app/simulador.tsx`: formulário + linha do tempo (barras de %) + cálculo aberto do mês selecionado.
- Nova aba em `ABAS` ("Simular"). **No celular há 5 abas na barra de baixo; a 6ª precisa ser testada
  em 320 px** — se não couber, o designer decide (ex.: entrar pela aba "Este mês").

## Fica a cargo de quem construir
- Visual exato das barras e do cálculo (designer, com a skill dataviz).
- Textos da interface (design:ux-copy).
