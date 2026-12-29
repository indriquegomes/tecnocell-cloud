-- ESCADA DE PREÇO — aviso na tela da estoquista e explicação guardada.
--
-- Regra do dono (29/12/2026): custo -> ATACADO1 -> ATACADO2 -> VAREJO. Cada degrau
-- acima do anterior e o custo abaixo de todos. Sem porcentagem como régua: só ordem.
-- Quebra da escada só se explica por promoção, queima de estoque, venda casada,
-- desconto para cliente ou os 40% da tela sem garantia. Fora disso é preço errado.
--
-- Esta migration entrega duas coisas:
--   1. `precos_explicacoes` — a explicação da estoquista (motivo + observação + os
--      preços do momento). A explicação vale para AQUELES preços: mudou o custo ou
--      uma tabela, a peça volta para a lista e precisa de explicação nova.
--   2. `v_produto_precos_escada` / `v_escada_pendente` — a lista do aviso, já
--      filtrada no banco (o catálogo tem 8 mil produtos; varrer tudo na tela seria
--      carregar 40 mil linhas de tabela de preço a cada abertura do painel).
--
-- A condição de "quebrada" aqui e a de `lib/escada-preco.ts` são a MESMA regra: a
-- view é o filtro barato da lista, o arquivo TS é quem diz qual degrau furou e
-- escreve o texto que o dono lê. Mexeu numa? Mexa na outra.

create table if not exists public.precos_explicacoes (
  id uuid primary key default gen_random_uuid(),
  produto_id text not null,
  motivo text not null check (motivo in (
    'promocao',
    'queima_estoque',
    'venda_casada',
    'desconto_cliente',
    'desconto_40_tela_sem_garantia',
    'liberado_pelo_dono'
  )),
  obs text,
  -- preços no momento da explicação: é o que faz a explicação vencer sozinha
  custo numeric,
  atacado1 numeric,
  atacado2 numeric,
  varejo numeric,
  criado_por uuid,
  criado_por_nome text,
  criado_em timestamptz not null default now()
);

create index if not exists precos_explicacoes_produto_idx
  on public.precos_explicacoes (produto_id, criado_em desc);

-- Preços por degrau de cada produto. `quantidade_minima = 1` é o preço de
-- balcão; faixa progressiva/venda casada (quantidade_minima > 1) fica de fora.
-- Entra produto INATIVO também: a trava do cadastro precisa do custo dele para
-- julgar um preço novo (produto desativado não aparece no aviso, quem filtra é
-- `v_escada_pendente`). Sem linha de VAREJO o degrau cai no preço do cadastro
-- (produtos.preco), que é o preço que o PDV cobra quando não há tabela escolhida.
create or replace view public.v_produto_precos_escada as
with base as (
  select
    p.id                        as produto_id,
    p.nome                      as nome,
    p.categoria                 as categoria,
    p.ativo                     as ativo,
    p.preco_custo::numeric      as custo,
    max(case when t.nome = 'ATACADO1' then i.preco end) as atacado1,
    max(case when t.nome = 'ATACADO2' then i.preco end) as atacado2,
    coalesce(max(case when t.nome = 'VAREJO' then i.preco end), p.preco::numeric) as varejo
  from public.produtos p
  left join public.itens_tabela_preco i
         on i.produto_id = p.id and i.quantidade_minima = 1
  left join public.tabelas_preco t on t.id = i.tabela_id
  group by p.id
)
select
  b.produto_id,
  b.nome,
  b.categoria,
  b.ativo,
  b.custo,
  b.atacado1,
  b.atacado2,
  b.varejo,
  (
    b.custo is not null and b.custo > 0 and (
      (b.atacado1 is not null and b.atacado1 > 0 and b.atacado1 <= b.custo) or
      (b.varejo   is not null and b.varejo   > 0 and b.varejo   <= b.custo) or
      (b.atacado1 is not null and b.atacado2 is not null and b.atacado2 > 0 and b.atacado2 < b.atacado1) or
      (b.atacado2 is not null and b.varejo   is not null and b.varejo   > 0 and b.varejo   < b.atacado2)
    )
  ) as quebrada
from base b;

-- O que ainda falta a estoquista explicar: escada quebrada, peça ATIVA e nenhuma
-- explicação válida para os preços de agora.
create or replace view public.v_escada_pendente as
select
  v.produto_id,
  v.nome,
  v.categoria,
  v.custo,
  v.atacado1,
  v.atacado2,
  v.varejo
from public.v_produto_precos_escada v
where v.ativo
  and v.quebrada
  and not exists (
    select 1
    from public.precos_explicacoes e
    where e.produto_id = v.produto_id
      and e.custo    is not distinct from v.custo
      and e.atacado1 is not distinct from v.atacado1
      and e.atacado2 is not distinct from v.atacado2
      and e.varejo   is not distinct from v.varejo
  );
