-- ESCADA DE PREÇO — arredondamento de vitrine não é quebra.
--
-- Preço de vitrine termina em ,90 e tabela 2 costuma ser redonda: 59,90 contra
-- 61,00 é 1,8% abaixo. Isso enchia a lista de peças que não têm nada de errado
-- (~96 peças) e a estoquista ia digitar preço bom.
--
-- Regra nova: varejo abaixo da tabela 2 só conta como quebra quando a diferença
-- passa de 2% do valor da tabela 2. As OUTRAS quebras (tabela 1 no custo, varejo
-- no custo, tabela 2 abaixo da tabela 1) continuam valendo com qualquer centavo.
-- É a mesma tolerância de `TOLERANCIA_VAREJO_TABELA2` em lib/escada-preco.ts —
-- mexeu numa, mexa na outra.
--
-- A view mantém as colunas `estoque` e `folga` (migration anterior) e a mesma
-- lista de colunas, na mesma ordem, porque `create or replace view` só aceita
-- acréscimo no fim. Seguro reaplicar.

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
  -- SERVIÇO NÃO ENTRA NA ESCADA DE PREÇO (taxa de entrega, taxa de aplicação de
  -- película, recuperação de perda, entrega expressa): não é mercadoria, não tem
  -- custo de compra nem tabela de atacado. Marcar o produto como serviço no
  -- cadastro já tira ele daqui — e também dos conferentes de estoque.
  and not exists (
    select 1 from public.produtos p
    where p.id = v.produto_id and coalesce(p.servico, false)
  )
  and (
    -- tabela 1 no custo ou abaixo dele
    (v.custo is not null and v.custo > 0
      and v.atacado1 is not null and v.atacado1 > 0 and v.atacado1 <= v.custo)
    -- varejo no custo ou abaixo dele
    or (v.custo is not null and v.custo > 0
      and v.varejo is not null and v.varejo > 0 and v.varejo <= v.custo)
    -- tabela 2 abaixo da tabela 1
    or (v.atacado1 is not null and v.atacado1 > 0
      and v.atacado2 is not null and v.atacado2 > 0 and v.atacado2 < v.atacado1)
    -- varejo abaixo da tabela 2 só quando passa de 2% (arredondamento de vitrine não é quebra)
    or (v.atacado2 is not null and v.atacado2 > 0
      and v.varejo is not null and v.varejo > 0 and v.varejo < v.atacado2
      and (v.atacado2 - v.varejo) / v.atacado2 > 0.02)
  )
  and not exists (
    select 1
    from public.precos_explicacoes x
    where x.produto_id = v.produto_id
      and x.custo    is not distinct from v.custo
      and x.atacado1 is not distinct from v.atacado1
      and x.atacado2 is not distinct from v.atacado2
      and x.varejo   is not distinct from v.varejo
  );
