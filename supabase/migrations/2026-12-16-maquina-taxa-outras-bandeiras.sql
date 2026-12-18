-- Taxas por bandeira na máquina de cartão.
--
-- A adquirente cobra taxa diferente quando o cartão NÃO é Visa/Master (na Ton/Stone
-- de Petrópolis: débito 2,98% e crédito de 5,15% a 30,87%, contra 1,69% e 3,86% a
-- 28,58%). O cadastro guardava uma tabela só por parcela, então não havia onde dizer
-- a bandeira.
--
-- Nulo = a máquina não tem essa taxa cadastrada e vale a taxa normal (nada muda no
-- PDV). `taxas_credito_outras` é tabela por parcela, igual a `taxas_credito` — e é
-- `jsonb` pelo mesmo motivo que a outra é: a coluna original nasceu jsonb.
--
-- O PIX passado na maquininha ficou FORA de propósito (decisão do dono em 18/12):
-- não há venda nessa opção, e forma a mais no PDV só confunde o balcão.
alter table public.maquinas_cartao add column if not exists taxa_debito_outras numeric;
alter table public.maquinas_cartao add column if not exists taxas_credito_outras jsonb;

-- ---------------------------------------------------------------------------
-- Valores das duas máquinas (tabela oficial enviada pelo dono em 18/12/2026).
-- Visa e Mastercard têm a mesma taxa; Elo e Amex têm a mesma taxa entre si.
-- ---------------------------------------------------------------------------

-- Ton Petrópolis (Stone Pagamentos, conta 745262931).
update public.maquinas_cartao set
  taxa_debito = 1.69,
  max_parcelas = 21,
  taxas_credito = '[3.86, 9.86, 11.24, 12.59, 13.92, 15.22, 16.50, 17.76, 18.99, 20.19, 20.39, 21.39, 22.53, 23.65, 23.95, 25.45, 26.08, 27.08, 27.58, 28.08, 28.58]'::jsonb,
  taxa_debito_outras = 2.98,
  taxas_credito_outras = '[5.15, 11.30, 12.68, 14.03, 15.36, 16.66, 17.94, 19.20, 20.43, 21.78, 22.64, 23.68, 24.82, 25.94, 26.24, 27.74, 28.37, 29.37, 29.87, 30.37, 30.87]'::jsonb
where nome = 'Ton Petrópolis';

-- PagBank Teresópolis (conta 87763643-1).
update public.maquinas_cartao set
  taxa_debito = 2.39,
  max_parcelas = 18,
  taxas_credito = '[4.99, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59, 5.59]'::jsonb,
  taxa_debito_outras = 2.98,
  taxas_credito_outras = '[6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78, 6.78]'::jsonb
where nome = 'PagBank Teresópolis';
