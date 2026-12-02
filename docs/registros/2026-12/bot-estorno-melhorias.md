# Bot do estorno (PIX de saída) — melhorias de 27/11 a 01/12/2026

Registro do que mudou no robô do grupo **Tecnocell Estorno pix** e nas travas que
o cercam, depois da rodada de conferência dos prints. O robô é separado do bot de
comprovantes de entrada (token, tabela `pix_saidas` e rota próprios).

## 1. Leitura do print

| Antes | Depois |
|---|---|
| Um print = um PIX | Um print pode ter **vários comprovantes** empilhados (print de conversa do WhatsApp). Cada um vira uma linha (`pix_saidas.ordem` 1, 2, 3…), com valor, data e vínculo próprios |
| Valor do reembolso do cartão virava PIX inventado | A imagem do **cartão da devolução** (rótulos NOME DO CLIENTE EM SISTEMA / VALOR DO REEMBOLSO) não é PIX: vira cartão da mensagem (`ordem` 0, −1, −2…) e serve para o print seguinte |
| Data que a imagem não mostrava → PIX caía em "não casou" | Data ausente usa o dia do envio, guardado em `extraido_raw.dia_estimado` |
| Reenvio de print que não casou morria em "já processado" | Print com status `sem_par` ou `ilegivel` é lido de novo no reenvio; conta casada nunca é relida |

Migration necessária: `supabase/migrations/2026-11-27-pix-saidas-varios-comprovantes.sql`
(coluna `ordem` + índice único por mensagem/ordem). Sem ela o robô registra só o
primeiro comprovante da imagem e avisa no grupo.

## 2. Nome do cliente

O comprovante traz o nome de **quem recebeu** (muitas vezes um parente); o
Financeiro conhece o nome do **cadastro**.

- `pessoa_chaves_pix.favorecido` passou a ser lido pelo robô: print com
  "Larissa da Rocha Carvalho" casa com o cliente **LARISSA PLAY TEC**.
- O cartão da devolução continua valendo como fonte mais forte (nome do sistema).

## 3. Segurança do casamento

- **Trava de duplicado**: qualquer linha já ligada (`lancamento_id`) com o mesmo
  ID de transação E2E é repetição. Antes filtrava só `status='conciliado'` e o
  próprio robô, que grava `'casado'`, deixava passar o mesmo print duas vezes.
- **Recusa no caso inválido**: PIX que entrou não é assunto do robô
  (`entrada_ignorada`), silêncio de propósito para não conflitar com o bot de entrada.

## 4. O aviso automático saiu

O vigia diário (`/api/pix-saida/vigia`, cron `20 11 * * *`) mandava todo dia uma
lista de "devoluções em PIX sem comprovante". Ele só sabia o que já estava
**ligado**, então print que chegou mas ainda não foi processado entrava como se
nunca tivesse aparecido — virou ruído. Removidos: rota, lib, cron, script de
ensaio e 6 testes. Fica só o fluxo: chega o print → o robô lê, casa e responde.

## 5. O que o robô NÃO faz

- Não cria conta a pagar, não altera valor, forma ou descrição de lançamento.
- A única escrita fora de `pix_saidas` é `lib/baixar-conta-pendente.ts`: marca
  como paga uma conta que estava **pendente**, com forma PIX, conta PagBank, data
  = dia do PIX e mês fechado travando a operação. Não toca em caixa.

## 6. Travas no app (o que evita o erro acontecer, não só explicar)

Entraram na tela de devolução (`app/painel/devolucoes/actions.ts`):

- **Regra 6 — venda gêmea**: se a mesma cliente tem outra venda com o **mesmo
  valor** em até 3 dias, salvar exige a confirmação "a peça voltou DESTA venda".
  A tela lista as vendas parecidas; o servidor recusa de novo se a marcação não
  vier. Serve para o caso de duas compras iguais no mesmo dia, em que devolver na
  venda errada cancela a dívida da outra e deixa o dinheiro que sai sem conta.
- **Regra 7 — venda com dinheiro não devolve "sem reembolso"**: se a venda
  recebeu dinheiro/PIX (pagamento pago) **ou tem fiado já quitado**, "cancelou
  fiado"/"sem reembolso" é bloqueado — registraria R$ 0,00 devolvido e o dinheiro
  sairia sem conta. O dono libera com a senha de liberação, como as demais regras
  de dinheiro.

## 7. Bug de dado que apareceu no caminho

`data_pagamento` recebia `::date` em coluna `timestamptz` → **meia-noite UTC =
21h do dia anterior** em São Paulo. A conta de devolução nascia dizendo que o
dinheiro saiu um dia antes. Em novembro, 23 contas estavam assim (a do MIGUEL
ANGEL PAIXAO BORGES, R$ 51,00, aparecia em 29/11 com a devolução em 30/11).

- Conserto das linhas antigas: `scripts/consertar-data-pagamento-devolucao.mjs`
  (20 aplicadas, 3 fora por serem outro caso).
- Trava geral: `supabase/migrations/2026-12-01-data-pagamento-meio-dia.sql` —
  trigger que troca hora 00:00 UTC por 12:00 de São Paulo do MESMO dia. Prova em
  `e2e/data-pagamento-meio-dia-pglite.cjs`.

## Pendente

- Colar no SQL Editor o trigger `2026-12-01-data-pagamento-meio-dia.sql`.
- O robô depende da coluna `ordem` (migration de 27/11) — já aplicada.
