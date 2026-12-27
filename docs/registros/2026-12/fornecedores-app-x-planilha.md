# Fornecedores: app × planilha do dono (dezembro/2026)

Planilha: `CAIXA DEZ 2026` (aba gid 74126444), que controla ADL, PLANETA, H2O e ZL
com compras, pagamentos e saldo por loja. Conferência de 27/12/2026, só leitura.

## Saldo devedor

| fornecedor | planilha | app | diferença |
|---|---|---|---|
| ADL | R$ 82.564,94 | R$ 79.244,84 | +R$ 3.320,10 |
| PLANETA | R$ -1.320,16 | R$ -15.246,14 | +R$ 13.925,98 |
| H2O | R$ 87.073,00 | R$ 36.957,94 | +R$ 50.115,06 |
| ZL | R$ 9.860,61 | R$ -5.099,68 | +R$ 14.960,29 |
| **total** | **R$ 178.178,39** | **R$ 95.856,96** | **+R$ 82.321,43** |

(O app desconta OUTROS fornecedores que não estão na planilha: INOVA R$ 17.720,85,
ACESSORIOS FABIO R$ 13.818,00, ESPECIAIS SAO PAULO R$ 3.259,00, GHR R$ 2.088,00,
AMIN R$ 1.832,10, FOUR GLASSES R$ -11.041,37.)

## Pagamentos de dezembro

A planilha registra, por loja, R$ 102.607,06 pagos em dezembro: ADL R$ 18.223,99,
H2O R$ 80.711,57 e ZL R$ 3.671,50.

O app tem R$ 185.328,66 em `PAGAMENTO DE MERCADORIA` pago em dezembro (62 lançamentos),
**todos apontando para as contas PagBank** — e nos extratos de dezembro (PagBank,
Teresópolis e Stone) não saiu PIX para fornecedor nenhum.

### Pagamentos do app que não estão na planilha

R$ 85.904,60 no total:

- H2O: 16 lançamentos, R$ 58.374,56 — quase todos de 01 a 09/12 (R$ 5.078,77 em 01/12,
  R$ 4.495,70 + R$ 11.404,20 em 02/12, R$ 3.320,40 em 03/12, R$ 600,90 em 04/12,
  R$ 2.156,20 em 05/12, R$ 6.489,94 em 07/12, R$ 2.476,00 em 08/12, R$ 1.287,90 em 24/12)
  e outros três de Teresópolis.
- ADL: 7 lançamentos, R$ 25.067,65 — R$ 7.495,90, R$ 5.824,50, R$ 7.065,60, R$ 2.574,05,
  R$ 2.011,60, R$ 56,00 e R$ 40,00.
- ZL: 2 lançamentos, R$ 2.462,39 — R$ 489,99 e R$ 1.972,40.

### Pagamentos da planilha que não estão no app

- H2O Teresópolis: R$ 615,90 e R$ 5.835,80. H2O Petrópolis: R$ -15,00.
- ADL Teresópolis: R$ 113,00 e R$ 56,00.
- ZL Teresópolis: R$ 502,00.

## Cruzamento: PIX de cliente × abatimento no app (dezembro/2026)

PIX de cliente que chegou na loja em dezembro (comprovantes válidos, sem apagado,
duplicado ou furo): **R$ 261.856,27** em 1.828 comprovantes. Destinos:

- H2O / STOR ONE / STOR O.L.: R$ 148.794,36 (1.063 comprovantes)
- FOUR GLASSES: R$ 42.545,84 (310)
- INOVA / ATRATIVA: R$ 11.656,06 (97)
- contas da loja (J V M FRANCA, 38.216.415, João Vitor): R$ 51.867,42 (332)
- outros (Fernandes da Silva, Four G C L): R$ 6.992,59 (26)

O que o app deu baixa na dívida em dezembro (abatimento no histórico das notas):

| fornecedor | entrou por PIX do cliente | app abateu | diferença |
|---|---|---|---|
| H2O | R$ 148.794,36 | R$ 175.019,68 | app abateu **R$ 26.225,32 a mais** |
| FOUR GLASSES | R$ 42.545,84 | R$ 11.041,37 | app abateu **R$ 31.504,47 a menos** |
| INOVA | R$ 11.656,06 | R$ 11.810,85 | R$ 154,79 a mais |
| ADL | R$ 0,00 | R$ 43.122,64 | **abatimento sem PIX nenhum** |
| ZL | R$ 0,00 | R$ 11.765,78 | **abatimento sem PIX nenhum** |

Em nenhuma das três contas (PagBank, Teresópolis e Stone) saiu PIX para fornecedor em
dezembro. Ou seja: o dinheiro de cliente que cobre mercadoria só pode ser o que os
comprovantes mostram, e é nele que o abatimento tem que caber.

## O que falta decidir

Os pagamentos que só estão no app dão baixa na dívida sem dinheiro ter saído das contas
da loja. Se eles são PIX de cliente que caiu direto na chave do fornecedor (o esquema do
"PIX do dia"), a planilha é que está sem eles; se não são, o app abateu dívida sem
pagamento. Conferir com os comprovantes de `comprovantes_pix` antes de mexer em qualquer
número.
