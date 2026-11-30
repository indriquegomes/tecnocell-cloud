-- ============================================================================
-- VENDA PASSA A DEIXAR RASTRO NO HISTÓRICO DE ESTOQUE
-- Aplicado em 29/11/2026.
-- ============================================================================
--
-- O QUE MUDA
--   finalizar_venda ganha, logo depois de gravar os itens, uma linha em
--   movimentacoes_estoque por peça vendida (operacao 'saida', observação
--   "Venda #<numero>", com quantidade anterior e posterior).
--
-- POR QUE
--   A venda baixava a quantidade direto em estoque e não registrava movimento.
--   O histórico do produto ficava sem a saída mais importante, então:
--     * a conferencia por movimento nunca fechava e virava ajuste manual;
--     * venda feita direto do depósito de guarda não deixava documento nenhum;
--     * não dava para provar qual peça saiu em cada venda.
--   Em novembro/2026 isso apareceu em Teresópolis: 22 vendas (24 peças) saíram
--   do depósito ESTOQUE sem passar pela loja, e o histórico não mostrava nada.
--
-- O QUE NÃO MUDA
--   Valores, trava de soma dos pagamentos, baixa de estoque, IMEI, crédito de
--   cliente, fiado, lançamentos e devolução seguem byte a byte iguais - corpo
--   copiado da última migration (2026-11-04-custo-travado-na-venda.sql), com o
--   bloco novo inserido depois do insert de itens_venda.
--
-- REVERSÃO
--   Rodar de volta o corpo de 2026-11-04-custo-travado-na-venda.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.finalizar_venda(p_itens jsonb, p_pagamentos jsonb, p_pessoa_id text, p_desconto numeric, p_observacoes text, p_deposito_id text, p_series jsonb DEFAULT '[]'::jsonb, p_vendedor_id uuid DEFAULT NULL::uuid, p_vendedor_nome text DEFAULT NULL::text, p_credito_valor numeric DEFAULT 0, p_tipo_entrega text DEFAULT 'retirada'::text, p_endereco_entrega text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_subtotal           numeric := 0;
  v_total_produtos     numeric;
  v_total_taxas        numeric := 0;
  v_total              numeric;
  v_forma_pag_id       text;
  v_venda_id           uuid;
  v_venda_numero       integer;
  v_item               jsonb;
  v_pag                jsonb;
  v_estoque_id         uuid;
  v_qtd_disponivel     numeric;
  v_nova_qtd           numeric;
  v_pago_total         numeric := 0;
  v_fiado_total        numeric := 0;
  v_pessoa_nome        text;
  v_saldo_credito      numeric;
  v_loja_id            uuid;
  v_today              date;
  v_now                timestamptz;
  v_estoque_atualizado jsonb := '{}'::jsonb;
  v_soma_pagamentos    numeric := 0;
  v_permite_negativo   boolean;
begin
  v_today := (now() at time zone 'America/Sao_Paulo')::date;
  v_now   := now();

  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_subtotal := v_subtotal + (v_item->>'quantidade')::numeric * (v_item->>'preco_unitario')::numeric;
  end loop;

  v_total_produtos := greatest(0, v_subtotal - p_desconto);

  for v_pag in select * from jsonb_array_elements(p_pagamentos) loop
    v_total_taxas := v_total_taxas + (v_pag->>'taxa')::numeric;
  end loop;

  v_total := v_total_produtos + v_total_taxas;

  select coalesce(sum((pag->>'valor')::numeric), 0) into v_soma_pagamentos
  from jsonb_array_elements(p_pagamentos) as pag;

  if exists (select 1 from jsonb_array_elements(p_pagamentos) as pag
             where (pag->>'valor')::numeric < 0 or (pag->>'taxa')::numeric < 0) then
    raise exception 'Pagamento com valor ou taxa negativa não é permitido';
  end if;
  if coalesce(p_credito_valor, 0) < 0 then
    raise exception 'Crédito com valor negativo não é permitido';
  end if;

  if abs((v_soma_pagamentos + coalesce(p_credito_valor, 0)) - v_total_produtos) > 0.01 then
    raise exception 'Os pagamentos não fecham com a venda: pagamentos R$ % + crédito R$ % = R$ %, mas a venda é R$ %',
      round(v_soma_pagamentos, 2),
      round(coalesce(p_credito_valor, 0), 2),
      round(v_soma_pagamentos + coalesce(p_credito_valor, 0), 2),
      round(v_total_produtos, 2);
  end if;

  if jsonb_array_length(p_pagamentos) = 1 then
    v_forma_pag_id := p_pagamentos->0->>'forma_pagamento_id';
  end if;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    -- Item avulso (sem produto cadastrado): não tem estoque pra baixar
    if nullif(v_item->>'produto_id', '') is null then
      continue;
    end if;

    select id, quantidade into v_estoque_id, v_qtd_disponivel
    from estoque
    where deposito_id = p_deposito_id and produto_id = (v_item->>'produto_id')
    for update;

    if not found then
      raise exception 'Produto "%" não encontrado no estoque do depósito', v_item->>'nome';
    end if;
    select permite_estoque_negativo into v_permite_negativo from produtos where id = (v_item->>'produto_id');
    if not coalesce(v_permite_negativo, false) and v_qtd_disponivel < (v_item->>'quantidade')::numeric then
      raise exception 'Estoque insuficiente para "%" (disponível: %)', v_item->>'nome', v_qtd_disponivel;
    end if;

    v_nova_qtd := v_qtd_disponivel - (v_item->>'quantidade')::numeric;
    update estoque set quantidade = v_nova_qtd, updated_at = v_now where id = v_estoque_id;
    v_estoque_atualizado := v_estoque_atualizado || jsonb_build_object(v_item->>'produto_id', v_nova_qtd);
  end loop;

  v_venda_numero := nextval('venda_numero_seq');

  insert into vendas (numero, total, desconto, forma_pagamento_id, pessoa_id, observacoes, status, deposito_id, vendedor_id, vendedor_nome, tipo_entrega, endereco_entrega)
  values (v_venda_numero, v_total, p_desconto, v_forma_pag_id, p_pessoa_id, nullif(p_observacoes, ''), 'concluida', p_deposito_id, p_vendedor_id, p_vendedor_nome, coalesce(p_tipo_entrega, 'retirada'), nullif(p_endereco_entrega, ''))
  returning id into v_venda_id;

  -- custo_unitario: CUSTO TRAVADO NA VENDA. O CMV passa a ler este valor, e nao
  -- mais o preco_custo atual do cadastro — assim ajustar custo hoje nao reescreve
  -- o resultado de mes ja fechado.
  insert into itens_venda (venda_id, produto_id, nome, quantidade, preco_unitario, desconto_item, total_item, custo_unitario)
  select v_venda_id,
         nullif(item->>'produto_id', ''),
         case when nullif(item->>'produto_id', '') is null then nullif(item->>'nome', '') else null end,
         (item->>'quantidade')::numeric, (item->>'preco_unitario')::numeric,
         0, (item->>'quantidade')::numeric * (item->>'preco_unitario')::numeric,
         coalesce((select p.preco_custo from produtos p where p.id = nullif(item->>'produto_id', '')), 0)
  from jsonb_array_elements(p_itens) as item;

  -- HISTÓRICO DE ESTOQUE NA VENDA (29/11/2026).
  --
  -- A venda baixava a quantidade direto em estoque e não deixava linha em
  -- movimentacoes_estoque: o histórico do produto ficava sem o maior movimento de
  -- todos, a saída por venda. Na prática a conferencia por movimento nunca fechava
  -- e virava ajuste manual ("corrigido através da conferencia"), e não havia como
  -- provar de onde saiu a peça vendida - nem simplesmente qual peça saiu.
  --
  -- quantidade, qtd_anterior e qtd_nova são INTEGER nesta tabela (o estoque é
  -- numérico), então a quantidade vai arredondada: peça não se vende em fração.
  insert into movimentacoes_estoque
    (produto_id, deposito_id, operacao, quantidade, qtd_anterior, qtd_nova, observacao, criado_por)
  select i.produto_id, p_deposito_id, 'saida',
         round(i.qtd)::integer,
         round(coalesce(e.quantidade, 0) + i.qtd)::integer,
         round(coalesce(e.quantidade, 0))::integer,
         'Venda #' || v_venda_numero,
         p_vendedor_id::text
  from (
    select nullif(item->>'produto_id', '') as produto_id, (item->>'quantidade')::numeric as qtd
    from jsonb_array_elements(p_itens) as item
  ) i
  left join estoque e on e.deposito_id = p_deposito_id and e.produto_id = i.produto_id
  where i.produto_id is not null;


  select loja_id into v_loja_id from depositos where id = p_deposito_id;

  if p_credito_valor > 0 and p_pessoa_id is not null then
    perform 1 from pessoas where id = p_pessoa_id for update;
    select coalesce(sum(case when tipo in ('uso', 'estorno') then -valor else valor end), 0) into v_saldo_credito
    from creditos_clientes where pessoa_id = p_pessoa_id and loja_id = v_loja_id;
    if v_saldo_credito < p_credito_valor then
      raise exception 'Saldo de crédito insuficiente nesta loja (disponível: %)', v_saldo_credito;
    end if;
    select nome into v_pessoa_nome from pessoas where id = p_pessoa_id;
    insert into creditos_clientes (pessoa_id, pessoa_nome, valor, tipo, descricao, venda_id, loja_id)
    values (p_pessoa_id, v_pessoa_nome, p_credito_valor, 'uso', 'Usado na venda #' || v_venda_numero, v_venda_id::text, v_loja_id);

    insert into pagamentos_venda (venda_id, forma_pagamento_id, valor, taxa, maquina, parcelas, status)
    values (v_venda_id, 'FP_VALE', p_credito_valor, 0, null, 1, 'vale');
  end if;

  if jsonb_array_length(coalesce(p_series, '[]'::jsonb)) > 0 then
    for v_item in select * from jsonb_array_elements(p_series) loop
      update numeros_serie
      set status = 'vendido', venda_id = v_venda_id::text, updated_at = v_now
      where produto_id = (v_item->>'produto_id')
        and serie = (v_item->>'serie')
        and deposito_id = p_deposito_id
        and status = 'em_estoque';
      if not found then
        raise exception 'IMEI % indisponível no estoque deste depósito', v_item->>'serie';
      end if;
    end loop;
  end if;

  insert into pagamentos_venda (venda_id, forma_pagamento_id, valor, taxa, maquina, parcelas, status)
  select v_venda_id, pag->>'forma_pagamento_id', (pag->>'valor')::numeric, (pag->>'taxa')::numeric,
         nullif(pag->>'maquina', ''), (pag->>'parcelas')::int, pag->>'status'
  from jsonb_array_elements(p_pagamentos) as pag;

  select
    coalesce(sum(case when pag->>'status' = 'pago' then (pag->>'valor')::numeric + (pag->>'taxa')::numeric else 0 end), 0),
    coalesce(sum(case when pag->>'status' = 'pendente' then (pag->>'valor')::numeric else 0 end), 0)
  into v_pago_total, v_fiado_total
  from jsonb_array_elements(p_pagamentos) as pag;

  if v_pago_total > 0 then
    insert into lancamentos (descricao, valor, tipo, data_competencia, data_vencimento, status, data_pagamento, valor_pago, categoria, subcategoria, loja_id, updated_at, venda_id)
    values ('Venda #' || v_venda_numero, v_pago_total, 'receber', v_today, v_today, 'pago', v_today, v_pago_total, 'Vendas', 'Loja', v_loja_id, v_now, v_venda_id);
  end if;

  if v_fiado_total > 0 then
    if p_pessoa_id is not null then
      select nome into v_pessoa_nome from pessoas where id = p_pessoa_id;
    end if;
    insert into lancamentos (descricao, valor, tipo, data_competencia, data_vencimento, status, pessoa_id, pessoa_nome, categoria, loja_id, updated_at, venda_id)
    values ('A Receber — Fiado #' || v_venda_numero, v_fiado_total, 'receber', v_today, v_today, 'pendente', p_pessoa_id, v_pessoa_nome, 'Fiado (a receber)', v_loja_id, v_now, v_venda_id);
  end if;

  return jsonb_build_object(
    'venda_id', v_venda_id, 'venda_numero', v_venda_numero,
    'total', v_total, 'estoque_atualizado', v_estoque_atualizado
  );
end;
$function$;
