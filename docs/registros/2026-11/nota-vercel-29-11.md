# Conta Vercel — o que pesa e o que foi feito (29/11/2026)

> Leitura da fatura `VWTVRP3G-0004` (aberta, Total Due US$ 46,50) e do uso do time
> `indrique-s-projects`. Documento de registro; a regra de negócio não mora aqui.

## Composição da fatura

| Parte | Valor |
|---|---|
| Uso de infraestrutura no ciclo | US$ 26,50 |
| (−) crédito incluído no Pro | − US$ 20,00 |
| **Uso a pagar** | **US$ 6,50** |
| Plano (assinatura, 1 assento) | US$ 40,00 |
| **Total em aberto** | **US$ 46,50** |

O painel mostrava "Included Credit US$ 12,46 / 20,00" porque ele lê o **ciclo novo**
(18/11 → 18/12). A fatura em aberto é do **ciclo anterior**, que fechou com uso acima
do crédito.

## Quem consumiu o crédito (ciclo anterior)

| Item | Consumo | Custo |
|---|---|---|
| **Build CPU Minutes** | 1d 16h 56m (≈41 h) | **US$ 8,60** |
| Fast Origin Transfer | 14,28 GB | US$ 5,82 |
| Observability Events | 3.574.488 | US$ 4,29 |
| Fluid Active CPU | 13h 37m | US$ 2,96 |
| Fluid Provisioned Memory | 103,62 GB·h | US$ 1,89 |
| Function Storage | 465,74 GB | US$ 1,55 |
| Function Invocations | 2.118.209 | US$ 1,27 |
| Deployment Storage | 36,25 GB | US$ 0,12 |

## A causa do build alto

Medido pela API (`/v6/deployments`, janela 19/10 → 18/12):

```
tecnocell-cloud                 deploys=100   build=112 min de relógio   maior=1,5 min
automacao-financeira-tecnocell  deploys=0
pdv-urgencias                   deploys=0
```

A API entrega no máximo os 100 últimos deploys, então 112 min é piso. Como o Vercel
cobra **CPU** e não relógio, e a máquina de build tem vários núcleos, chegar às ~41 h
da fatura exige **centenas de builds** no ciclo — compatível com o volume de commits
de novembro, em que a maioria era de documentação.

Os dois projetos parados desde 18/09 (`automacao-financeira-tecnocell`,
`pdv-urgencias`) não fazem build nenhum e não entram nessa conta.

## Correção aplicada

`vercel.json` ganhou:

```json
"ignoreCommand": "git diff --quiet HEAD^ HEAD -- . ':(exclude)docs' ':(exclude)*.md'"
```

O Vercel roda esse comando antes de construir. Sai com 0 quando **nada fora de
`docs/` e `*.md`** mudou, e o build é pulado. Se `HEAD^` não existir (primeiro
commit, clone raso), o comando falha com código diferente de 0 e o build acontece
normalmente — o padrão é seguro, erra para o lado de construir.

## Pendente de decisão

- `pedidos-app/credito` roda **a cada minuto** (1.440 execuções/dia). É o maior gerador
  de Observability Events. Passar para `*/5` cortaria ~80% das execuções; o crédito
  automático de pedido atrasaria até 5 minutos. Não aplicado: mexe em fluxo de pedido.
- Pagar a fatura em aberto (cartão) — sem isso o time segue `overdue`.
