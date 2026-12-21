# Contas do dinheiro e o caminho do PIX

Regra do dono (26/10/2026, confirmada de novo em 25/11/2026). Fonte oficial:
`docs/registros/2026-10/CONTEXTO-FINANCEIRO.md`. Se algum documento antigo disser
outra coisa, vale este.

## A conta é UMA

- **Uma conta só**, usada pelas duas lojas (Petrópolis e Teresópolis): no app é a
  **PagBank** (a única conta bancária ativa). Está cadastrada com todas as
  informações de conta.
- **Não existe conta bancária "da loja"**. Loja tem **caixa** (gaveta) e **cofre**;
  banco é um só.
- As contas antigas desativadas (`PIX`, `PIX Teresópolis`, `PagBank Teresópolis`,
  `TON`, `VALE CREDITO`) são sobra de configuração. Não usar, não "reativar" para
  separar PIX por loja.

## O caminho do dinheiro

```
cliente paga PIX (à vista ou parcela do fiado)  →  a conta única (PagBank)
        ↓
paga fornecedor (H2O, ADL, ZL, INOVA…) e despesa fixa (folha, aluguel, contas)
        ↓
não fica saldo parado: é dinheiro de PASSAGEM
```

Por isso a forma **PIX** aponta para a PagBank: qualquer PIX recebido, em qualquer
loja, encosta nessa conta — e o que sai (fornecedor, salário, conta fixa) sai dela.

## As duas exceções que NÃO passam pela conta

| Caso | Como é registrado |
|---|---|
| Cliente manda o PIX **direto ao fornecedor** (a loja abate a dívida) | forma `PIX do cliente ao fornecedor` — o dinheiro nunca entrou na conta, então não baixa saldo de banco |
| **Vale-crédito** | é saldo do cliente na loja, não dinheiro: não mexe em conta nem em gaveta |

## Consequência prática

- A tela **Contas** mostra **um** saldo de banco (não dá para ver "banco da loja X"):
  separar por loja exigiria abrir uma segunda conta de verdade e cadastrá-la.
- Número por loja existe para **venda, caixa, cofre e fiado** — não para banco.
- Antes de "consertar" um lançamento PIX de Teresópolis trocando a conta para uma
  "conta da loja": **não existe**. A resposta certa é a conta única.

## A conferência do "PIX do dia" (caixa × comprovantes do Telegram)

O que entra do lado do caixa (**PIX lançado**): o PIX das vendas **mais** o fiado
quitado em PIX. Reforço e retirada em PIX ficam fora — é dinheiro nosso mudando de bolso.
`pixDosClientesNoTurno` (`lib/pix-pendentes.ts`); antes de 19/12/2026 o número somava só o
PIX das vendas e acusava "comprovante a mais" do tamanho do fiado recebido em PIX.

Do lado dos comprovantes (`separarComprovantes`, `lib/pix-destinos.ts`), cada um tem um
destino:

| Situação | O que acontece |
|---|---|
| mesmo PIX reenviado (mesmo ID de transação) | conta uma vez; o resto é "repetido" |
| foto que não era comprovante | fora, com aviso |
| ilegível / não lido / sem quem recebeu | fora do total, com aviso |
| postado nos dois grupos | fora até alguém decidir de qual loja é |
| **apagado do grupo** | **conta como válido** (o grupo apaga sozinho), com aviso |
| **Pix de outro dia**, repassado no grupo agora | conta como válido, mas é marcado à parte (`outroDia` / `valorOutroDia`) |

Quando a sobra de comprovante cabe inteira nos comprovantes de **outro dia**, a tela mostra
conferência (não erro): aquele dinheiro entrou no caixa do dia do Pix. Caso real: Teresópolis
19/12/2026 — o comprovante de R$ 232,00 do PH CELL era um Pix de 18/12 já baixado no caixa de
18/12 às 18:57 (`#19943` R$ 214,00 + `#19374` R$ 14,00 + `#19305` R$ 4,00).

Nada é escondido e nada é removido da soma: comprovante que não for explicado continua
aparecendo como diferença para o dono conferir no Telegram.
