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

## "O bot fala 26 e no grupo eu só acho 23"

A API do Telegram **não avisa o bot quando alguém apaga uma mensagem do grupo**. Então o
comprovante lido continua na base, e o fechamento continua contando — o PIX existiu de
verdade —, mas quem confere no grupo não encontra a foto. O que denuncia é o reenvio do
arquivo no `/fechar`: quando o Telegram recusa o `file_id` da foto ou do PDF, aquela
mensagem foi apagada.

Desde 02/01/2027 o bot usa esse recusado como detector: marca o comprovante como
`status = 'apagado'` e manda no grupo, logo depois do arquivo, a lista do que não veio
("⚠️ N comprovantes do fechamento NÃO estão mais no grupo…"), com hora, valor e pagador,
dizendo que continuam contando. O fechamento (`fechar`) também avisa quantos comprovantes
do período já estão apagados. O rastro do caixa (`caixas.pix_resolucao`) guarda
`apagadosNoGrupo: { comprovantes, total }` e a tela de Operação mostra a linha "Fora do
grupo".

Caso real que gerou isso: Teresópolis 31/12/2026 — fechamento com 26 comprovantes de
STOR ONE (R$ 6.478,69) e 23 fotos no grupo. Os três que faltavam eram 12:44 R$ 78,93
(LUCAS MAIA DE SOUZA), 12:45 R$ 296,00 (GUILHERME DE JESUS SIQUEIRA, PDF) e 12:47 R$ 65,00
(Messias Soares Cardozo), R$ 439,93 somados — apagados do grupo depois de lidos. A
conferência que provou: ler as 24 imagens baixadas do grupo com a mesma leitura do bot
(23 comprovantes + 1 foto que não era comprovante) e cruzar pelo `transacao_id`.

A reconciliação por conta logada (`reconcilaApagados`, GramJS) existe no código mas está
**desligada**: precisa de `TELEGRAM_SESSION`, `TELEGRAM_API_ID` e `TELEGRAM_API_HASH`,
que não estão configurados na Vercel.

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

## A chave PIX da CONTA da loja (`contas.chave_pix`)

É a chave que sai na cobrança do cliente e que o fechamento de caixa lê para decidir o que é
conta nossa — `ehContaPropria` (`lib/pix-destinos.ts`) usa a chave de **todas** as contas, e
por isso chave errada numa loja atrapalha o abatimento das duas.

Quem troca: permissão própria **`chave_pix`** (catálogo em `lib/permissoes.ts`, grupo
Limites), só de quem o dono liberar — master sempre pode. Ter `financeiro` ou `fiados` não dá
mais o direito de trocar a chave; o resto da conta (nome, banco, saldo, status) continua
sendo do Financeiro.

Duas portas, e as duas com a mesma régua:

- **tela Contas** (`criarConta`/`editarConta`): sem a permissão os campos de chave e titular
  nem aparecem, e a action não toca nesses dois campos — a chave atual fica intocada;
- **tela Fiados** (`atualizarChavePix`, edição rápida da chave da cobrança): exige `chave_pix`
  e passa pela porteira `chaveDeFornecedor` (`lib/chave-conta.ts`), a mesma da tela Contas —
  chave de fornecedor ativo não entra em conta da loja.

Toda troca grava `conta.chave_pix` em `logs_atividade`: quem, de qual chave para qual, o
titular e por qual tela. Antes não havia rastro nenhum, e as trocas de 29/12/2026 ficaram
sem autor porque foram feitas fora do app (SQL/script). Verificação:
`test/chave-pix-permissao.test.ts`.

### CHAVE DE FORNECEDOR NA CONTA = DÍVIDA DO FORNECEDOR QUE NÃO ABAIXA

**H2O é STOR ONE LTDA, CNPJ 67.262.680/0001-92 (Itaú). É FORNECEDOR, nunca conta nossa.**
As chaves das nossas contas são os CNPJs das lojas:

| Conta | Chave (`chave_pix`) | Titular |
|---|---|---|
| Conta Principal Petrópolis (PagBank) `24bff81f` | 38.216.415/0001-70 | 38.216.415 JOAO VITOR MAXIMIANO |
| Conta Principal Teresópolis (PagBank) `46f729d4` | 69.719.272/0001-42 | J V M FRANCA ELETRONICOS |

`ehContaPropria` (`lib/pix-destinos.ts`) usa `contas.chave_pix` **e** `contas.titular`
para decidir o que é conta nossa. Quando a chave do H2O (67.262.680/0001-92, "STOR ONE
LTDA") fica numa conta, **todo comprovante de cliente pagando o H2O** passa a ser lido
como "conta própria" em vez de fornecedor: a dívida do H2O não abate, o PIX do dia mostra
uma linha "STOR ONE LTDA — N comprovantes" que não é nossa, e o fechamento não gera
abatimento nenhum. Aconteceu de novo em 29/12/2026 (as duas contas ficaram com a chave do
H2O; de 29/12 a 02/01/2027 foram 191 comprovantes, R$ 27.023,56, que não abateram) e o
sintoma já tinha aparecido em 21-23/12 pelo mesmo motivo (155 comprovantes, R$ 20.970,30).
Quando o PIX do dia mostrar "STOR ONE LTDA" como conta própria, a primeira coisa a olhar
é `contas.chave_pix` e `contas.titular` — não é o comprovante que está errado.

A chave de fornecedor inativa dá o mesmo sintoma por outro caminho: em 22-23/12/2026 a
chave do H2O (`pessoa_chaves_pix` `64ee28c7`) estava desativada e o H2O não aparecia no PIX
do dia de nenhuma loja.
