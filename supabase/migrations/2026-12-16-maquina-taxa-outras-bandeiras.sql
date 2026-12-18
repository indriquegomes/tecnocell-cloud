-- Taxas por bandeira e taxa do PIX na maquininha.
--
-- A adquirente cobra taxa diferente quando o cartão NÃO é Visa/Master (na Ton/Stone
-- de Petrópolis: débito 2,98% e crédito de 5,15% a 30,87%, contra 1,69% e 3,86% a
-- 28,58%), e cobra taxa também no PIX passado na maquininha (0,49% na Ton; zero nos
-- primeiros 30 dias). O cadastro guardava uma tabela só por parcela, então não havia
-- onde dizer nem a bandeira nem o PIX da máquina.
--
-- Nulo = a máquina não tem essa taxa cadastrada e vale a taxa normal (nada muda no
-- PDV). `taxas_credito_outras` é tabela por parcela, igual a `taxas_credito`.
alter table public.maquinas_cartao add column if not exists taxa_debito_outras numeric;
alter table public.maquinas_cartao add column if not exists taxas_credito_outras numeric[];
alter table public.maquinas_cartao add column if not exists taxa_pix numeric;

-- ---------------------------------------------------------------------------
-- Valores das duas máquinas (tabela oficial enviada pelo dono em 18/12/2026).
-- Visa e Mastercard têm a mesma taxa; Elo e Amex têm a mesma taxa entre si.
-- ---------------------------------------------------------------------------

-- Ton Petrópolis (Stone Pagamentos, conta 745262931).
-- Pix na maquininha 0,49% (zero nos primeiros 30 dias, com chave Pix cadastrada).
update public.maquinas_cartao set
  taxa_debito = 1.69,
  max_parcelas = 21,
  taxas_credito = array[3.86, 9.86, 11.24, 12.59, 13.92, 15.22, 16.50, 17.76, 18.99, 20.19, 20.39, 21.39, 22.53, 23.65, 23.95, 25.45, 26.08, 27.08, 27.58, 28.08, 28.58],
  taxa_debito_outras = 2.98,
  taxas_credito_outras = array[5.15, 11.30, 12.68, 14.03, 15.36, 16.66, 17.94, 19.20, 20.43, 21.78, 22.64, 23.68, 24.82, 25.94, 26.24, 27.74, 28.37, 29.37, 29.87, 30.37, 30.87],
  taxa_pix = 0.49
where nome = 'Ton Petrópolis';

-- PagBank Teresópolis (conta 87763643-1). Pix sem taxa.
update public.maquinas_cartao set
  taxa_debito = 2.39,
  max_parcelas = 18,
  taxas_credito = array[4.99, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59],
  taxa_debito_outras = 2.98,
  taxas_credito_outras = array[6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78],
  taxa_pix = 0
where nome = 'PagBank Teresópolis';

-- Forma "PIX na maquininha" de Petrópolis: o PIX passado na Ton cai na conta da
-- Stone (745262931), não na chave da loja (PagBank). Idempotente pelo nome + loja.
insert into public.formas_pagamento (id, nome, tipo, ativo, loja_id, maquina_id, prazo_recebimento, conta_destino_id)
select 'FP_PIX_MAQ_PET', 'PIX na maquininha', 'pix', true,
       'e41aa9ea-820d-44d2-a04a-2e4efc8b0946',
       (select id from public.maquinas_cartao where nome = 'Ton Petrópolis'),
       'a_vista',
       'bf56901a-9585-430f-a273-3a4918040128'
where not exists (
  select 1 from public.formas_pagamento
  where nome = 'PIX na maquininha' and loja_id = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
);
