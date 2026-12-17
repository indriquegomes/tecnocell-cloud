-- Taxa de "outras bandeiras" na máquina de cartão.
--
-- A TON (e as adquirentes em geral) cobram taxa diferente quando o cartão não é
-- Visa/Master: na TON, débito 2,98% e crédito 6,78% contra 2,39% e 4,99%/5,59%.
-- O cadastro guardava UMA taxa por parcela, então não havia onde dizer "outra
-- bandeira é mais caro". Estas duas colunas são a taxa única de outras bandeiras:
-- crédito é a mesma em qualquer parcelamento, conforme a tabela da operadora.
--
-- Nulo = máquina sem taxa de outras bandeiras cadastrada (usa a taxa normal).
alter table public.maquinas_cartao add column if not exists taxa_debito_outras numeric;
alter table public.maquinas_cartao add column if not exists taxa_credito_outras numeric;
