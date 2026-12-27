-- Lembrete por DIA DO MÊS (mensal), não só por dia da semana.
-- A meta é paga sempre no último dia do mês: dia_mes = 31 quer dizer "último dia"
-- (em fevereiro cai em 28/29). Quando dia_mes está preenchido, ele manda mais que dias[].
alter table lembretes add column if not exists dia_mes smallint check (dia_mes is null or dia_mes between 1 and 31);

-- Valor calculado na hora de mostrar o aviso (ex.: 'meta_do_mes' = prêmio de meta do mês,
-- vindo da mesma conta da tela Financeiro -> Comissão). O `valor` gravado continua nulo
-- para marcar como pago NÃO lançar pagamento por conta própria.
alter table lembretes add column if not exists valor_auto text;

comment on column lembretes.dia_mes is 'Dia do mes do lembrete (1-31). 31 = ultimo dia do mes. Quando preenchido, manda mais que dias[].';
comment on column lembretes.valor_auto is 'Valor calculado na hora de mostrar o aviso: meta_do_mes = premio de meta do mes.';
