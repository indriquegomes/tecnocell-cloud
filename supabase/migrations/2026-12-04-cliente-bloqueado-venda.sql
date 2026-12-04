-- BLOQUEIO DE VENDA DE VERDADE (diferente do aviso `nao_vender`).
--
-- `nao_vender` mostra tarja vermelha no PDV e NÃO impede a venda (decisão de
-- 16/07/2026: travar o balcão com o cliente na frente dá prejuízo). `bloqueado_venda`
-- é o bloqueio: a venda não conclui até alguém digitar a senha de liberação da loja
-- (`lojas.senha_desconto`). Cada liberação fica registrada em `bloqueios_liberados`
-- com quem liberou, a loja e a venda. O motivo do bloqueio usa a mesma coluna do
-- aviso (`pessoas.nao_vender_motivo`) para não existirem duas verdades.

alter table pessoas add column if not exists bloqueado_venda boolean not null default false;

comment on column pessoas.bloqueado_venda is
  'Cliente bloqueado para comprar: o PDV recusa a venda; a senha de liberação da loja libera e fica registrado em bloqueios_liberados.';

-- Quem liberou uma venda de cliente bloqueado. Sem isso, a senha vira "senha do
-- gerente" genérica e ninguém sabe quem deixou passar.
create table if not exists bloqueios_liberados (
  id uuid primary key default gen_random_uuid(),
  pessoa_id text not null,
  loja_id text,
  venda_id text,
  usuario_id text,
  usuario_email text,
  motivo text,
  liberado_em timestamptz not null default now()
);

create index if not exists idx_bloqueios_liberados_pessoa on bloqueios_liberados (pessoa_id, liberado_em desc);

alter table bloqueios_liberados enable row level security;

comment on table bloqueios_liberados is
  'Auditoria: quem liberou pela senha a venda de um cliente bloqueado, quando, em qual loja e em qual venda. Só o servidor (service role) lê e escreve.';
