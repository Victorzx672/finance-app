# À vista × parcelado e previsão de sobra/guardado — design (aprovado em 2026-12-12)

## 1. Comparador à vista × parcelado (no Simulador)
- Campos novos (opcionais): preço à vista (com desconto) e total parcelado OU valor da parcela.
- Custo real: valor presente das parcelas descontado a `TAXA_MENSAL` (1% a.m., lib/calculos.ts), parcela 1 no mês da compra (sem desconto), editável ("rendimento do seu dinheiro ao mês").
- VP < à vista → parcelado mais barato (diferença em R$); VP > à vista → à vista mais barato.
- Juros embutidos: se total parcelado > à vista, taxa mensal implícita (TIR: à vista = Σ parcela/(1+i)^k, k=0..n-1, por bisseção) — "esse parcelado cobra X% ao mês".
- Orçamento: usa simularCompra para as duas opções (1x com preço à vista; Nx com a parcela). Se a opção mais barata passa do limite (60%) ou deixa sobra negativa em algum mês e a outra não, o veredito avisa ("À vista é R$ X mais barato, mas passa do limite em dez/26; parcelado cabe").
- Veredito em uma frase + cálculo aberto. Sem IA externa. Função pura em lib/ com testes.

## 2. Previsão de sobra e guardado (aba Resumo do ano)
- Quadro "Previsão", 12 meses (opção 24), gráfico + tabela acessível + cálculo aberto por mês.
- Sobra do mês = renda fixa vigente − contas fixas vigentes − parcelas existentes − dia a dia.
- Dia a dia = média de gastosVariaveis + compras lançadas (sem parcelas) dos últimos 3 meses salvos; editável.
- Guardado previsto = guardado total de hoje (geral + metas) + (% guardado da sobra positiva) por mês, rendendo TAXA_MENSAL. % inicial = percentualInvestimento do mês atual (ou do último salvo); editável. Sobra negativa não tira do guardado (aviso "falta R$ X").
- Metas: mês previsto em que cada meta ativa seria atingida, distribuindo o guardado previsto na ordem das metas? → regra simples: cada meta avaliada com o guardado total previsto ≥ alvo da meta somado em ordem de prazo/cadastro; se ficar complexo, mostrar só "guardado total chega a R$ X em <mês>" para o alvo de cada meta.
- Lógica pura em lib/previsao-futura.ts com testes; dados por uma rota GET (filtrar por userId) ou reaproveitando /api/simulacao + dados já carregados.
