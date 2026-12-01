-- 01/12/2026 — a conta de devolução nasce PAGA no dia certo.
--
-- BUG SISTÊMICO: `registrar_devolucao` gravava `data_pagamento = v_today`, que é um
-- DATE, numa coluna `timestamptz`. O Postgres converte para meia-noite UTC e, em São
-- Paulo, isso é 21h do DIA ANTERIOR. A conta "Devolução — X" nascia dizendo que o
-- dinheiro saiu um dia antes de ter saído.
--
-- Consequência real (novembro/2026): a conta da devolução do MIGUEL ANGEL PAIXAO BORGES
-- (venda de 28/11, devolução registrada em 30/11) aparecia paga em 29/11 — o Caixa lia
-- a devolução em 30/11 e o Financeiro lia o PIX em 29/11, e os dois números nunca
-- fechavam. Em novembro, 15 das 68 contas de devolução pagas estavam assim.
--
-- Única mudança no corpo: `data_pagamento` passa a receber `v_now` (timestamptz, o
-- instante em que a devolução foi registrada) nas DUAS linhas de insert. Os campos de
-- DIA (`data_competencia`, `data_vencimento`) continuam com `v_today`: dia é dia, e
-- ali meia-noite UTC significa o próprio dia.
--
-- Corpo idêntico ao da 2026-11-30-estorno-sai-do-pagbank.sql fora essas duas linhas.
-- Depois de colar no SQL Editor: rodar scripts/consertar-data-pagamento-devolucao.mjs
-- para acertar as linhas que já nasceram erradas.

-- ============================================================================
-- VENDA PASSA A DEIXAR RASTRO EM movimentacoes_estoque (ver migration 2026-11-29)
-- Este arquivo: reembolso em PIX da devolucao sai SEMPRE do banco da loja.
-- Reversao: rodar de volta 2026-11-22-devolucao-exige-forma-de-reembolso.sql.
-- ============================================================================

-- ============================================================================
-- ESTORNO DE DEVOLUCAO SAI DO PAGBANK
-- Aplicado em 30/11/2026, regra do dono:
--   "nem toda venda paga em pix entra no pagbank, porem todo estorno apos o dia
--    da compra sempre vai ser pago com o dinheiro do pagbank, pq fica uma
--    reserva la justamente pra isso"
--
-- O QUE MUDA
--   O reembolso em PIX da devolucao deixa de usar a conta por onde o PIX DA VENDA
--   entrou (conta_pix_da_venda) e passa a usar SEMPRE o banco ativo da loja.
--   Motivo: a venda em PIX pode ter caido em conta que nao e o PagBank (chave
--   pessoal, outra conta), mas o estorno e sempre pago da reserva do PagBank.
--   Antes, quando a conta da venda nao resolvia, o reembolso nascia SEM conta e o
--   PagBank ficava com saldo acima do extrato.
--
-- O QUE NAO MUDA
--   Reembolso em dinheiro (mesmo dia), cartao e vale-credito; abatimento de fiado;
--   estoque; credito do cliente; travas de valor. Corpo copiado de
--   2026-11-22-devolucao-exige-forma-de-reembolso.sql, so a conta do PIX trocou.
-- ============================================================================

-- Banco ativo da loja da venda: e dele que sai o estorno em PIX.
create or replace function public.conta_estorno_da_loja(p_venda uuid)
returns uuid
language plpgsql
set search_path to ''
as $helper$
declare v_loja uuid; v_conta uuid; v_qtd int;
begin
  select d.loja_id into v_loja
  from public.vendas v join public.depositos d on d.id = v.deposito_id
  where v.id = p_venda;

  -- min() nao existe para uuid: conta as linhas e pega o id com limit 1.
  select count(*) into v_qtd
  from public.contas c
  where c.ativa is true and c.tipo = 'banco'
    and (v_loja is null or c.loja_id = v_loja);

  if v_qtd = 1 then
    select c.id into v_conta from public.contas c
    where c.ativa is true and c.tipo = 'banco'
      and (v_loja is null or c.loja_id = v_loja)
    limit 1;
    return v_conta;
  end if;

  -- Loja sem banco proprio: cai no unico banco ativo do sistema (a conta e UMA).
  select count(*) into v_qtd from public.contas c where c.ativa is true and c.tipo = 'banco';
  if v_qtd = 1 then
    select c.id into v_conta from public.contas c where c.ativa is true and c.tipo = 'banco' limit 1;
    return v_conta;
  end if;

  raise exception 'Nao ha banco ativo unico para pagar o estorno em PIX. Cadastre/ative a conta PagBank da loja.';
