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

## A chave que o bot manda ao cliente ("PIX do dia")

É **uma escolha por loja**, em `configuracoes` chave `pix_do_dia:<loja_id>` — não existe
cópia por login, por turno ou por vendedor (telas: Financeiro → Contas → cartão "PIX do
dia"; e o botão "PIX do dia para esta conta" na linha da conta a pagar). Consequência
direta: quem salvar por último manda, e todos veem a mesma escolha.

Duas travas, as duas obrigatórias:

- **Permissão própria `pix_do_dia`** (catálogo em `lib/permissoes.ts`, grupo Limites): não
  vem junto com o módulo Financeiro. `salvarPixDoDia` e `mandarPixDoDiaParaTitulo` exigem
  `requirePermissao('pix_do_dia')`, e sem ela o cartão da tela Contas e o botão "PIX do dia
  para esta conta" nem aparecem. Master sempre pode; o cargo **Gerente** tem a permissão
  (a tela Usuários liga/desliga por pessoa). Antes bastava ter `financeiro` — em 25/12/2026
  isso eram oito pessoas, seis sem ser o dono.

- **Trava de versão** (`conflitoPixDoDia`, `lib/pix-do-dia-bot.ts`): a tela manda junto o
  `atualizado_em` que estava vendo. Se outra pessoa trocou nesse meio-tempo, a gravação é
  **recusada** com o recado de quem trocou, quando e para qual chave — em vez de desfazer a
  troca dela em silêncio (era o defeito da tela parada: o seletor velho + "Salvar" devolvia
  a chave antiga, e o cliente passava a receber o PIX da conta errada). ponytail: conferir e
  gravar são duas idas ao banco, então dois envios no mesmo instante ainda podem passar os
  dois; o pior caso é recarregar e salvar de novo.
- **Cache do bot**: 10 segundos por loja (`TTL_PIX_MS` em `bot-whatsapp/lib/respostas.mjs`)
  — era 60s, e nesse minuto o cliente recebia a chave antiga. `pm2 restart tecnocell-bot`
  zera o cache.

O fechamento do caixa **não lê essa configuração**: ele classifica o comprovante por quem
recebeu (`pix-destinos`), então trocar o PIX do dia não mexe em abatimento nem em rastro já
gravado.
