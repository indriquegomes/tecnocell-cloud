-- ESCADA DE PREÇO — a lista do aviso passa a saber o ESTOQUE e a GRAVIDADE.
--
-- A tela /painel/estoque/precos precisa (1) filtrar "só quem tem estoque na
-- prateleira" e (2) mostrar primeiro o que dá prejuízo. As duas coisas têm que
-- acontecer no banco: a lista tem ~2.700 linhas e é paginada de 50 em 50 — ordenar
-- ou filtrar depois de paginar dá página errada.
--
--   estoque = soma de `estoque.quantidade` do produto em todos os depósitos
--   folga   = custo − varejo (positivo = vende abaixo do custo; quanto maior,
--             maior o prejuízo por peça; negativo = varejo acima do custo, o caso
--             das peças que só têm o varejo abaixo da tabela 2)
--
-- Só ACRESCENTA colunas no fim da view (as antigas ficam iguais, na mesma ordem):
-- é o que `create or replace view` aceita. Seguro reaplicar.

create or replace view public.v_escada_pendente as
select
  v.produto_id,
  v.nome,
  v.categoria,
  v.custo,
  v.atacado1,
  v.atacado2,
  v.varejo,
  coalesce(e.qtd, 0) as estoque,
  coalesce(v.custo, 0) - coalesce(v.varejo, 0) as folga
from public.v_produto_precos_escada v
left join (
  select produto_id, sum(quantidade) as qtd
  from public.estoque
  group by produto_id
) e on e.produto_id = v.produto_id
where v.ativo
  and v.quebrada
  and not exists (
    select 1
    from public.precos_explicacoes x
    where x.produto_id = v.produto_id
      and x.custo    is not distinct from v.custo
      and x.atacado1 is not distinct from v.atacado1
      and x.atacado2 is not distinct from v.atacado2
      and x.varejo   is not distinct from v.varejo
  );