end;
$helper$;

CREATE OR REPLACE FUNCTION public.registrar_devolucao(p_venda_id uuid, p_deposito_id text, p_pessoa_id text, p_pessoa_nome text, p_vendedor_nome text, p_motivo text, p_tipo_credito text, p_itens jsonb, p_lancamento_pendente boolean, p_series jsonb DEFAULT '[]'::jsonb, p_reembolsos jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_devolucao_id   uuid := gen_random_uuid();
  v_venda_status   text;
  v_valor_total    numeric := 0;
  v_item           jsonb;
  v_s              jsonb;
  v_deposito       text;
  v_loja_id        uuid;
  v_estoque_id     uuid;
  v_reaproveitavel boolean;
  v_today          date := (now() at time zone 'America/Sao_Paulo')::date;
  v_now            timestamptz := now();
  v_fiado_lanc_id  text;
  v_fiado_restante numeric;
  v_abate_fiado    numeric := 0;
  v_reembolso      numeric := 0;
  v_vendido        numeric;
  v_ja_devolvido   numeric;
  v_r              jsonb;
  v_soma_reemb     numeric := 0;
  v_reemb_dinheiro numeric := 0;
  v_tipo_r         text;
  v_valor_r        numeric;
  v_conta_r        uuid;
  v_caixa_id       uuid;
  v_registro       jsonb;
begin
  -- Venda CANCELADA não devolve item: o cancelamento já devolveu o estoque e
  -- estornou o dinheiro. Deixar devolver de novo duplicava a entrada no estoque e
  -- gerava reembolso em cima de venda cancelada (achado dos testes de 27/10).
  select status into v_venda_status from vendas where id = p_venda_id for update;
  if v_venda_status is null then
    raise exception 'Venda não encontrada.';
  end if;
  if v_venda_status = 'cancelada' then
    raise exception 'Esta venda está cancelada — o cancelamento já devolveu o estoque. Não dá para registrar devolução de venda cancelada.';
  end if;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item->>'quantidade')::numeric <= 0 then
      raise exception 'Quantidade de devolução inválida para "%": %',
        coalesce(v_item->>'nome', v_item->>'produto_id'), v_item->>'quantidade';
    end if;

    select coalesce(sum(quantidade), 0) into v_vendido
    from itens_venda
    where venda_id = p_venda_id and produto_id = (v_item->>'produto_id');

    select coalesce(sum(idv.quantidade), 0) into v_ja_devolvido
    from itens_devolucao idv
    join devolucoes d on d.id = idv.devolucao_id
    where d.venda_id = p_venda_id and idv.produto_id = (v_item->>'produto_id');

    if v_ja_devolvido + (v_item->>'quantidade')::numeric > v_vendido + 0.001 then
      raise exception 'Não dá para devolver % de "%": foram vendidas % e já devolvidas % (restam %).',
        (v_item->>'quantidade')::numeric,
        coalesce(v_item->>'nome', v_item->>'produto_id'),
        v_vendido, v_ja_devolvido, greatest(v_vendido - v_ja_devolvido, 0);
    end if;
  end loop;

  -- ═══ VALOR REAL — nunca confia no total_item/preco_unitario do chamador ═══
  select coalesce(sum(round(coalesce(iv.preco_medio, 0) * (item->>'quantidade')::numeric, 2)), 0)
  into v_valor_total
  from jsonb_array_elements(p_itens) as item
  left join lateral (
    select sum(total_item) / nullif(sum(quantidade), 0) * coalesce((select greatest(0, 1 - coalesce(v.desconto,0) / nullif((select sum(x.total_item) from public.itens_venda x where x.venda_id = p_venda_id),0)) from public.vendas v where v.id = p_venda_id),1) as preco_medio
    from itens_venda
    where venda_id = p_venda_id and produto_id = item->>'produto_id'
  ) iv on true;

  v_deposito := p_deposito_id;
  if v_deposito is null then
    select id into v_deposito from depositos order by nome limit 1;
  end if;
  if v_deposito is null then
    raise exception 'Nenhum depósito cadastrado para retornar o estoque.';
  end if;
  select loja_id into v_loja_id from depositos where id = v_deposito;

  insert into devolucoes (id, venda_id, deposito_id, pessoa_nome, vendedor_nome, motivo, valor_total, tipo_credito, status)
  values (v_devolucao_id, p_venda_id, v_deposito, coalesce(p_pessoa_nome, 'Cliente Final'),
          p_vendedor_nome, nullif(p_motivo, ''), v_valor_total, p_tipo_credito, 'concluida');

  insert into itens_devolucao (devolucao_id, produto_id, nome, quantidade, preco_unitario, total_item, status_produto)
  select v_devolucao_id, item->>'produto_id', item->>'nome', (item->>'quantidade')::numeric,
         round(coalesce(iv.preco_medio, 0), 2),
         round(coalesce(iv.preco_medio, 0) * (item->>'quantidade')::numeric, 2),
         coalesce(item->>'status_produto', 'ok')
  from jsonb_array_elements(p_itens) as item
  left join lateral (
    select sum(total_item) / nullif(sum(quantidade), 0) * coalesce((select greatest(0, 1 - coalesce(v.desconto,0) / nullif((select sum(x.total_item) from public.itens_venda x where x.venda_id = p_venda_id),0)) from public.vendas v where v.id = p_venda_id),1) as preco_medio
    from itens_venda
    where venda_id = p_venda_id and produto_id = item->>'produto_id'
  ) iv on true;

  -- retorno ao estoque — só 'ok' volta ao vendável
  for v_item in select * from jsonb_array_elements(p_itens) loop
    if exists (select 1 from jsonb_array_elements(p_series) s where s->>'produto_id' = v_item->>'produto_id') then
      continue;
    end if;
    if coalesce(v_item->>'status_produto', 'ok') <> 'ok' then
      continue;
    end if;
    select id into v_estoque_id from estoque
    where produto_id = (v_item->>'produto_id') and deposito_id = v_deposito
    for update;
    if found then
      update estoque set quantidade = quantidade + (v_item->>'quantidade')::numeric, updated_at = v_now where id = v_estoque_id;
    else
      insert into estoque (produto_id, deposito_id, quantidade)
      values (v_item->>'produto_id', v_deposito, (v_item->>'quantidade')::numeric);
    end if;
  end loop;

  for v_s in select * from jsonb_array_elements(p_series) loop
    v_reaproveitavel := (coalesce(v_s->>'status_produto', 'ok') = 'ok');
    update numeros_serie
      set status     = case when v_reaproveitavel then 'em_estoque' else 'defeito' end,
          venda_id   = null,
          deposito_id = v_deposito,
          updated_at = v_now
    where produto_id = (v_s->>'produto_id') and serie = (v_s->>'serie')
      and venda_id = p_venda_id::text and status = 'vendido';
    if not found then
      raise exception 'IMEI % não consta como vendido nesta venda', v_s->>'serie';
    end if;
    if v_reaproveitavel then
      select id into v_estoque_id from estoque
      where produto_id = (v_s->>'produto_id') and deposito_id = v_deposito
      for update;
      if found then
        update estoque set quantidade = quantidade + 1, updated_at = v_now where id = v_estoque_id;
      else
        insert into estoque (produto_id, deposito_id, quantidade) values (v_s->>'produto_id', v_deposito, 1);
      end if;
    end if;
  end loop;

  -- FOR UPDATE: trava a linha do fiado — sem isso, recebimento e devolução
  -- concorrentes liam o mesmo valor_pago e o cliente podia pagar e perder.
  select id, (valor - coalesce(valor_pago, 0))
  into v_fiado_lanc_id, v_fiado_restante
  from lancamentos
  where venda_id = p_venda_id and status = 'pendente' and tipo = 'receber'
  order by created_at limit 1
  for update;

  v_fiado_restante := coalesce(v_fiado_restante, 0);
  v_abate_fiado    := least(v_valor_total, greatest(v_fiado_restante, 0));
  v_reembolso      := v_valor_total - v_abate_fiado;

  -- REEMBOLSO SEM FORMA DE PAGAMENTO (trava de 22/11/2026): se sobra valor para
  -- devolver, o registro PRECISA dizer por onde o dinheiro saiu. Com
  -- 'sem_reembolso'/'cancelamento_fiado' o RPC não criava lançamento nenhum e a
  -- devolução fechava como se nada tivesse saído — foi assim que R$ 4,7 mil pagos
  -- por PIX em novembro/2026 ficaram fora do Financeiro.
  if v_reembolso > 0.005
     and p_tipo_credito in ('sem_reembolso', 'cancelamento_fiado')
     and (p_reembolsos is null or jsonb_array_length(p_reembolsos) = 0) then
    raise exception 'Esta devolução tem R$ % para devolver ao cliente, mas não diz por onde. Escolha PIX, dinheiro, cartão ou vale-crédito.', round(v_reembolso, 2);
  end if;

  if v_abate_fiado > 0.005 and v_fiado_lanc_id is not null then
    if v_fiado_restante - v_abate_fiado <= 0.01 then
      update lancamentos set status = 'cancelado', updated_at = v_now where id = v_fiado_lanc_id;
    else
      update lancamentos set valor = round(valor - v_abate_fiado, 2), updated_at = v_now where id = v_fiado_lanc_id;
    end if;
  end if;

  -- A entrada é contabilizada por pagamentos_venda. Só o reembolso recebe conta_id.
  if v_reembolso > 0.005 and p_tipo_credito = 'pix' and
      (p_reembolsos is null or jsonb_array_length(p_reembolsos) = 0) then
    p_reembolsos := jsonb_build_array(jsonb_build_object('tipo','pix','valor',v_reembolso,
      'conta_id',public.conta_estorno_da_loja(p_venda_id)));
  end if;

  v_registro := '[]'::jsonb;
  if v_reembolso > 0.005 then
    -- ═══ MODO MISTO: várias formas de reembolso numa devolução só ═══
    if p_reembolsos is not null and jsonb_array_length(p_reembolsos) > 0 then
      select coalesce(sum((r->>'valor')::numeric), 0) into v_soma_reemb
      from jsonb_array_elements(p_reembolsos) as r;

      if exists (select 1 from jsonb_array_elements(p_reembolsos) as r where (r->>'valor')::numeric < 0) then
        raise exception 'Reembolso com valor negativo não é permitido';
      end if;

      if not exists (
        select 1 from jsonb_array_elements(p_reembolsos) as r
        where (r->>'valor')::numeric > 0.005
          and coalesce(r->>'tipo','') not in ('sem_reembolso', 'cancelamento_fiado')
      ) then
        raise exception 'Reembolso de R$ % sem forma de pagamento: escolha PIX, dinheiro, cartão ou vale-crédito.', round(v_reembolso, 2);
      end if;

      if abs(v_soma_reemb - v_reembolso) > 0.01 then
        raise exception 'As formas de reembolso não fecham: somaram R$ %, mas o reembolso é R$ %',
          round(v_soma_reemb, 2), round(v_reembolso, 2);
      end if;

      for v_r in select * from jsonb_array_elements(p_reembolsos) loop
        v_tipo_r  := v_r->>'tipo';
        v_valor_r := (v_r->>'valor')::numeric;
        v_conta_r := nullif(v_r->>'conta_id', '')::uuid;
        -- Estorno em PIX sai SEMPRE do banco da loja, mesmo que a tela tenha mandado
        -- outra conta: a reserva do PagBank é que paga devolução de outro dia.
        if v_tipo_r = 'pix' then
          v_conta_r := public.conta_estorno_da_loja(p_venda_id);
        end if;
        if v_conta_r is not null and not exists(select 1 from public.contas where id=v_conta_r and ativa is true) then
          raise exception 'Conta de reembolso inexistente ou inativa.';
        end if;
        if v_valor_r <= 0.005 then continue; end if;
        v_registro := v_registro || jsonb_build_array(jsonb_build_object(
          'tipo',v_tipo_r,'valor',v_valor_r,'conta_id',v_conta_r));

        if v_tipo_r = 'credito_conta' then
          if p_pessoa_id is not null then
            insert into creditos_clientes (pessoa_id, pessoa_nome, valor, tipo, descricao, devolucao_id, loja_id)
            values (p_pessoa_id, coalesce(p_pessoa_nome, 'Cliente'), v_valor_r, 'credito', 'Devolução de compra', v_devolucao_id, v_loja_id);
          end if;
        elsif v_tipo_r = 'dinheiro' then
          -- dinheiro sai da GAVETA (movimento de caixa, registrado na action)
          v_reemb_dinheiro := v_reemb_dinheiro + v_valor_r;
        elsif v_tipo_r not in ('sem_reembolso', 'cancelamento_fiado') then
          insert into lancamentos (descricao, valor, tipo, data_competencia, data_vencimento, status, data_pagamento, forma_pagamento, pessoa_nome, conta_id, loja_id, updated_at, devolucao_id)
          values ('Devolução — ' || coalesce(p_pessoa_nome, 'Cliente'), v_valor_r, 'pagar', v_today, v_today, 'pago', v_now, v_tipo_r, p_pessoa_nome, v_conta_r, v_loja_id, v_now, v_devolucao_id);
        end if;
      end loop;

    -- ═══ MODO ANTIGO: uma forma só (segue idêntico) ═══
    else
      if p_tipo_credito = 'credito_conta' then
        if p_pessoa_id is not null then
          insert into creditos_clientes (pessoa_id, pessoa_nome, valor, tipo, descricao, devolucao_id, loja_id)
          values (p_pessoa_id, coalesce(p_pessoa_nome, 'Cliente'), v_reembolso, 'credito', 'Devolução de compra', v_devolucao_id, v_loja_id);
        end if;
      elsif p_tipo_credito = 'dinheiro' then
        v_reemb_dinheiro := v_reembolso;
      elsif p_tipo_credito not in ('sem_reembolso', 'cancelamento_fiado') then
        insert into lancamentos (descricao, valor, tipo, data_competencia, data_vencimento, status, data_pagamento, forma_pagamento, pessoa_nome, loja_id, updated_at, devolucao_id)
        values ('Devolução — ' || coalesce(p_pessoa_nome, 'Cliente'), v_reembolso, 'pagar', v_today, v_today, 'pago', v_now, p_tipo_credito, p_pessoa_nome, v_loja_id, v_now, v_devolucao_id);
      end if;
    end if;
  end if;

  select id into v_caixa_id from public.caixas
    where loja_id=v_loja_id and status='aberto' order by aberto_em desc limit 1 for share;
  if v_reembolso > 0.005 and jsonb_array_length(v_registro)=0 then
    v_registro := jsonb_build_array(jsonb_build_object('tipo',p_tipo_credito,'valor',v_reembolso));
  end if;
  update public.devolucoes set caixa_id=v_caixa_id,abate_fiado=v_abate_fiado,reembolsos=v_registro
    where id=v_devolucao_id;

  return jsonb_build_object(
    'devolucao_id', v_devolucao_id,
    'abate_fiado', v_abate_fiado,
    'reembolso', v_reembolso,
    'reembolso_dinheiro', v_reemb_dinheiro
  );
end;
$function$
