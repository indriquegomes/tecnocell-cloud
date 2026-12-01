-- 01/12/2026 — data_pagamento nunca mais entra como "dia puro".
--
-- O DEFEITO (existe desde o começo do app): vários caminhos gravavam
-- `data_pagamento = (now() at time zone 'America/Sao_Paulo')::date` — um DATE numa
-- coluna timestamptz. O Postgres converte DATE para MEIA-NOITE UTC, que em São Paulo
-- é 21h do DIA ANTERIOR. A conta dizia que o dinheiro saiu um dia antes de ter saído.
--
-- Consequências reais: em novembro/2026, 23 contas de devolução pagas estavam assim.
-- A do MIGUEL ANGEL PAIXAO BORGES (R$ 51,00) mostrava pago em 29/11 enquanto a
-- devolução era de 30/11 — Caixa e Financeiro liam dias diferentes e a conferência
-- com o grupo do Telegram nunca fechava. O mesmo defeito já tinha aparecido em
-- `receber_fiado_reais` (3.240 de 3.998 linhas em novembro) e foi consertado caso a
-- caso; agora a trava é uma só, no banco.
--
-- A REGRA: instante é instante. Quem quiser gravar um DIA usa as colunas de dia
-- (`data_competencia`, `data_vencimento`), que continuam aceitando meia-noite UTC
-- porque ali isso significa o próprio dia. `data_pagamento` é instante de verdade.
--
-- O QUE ESTE TRIGGER FAZ: se alguém mandar `data_pagamento` com hora 00:00:00, ela
-- vira 12:00 de São Paulo do MESMO dia. Nada mais é tocado — nem valor, nem status,
-- nem forma. Meia-noite continua DIA (o `formatDate` do app já resolve isso); o que
-- deixa de existir é o dia anterior inventado em quem converte para o fuso.
--
-- Aditivo e idempotente. Não altera tabela existente.

create or replace function public.lancamento_data_pagamento_meio_dia()
returns trigger
language plpgsql
as $function$
begin
  if new.data_pagamento is not null
     and (new.data_pagamento at time zone 'UTC')::time = time '00:00:00' then
    new.data_pagamento := ((new.data_pagamento at time zone 'UTC')::date
                           + time '12:00') at time zone 'America/Sao_Paulo';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_lancamento_data_pagamento_meio_dia on public.lancamentos;

create trigger trg_lancamento_data_pagamento_meio_dia
  before insert or update of data_pagamento on public.lancamentos
  for each row
  execute function public.lancamento_data_pagamento_meio_dia();
