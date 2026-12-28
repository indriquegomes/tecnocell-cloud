-- Encomenda: registro do ciclo de vida que faltava.
--
-- Regra do dono (27/12/2026):
--   aberta     = a comprar no fornecedor. Não mexer.
--   comprada   = comprada, aguardando chegar.
--   aprovada   = CHEGOU. Fica 1 mês no sistema depois de concluída, para a loja ter
--                ciência de que o item chegou, e depois pode sair (arquivada).
--   entregue   = cliente levou (venda feita).
--   cancelada  = não veio do fornecedor / cliente desistiu. Antes de sair, o cliente é
--                avisado e escolhe: esperar a próxima data ou receber o sinal de volta.
--   arquivada  = saiu das telas (não aparece mais em lista nenhuma), mas o registro fica
--                para consulta se o cliente voltar cobrando.
alter table encomendas add column if not exists chegou_em timestamptz;
alter table encomendas add column if not exists entregue_em timestamptz;
alter table encomendas add column if not exists arquivada_em timestamptz;
alter table encomendas add column if not exists motivo_cancelamento text;
alter table encomendas add column if not exists cliente_avisado_em date;
-- O que o cliente decidiu sobre o sinal: 'devolver_pix' | 'credito' | 'esperar' | 'sem_sinal'
alter table encomendas add column if not exists sinal_destino text;
alter table encomendas add column if not exists sinal_resolvido_em timestamptz;

comment on column encomendas.chegou_em is 'Quando a peca chegou (aprovada). Conta o mes de carencia antes de arquivar.';
comment on column encomendas.entregue_em is 'Quando o cliente levou (virou venda).';
comment on column encomendas.arquivada_em is 'Quando saiu das telas. Nao apaga: o registro fica para consulta.';
comment on column encomendas.sinal_destino is 'Destino do sinal na resolucao: devolver_pix | credito | esperar | sem_sinal.';
