# Metas e comissão — de onde cada número sai

> Escrito em 09/11/2026, depois de conferir a comissão de outubro contra a
> configuração e contra os lançamentos. Vale para o módulo Financeiro →
> Comissão, para o Painel do vendedor e para o relatório de comissão.

## Existem quatro fontes de configuração

| # | Fonte | Onde está | Quem escreve | Quem lê |
|---|---|---|---|---|
| 1 | `metas` + `metas_faixas` — rótulo, período, dias úteis, nº de pessoas, faixas com valor e prêmio | tabelas | tela **Metas** (`app/painel/metas`) | tela Metas, Painel (`app/painel/page.tsx`), RPC `dashboard_faturamento_metas` |
| 2 | `configuracoes.metas_comissao:<AAAA-MM>` — limiares das faixas, percentual de cada faixa e percentual da comissão | `configuracoes` (JSON) | **nenhuma tela** — gravado direto no banco | tela **Financeiro → Comissão** |
| 3 | `configuracoes.time_comissao` — lista de vendedoras que dividem, por loja | `configuracoes` (JSON) | **nenhuma tela** | tela **Financeiro → Comissão** |
| 4 | `configuracoes.pdv.comissao_percentual` — percentual da comissão, digitado como `0,5` = meio por cento | `configuracoes` (JSON) | tela **Configurações** | tela Financeiro → Comissão, Painel do vendedor, relatório de comissão |

As fontes 2 e 3 não têm tela. Mudar a escada do mês ou trocar quem divide a
comissão é operação de banco.

## Como a tela Financeiro → Comissão calcula

1. Lê `metas_comissao:<mês>`. Se não existir, mostra aviso e não calcula.
2. Soma a venda bruta das vendas concluídas do mês, por loja
   (`vendas.total` — que já vem líquido dos descontos).
3. Soma as devoluções **cujas vendas são daquele mês**, sem filtrar a data da
   devolução.
4. Faixa batida = a mais alta cujo limiar de venda bruta foi alcançado.
5. Prêmio da meta = **limiar da faixa batida × percentual da faixa**. A tela não
   usa o prêmio cadastrado em `metas_faixas`; ela recalcula pelo percentual. Hoje
   os dois batem porque foram montados assim (ver tabela de coerência abaixo).
6. Comissão = percentual de Configurações × (venda bruta − devoluções).
7. Divide prêmio e comissão por igual entre as vendedoras de `time_comissao[loja]`.
8. O botão de lançar cria uma conta a pagar por vendedora, categoria `Comissão`:
   **meta vence no dia 5 do mês seguinte** (o dono paga até o dia 5 ou antes; se o
   dia 5 cair em domingo ou feriado, vence no último dia útil antes dele) e
   **comissão vence no dia 20 do mês seguinte** (ou no último dia útil antes dele,
   porque em 20/11 é feriado). Antes de 02/01/2027 a meta vencia no último dia do
   próprio mês; o dono corrigiu a regra.
9. **A despesa é do MÊS DA META, não do mês do pagamento.** O lançamento nasce com
   `data_competencia` no último dia do mês da meta (a meta de dezembro tem
   competência 31/12/2026) e `data_vencimento` no mês seguinte (05/01 para a meta,
   20/01 para a comissão). É isso que faz a meta e a comissão de dezembro saírem do
   resultado de dezembro mesmo sendo pagas em janeiro.
   Atenção: a tela **Contabilidade** monta o DRE somando despesa por
   `data_pagamento` (regime de caixa) — então, no dia em que a conta for paga em
   janeiro, ela cai no DRE de janeiro. Para ver por competência, o Financeiro tem o
   filtro "campo = Competência".

## Coerência entre as fontes (conferida em 09/11/2026)

| Mês | Faixas nas tabelas (limiar / prêmio) | Percentual × limiar | Bate? |
|---|---|---|---|
| Out/26 Petrópolis | 240.000 / 240 · 260.000 / 780 · 285.000 / 1.425 · 310.000 / 3.100 | 0,1% · 0,3% · 0,5% · 1% | sim |
| Out/26 Teresópolis | 180.000 / 180 · 195.000 / 585 · 210.000 / 1.050 · 230.000 / 2.300 | idem | sim |
| Nov/26 Petrópolis | 250.000 / 250 · 270.000 / 810 · 295.000 / 1.475 · 320.000 / 3.200 | idem | sim |
| Nov/26 Teresópolis | 195.000 / 195 · 210.000 / 630 · 225.000 / 1.125 · 245.000 / 2.450 | idem | sim |

## Mês que bate a meta sobe a escada do mês seguinte

