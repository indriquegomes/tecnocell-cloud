-- ============================================================================
-- PEDIDOS QUE NÃO TEMOS
-- 28/12/2026 — pedido do dono.
--
-- O cliente pede no balcão uma peça que a loja não tem (nem cadastrada, nem
-- em estoque). O vendedor anota em dois cliques na própria busca do PDV e o
-- dono vê a fila em Estoque → "Pedidos que não temos".
--
-- Mesmo item (nome normalizado) + mesma loja + ainda 'novo' NÃO duplica a
-- linha: soma em `vezes` e `quantidade` — é o que mostra o item mais pedido.
-- ============================================================================

create table if not exists public.pedidos_sem_estoque (
  id                uuid primary key default gen_random_uuid(),
  item_nome         text not null,
  item_norm         text not null,
  -- quando é falta de estoque de peça que JÁ tem cadastro (produtos.id é TEXT)
  produto_id        text,
  quantidade        numeric(12,3) not null default 1,
  vezes             integer not null default 1,
  -- quem pediu (opcional — o vendedor pode anotar sem cliente)
  pessoa_id         text,
  cliente_nome      text,
  cliente_telefone  text,
  observacao        text,
  loja_id           uuid,
  criado_por        text,
  status            text not null default 'novo',
  created_at        timestamptz not null default now(),
  ultima_vez        timestamptz not null default now(),
  resolvido_em      timestamptz
);

comment on table public.pedidos_sem_estoque is
  'Itens que o cliente pediu e a loja nao tem (cadastro ou estoque) - fila de demanda real do balcao';

alter table public.pedidos_sem_estoque drop constraint if exists pedidos_sem_estoque_status_check;
alter table public.pedidos_sem_estoque
  add constraint pedidos_sem_estoque_status_check
  check (status in ('novo', 'comprado', 'chegou', 'descartado'));

create index if not exists idx_pedidos_sem_estoque_norm   on public.pedidos_sem_estoque (item_norm);
create index if not exists idx_pedidos_sem_estoque_status on public.pedidos_sem_estoque (status);
create index if not exists idx_pedidos_sem_estoque_loja   on public.pedidos_sem_estoque (loja_id);

-- Mesma convenção das outras tabelas (trocas/encomendas): RLS ligada e sem
-- policy — o app acessa pelo service role.
alter table public.pedidos_sem_estoque enable row level security;
