# Encomenda — como funciona

O tutorial da encomenda vive **num lugar só**: `lib/ajuda-encomendas.ts`
(`TUTORIAL_ENCOMENDAS`). Ele aparece:

- na tela **Estoque → Encomendas**, no bloco "Como funciona a encomenda";
- no **prompt do chat do app** (`lib/chat-ia.ts`), então a equipe pode perguntar
  para a assistente ("o que faço quando a peça chega?").

Para entregar às vendedoras, é o mesmo texto: abra a tela e copie, ou pegue direto
no arquivo.

## Regra do dono (27/12/2026)

- **aberta** — a comprar. Não mexer.
- **comprada** — pedida ao fornecedor, aguardando.
- **aprovada (chegou)** — peça na loja. Fica 1 mês no sistema depois de concluída,
  para a loja ter ciência da chegada; depois sai das telas.
- **entregue** — cliente levou.
- **cancelada** — não veio do fornecedor ou o cliente desistiu: motivo, cliente
  avisado e destino do sinal são obrigatórios antes de sair.
- **arquivada** — saiu das telas, mas o registro fica guardado (não é apagado).

Sinal devolvido é **sempre PIX**, nunca em espécie (não quebra o caixa do dia).
Cliente que quer esperar mantém a encomenda aberta.

## Onde está no código

| O quê | Onde |
|---|---|
| Status, carência, texto do cliente, ganchos | `lib/encomendas.ts` |
| Ações (chegou, entregue, cancelar com sinal) | `app/painel/encomendas/actions.ts` |
| Aviso no PDV | `app/painel/pdv/page.tsx` |
| Tela de listagem e filtros | `app/painel/estoque/encomendas/page.tsx` |
| Regra testada | `test/encomendas.test.ts` |
| Migration (2026-12-27) | `supabase/migrations/2026-12-27-encomendas-chegada-entrega-cancelamento.sql` |