Regra do dono: bater a meta empurra o piso do mês seguinte para cima, de propósito,
para impulsionar a venda. **Qualquer faixa, sempre** — não há exceção para mês que
bateu só a faixa mais baixa (o dono confirmou em 02/01/2027 que dez/26 ter ficado
igual a nov/26 foi erro dele na conferência, não regra). O passo é
**R$ 10.000,00 em cada um dos quatro pisos**, e o prêmio é recalculado pelo mesmo
percentual da faixa (0,1% · 0,3% · 0,5% · 1% do piso).

| Mês | Escada Petrópolis | Como fechou o mês anterior |
|---|---|---|
| set/26 | 230.000 / 250.000 / 275.000 / 300.000 | — |
| out/26 | 240.000 / 260.000 / 285.000 / 310.000 | set/26 não bateu piso, e ainda assim subiu |
| nov/26 | 250.000 / 270.000 / 295.000 / 320.000 | out/26 bateu ESMERALDA (282.170,01) |
| dez/26 | 250.000 / 270.000 / 295.000 / 320.000 | nov/26 bateu GRANADA (255.028,92) — **não subiu por erro de conferência** |
| jan/27 | 260.000 / 280.000 / 305.000 / 330.000 | dez/26 bateu DIAMANTE (301.936,67), já na escada que ficou em dezembro |

Se dezembro fosse refeito com a escada que ele deveria ter tido (260/280/305/330),
dezembro teria batido ESMERALDA, não DIAMANTE, e a escada de janeiro subiria de
novo: 270/290/315/340. **Não se refaz.** Decisão do dono em 02/01/2027: o valor já
foi mostrado aos funcionários e é o que vai ser pago, então dezembro fica como foi
comunicado (escada 250/270/295/320, prêmio de DIAMANTE de R$ 1.475,00) e janeiro
fica em 260/280/305/330. A regra da escada que sobe vale daqui pra frente; mês
fechado e já comunicado ao time não se recalcula para trás.

A escada mora em **dois** lugares, e os dois precisam andar juntos: `metas` +
`metas_faixas` (tela Metas e Painel) e `configuracoes.metas_comissao:<AAAA-MM>`
(tela Financeiro → Comissão). Subir só um dos dois faz a tela Metas e a tela
Comissão mostrarem escadas diferentes para o mesmo mês.

## Teresópolis NÃO tem meta nem comissão

Regra do dono, repetida várias vezes (a última em 02/01/2027). Teresópolis está
fora das metas e da comissão desde dezembro/2026 e **não volta**:

- não criar `metas` nem `metas_faixas` para Teresópolis;
- não pôr Teresópolis em `configuracoes.time_comissao` (chave sem mês) nem em
  `time_comissao:<AAAA-MM>` nem em `metas_comissao:<AAAA-MM>`;
- as metas de outubro e novembro/2026 de Teresópolis que estão no banco são
  histórico de quando existia: ficam inativas e não se apagam;
- não "trazer Teresópolis de volta" por conta própria, nem para fechar o mês.

O que segura isso no código é o time: a tela **Metas** só lista loja que está em
`time_comissao` (chave sem mês) e a tela **Comissão** só calcula loja que está na
escada do mês (`metas_comissao:<AAAA-MM>`). Ou seja, a ausência de Teresópolis
naquelas duas chaves é o que faz a regra valer — mexer nelas é mexer na regra.
Recaída: em 02/01/2027 a meta de janeiro e o time de Teresópolis foram criados
por engano e desfeitos no mesmo dia (`docs/registros-banco/2027-01/teresopolis-sem-meta-nem-comissao.json`).

## As fragilidades conhecidas

| # | Fragilidade | Consequência |
|---|---|---|
| 1 | A escada de metas está em dois lugares (tabelas e JSON) | editar na tela Metas **não** muda o que a Comissão calcula |
| 2 | O time que divide a comissão não tem tela | trocar vendedora é operação de banco |
| 3 | ~~O percentual da comissão estava em dois lugares (`0.5` e `0.005`)~~ | **resolvido em 09/11/2026**: a tela de Comissão passou a ler Configurações; o JSON ficou só como reserva para mês antigo |
| 4 | Devolução sem data de corte | o valor da comissão de um mês muda com devolução registrada depois, sobre venda daquele mês. A data de pagamento (dia 20) é a data de corte na prática: o lançamento nasce como rascunho e deve ser recalculado antes da baixa |
| 5 | Venda bruta da meta inclui uso interno e venda importada do SIGE | hoje não há nenhuma das duas em out/nov, então não distorce — mas o filtro existe em outros relatórios e aqui não |

## O que não é problema

- O prêmio pago em 03/11 conferiu exatamente com a regra (outubro: Petrópolis
  Esmeralda 780 ÷ 3 = 260; Teresópolis Diamante 1.050 ÷ 3 = 350).
- Quem vendeu e não recebe comissão é decisão do dono: estagiária e pessoa
  desligada ficam fora do time; quem entra no time passa a receber do mês em que
  entrou.
