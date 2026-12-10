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

## A loja da operação é a LOJA ATIVA (09/12/2026)

Até aqui cada tela tirava a loja **do depósito escolhido**. Quem estava logado em
Teresópolis e escolhia um depósito de Petrópolis vendia peça de Petrópolis, e a
venda ainda entrava no caixa de Petrópolis. O PDV tinha também um seletor próprio
de loja que restaurava a última loja usada no navegador.

A regra agora é uma só, e vale em toda escrita de estoque e de caixa:

- a loja da operação é a **loja ativa** do seletor do topo (🏬);
- sem cookie de loja, vale a **loja padrão do perfil** (`pdv_loja_id`);
- **depósito de outra loja é recusado** — vale para master também. Escolher
  depósito é escolher `LOJA` ou `ESTOQUE` **da mesma loja**, não trocar de loja;
- entre lojas, só por **Remessa/Transferência** (Estoque → Remessas).

Travado no servidor: venda (PDV), movimentação manual de estoque, conferência de
estoque, troca com fornecedor, faturamento de pedido e devolução em dinheiro. Nas
telas, a lista de depósitos mostra só os da loja ativa: PDV, Estoque → Movimentar,
Trocas e Pedidos.

Devolução em dinheiro é a exceção deliberada do outro lado: ela sai do caixa da
loja **da venda** (é de lá que o dinheiro entrou), então quem está em outra loja
precisa trocar de loja no seletor antes.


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
