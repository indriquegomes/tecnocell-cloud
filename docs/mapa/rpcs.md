# RPCs — qual migration tem a versão que vale

> Cada RPC é redefinida várias vezes ao longo da história. Antes de alterar uma,
> copie o corpo da **última** migration que a define e confira com `diff` que o
> resto ficou idêntico (regra do `AGENTS.md`, seção 8).
>
> Índice gerado em 29/11/2026 lendo `create or replace function` nas 261 migrations.
> Regenere quando adicionar migration que mexe em função.

## As 15 críticas

| RPC | Última migration que a define |
|---|---|
| `finalizar_venda` | `2026-11-04-custo-travado-na-venda.sql` |
| `cancelar_venda` | `2026-10-01-item-avulso-pdv.sql` |
| `registrar_devolucao` | `2026-11-22-devolucao-exige-forma-de-reembolso.sql` |
| `movimentar_estoque` | `2026-11-03-movimentar-estoque-troca.sql` |
| `transferir_estoque` | `2026-07-05_transferencia_entre_depositos.sql` |
| `receber_nota_entrada` | `2026-08-24-receber-nota-entrada-cria-numeros-serie.sql` |
| `estornar_nota_entrada` | `20261027212000_estorno_nota_inexistente_reclama.sql` |
| `finalizar_pedido_app_pdv` | **⚠️ nenhuma migration** — ver abaixo |
| `dashboard_resumo` | `2026-09-29_venda-uso-interno.sql` |
| `dashboard_faturamento_metas` | `2026-09-29_venda-uso-interno.sql` |
| `marcar_lembrete_feito` | `2026-09-09-pagamento-comprovante.sql` |
| `calcular_valor_esperado` | `2026-11-06-calcular-valor-esperado.sql` |
| `receber_fiado_reais` | `2026-11-24-fiado-data-pagamento-real.sql` |
| `desfazer_pagamento_atomico` | `2026-11-24-desfazer-pagamento-aceita-pdv.sql` |
| `estornar_credito_cliente` | `2026-09-11_vales-por-loja.sql` |

## Quantas vezes cada uma já foi reescrita

Serve para saber onde é mais fácil quebrar algo que outro caminho depende.

| RPC | Versões |
|---|---|
| `finalizar_venda` | **19** |
| `registrar_devolucao` | **14** |
| `movimentar_estoque` | 8 |
| `dashboard_resumo` | 6 |
| `dashboard_faturamento_metas` | 6 |
| `receber_lancamentos_lote` | 4 |
| `receber_nota_entrada` / `estornar_nota_entrada` / `cancelar_venda` | 3 cada |
| `receber_fiado_reais` | 2 |

## ⚠️ `finalizar_pedido_app_pdv` não tem origem no repositório

A função **existe no banco** (aparece na lista do PostgREST e o app a chama), mas
**nenhuma migration do repositório a define**. Ou seja: foi criada direto no SQL
Editor do Supabase e nunca foi versionada.

Consequência: se alguém precisar recriar o banco do zero pelas migrations, essa
função **não nasce**. E se for preciso alterá-la, não existe "última migration"
para copiar o corpo — o corpo só existe no banco.

Correção sugerida (quando houver janela): extrair a definição atual do banco
(`pg_get_functiondef`) e gravar numa migration `create or replace function`, sem
mudar o corpo. Só documenta, não altera comportamento.
