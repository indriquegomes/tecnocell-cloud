# Venda e estoque — a regra que a equipe precisa seguir

> Vale para as duas lojas. Escrito em 29/11/2026, depois de achar 22 vendas de
> Teresópolis (24 peças, R$ 2.348,00, de 03/11 a 25/11) saindo direto do depósito
> de guarda, sem a peça passar pela loja.

## O que é certo

```
peça chega  →  entra no depósito ESTOQUE (guarda)
peça acabou no balcão  →  REMESSA do ESTOQUE para a LOJA
venda  →  sai SEMPRE do depósito da LOJA
```

A venda de balcão é feita no PDV com o depósito **da loja** (`PETRÓPOLIS LOJA` /
`TERESÓPOLIS LOJA`). O depósito `ESTOQUE` é guarda: ele não vende.

## O que estava acontecendo

O campo **Estoque** (depósito) no cabeçalho do PDV deixava qualquer pessoa trocar
para `TERESÓPOLIS ESTOQUE`. Aí a peça saía do guarda na hora da venda, sem remessa
nenhuma. O que isso quebrava:

- a peça saía do guarda **sem documento** — o histórico não mostrava de onde veio
  nem para onde foi;
- o saldo do balcão deixava de ser a verdade, então a conferência de estoque dava
  diferença e virava "ajuste manual";
- a peça vendida não aparecia no histórico do produto: não dava para provar o que
  saiu de cada venda.

O dinheiro **não** estava errado: a peça existia e saiu uma única vez. O que estava
errado era **o lugar e o documento**.

## O que mudou (29/11/2026)

1. **O depósito da venda não é mais escolha livre.** Quem não é master vende pelo
   depósito da loja — o campo aparece só como texto, sem seta para trocar. Se
   alguém tentar forçar outro depósito, o servidor recusa com a mensagem:
   *"Esta venda está saindo de ... que é depósito de guarda. Venda de balcão sai de
   ... se a peça está guardada, transfira ela para a loja antes (Estoque → Remessas)."*
2. **A venda passa a deixar rastro no histórico do estoque.** Cada peça vendida
   grava uma linha de saída com a observação `Venda #<número>`, com a quantidade
   antes e depois. É isso que faz a conferência de estoque fechar.

## O que fazer no dia a dia

- Acabou a peça no balcão? **Não venda pelo guarda.** Faça a **remessa**
  (Estoque → Remessas: origem `ESTOQUE`, destino `LOJA`), receba na loja e venda.
- Transferiu? Confira a remessa como **recebida** na loja — remessa em trânsito
  ainda não é estoque de ninguém.
- Achou peça no balcão que o sistema não tem (ou o contrário)? É **conferência**,
  não ajuste no escuro: conte e lance o ajuste dizendo o motivo.
- Trocar o depósito na venda só o master faz, e só quando a peça realmente vai
  sair da guarda (venda de peça guardada). Nesse caso, avise.

## Por que não basta "dar um jeito" no saldo

Ajuste manual sem o documento certo esconde o problema no mês seguinte: o estoque
fecha no total e continua errado por depósito. Em novembro isso apareceu assim —
o total de peças estava certo, mas o balcão mostrava peça que não existia e o
guarda não mostrava peça que existia.

## Números do achado (novembro/2026, Teresópolis)

| | |
|---|---|
| Vendas feitas pelo depósito de guarda | 22 |
| Peças | 24 |
| Valor vendido | R$ 2.348,00 (1,1% do mês) |
| Peças que saíram de volta do balcão para o guarda | 361 |
| Peças que vieram do guarda para o balcão | 293 |

Em Petrópolis, em novembro, isso **não** aconteceu: 100% das vendas saíram do
depósito da loja.
