-- O BENEFÍCIO DA 2ª PEÇA (40% da tela quebrada) NUNCA REGISTROU USO.
--
-- `beneficios_segunda_peca.produto_id` nasceu `uuid`, mas `produtos.id` é TEXT (id do
-- SIGE, 24 caracteres: 67816b81b8641a6133a20031). Todo insert do benefício morria com
-- "invalid input syntax for type uuid" — e como o PDV chama o registro com `void ...
-- .catch(() => {})`, a venda fechava e a tabela ficava vazia.
--
-- Consequência: `beneficioJaUsado` (app/painel/pdv/actions.ts) nunca achava uso anterior,
-- então "Cliente já usou o benefício — precisa da senha do gerente" nunca disparava e
-- qualquer cliente podia repetir os 40% quantas vezes quisesse sem senha.
--
-- Conserto: a coluna passa a ser TEXT, igual a `produtos.id`. Sem isso, a única saída é
-- gravar `produto_id` nulo (o carimbo por pessoa já vale, mas o produto do benefício se perde).
alter table beneficios_segunda_peca alter column produto_id type text;

comment on column beneficios_segunda_peca.produto_id is
  'produtos.id (TEXT — id do SIGE). Era uuid e por isso nenhum uso do benefício gravava.';
