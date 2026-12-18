// SÓ LÊ. Vendas #20050 e #20051 lançadas no PIX — cliente não fez os pedidos.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

for (const num of [20050, 20051]) {
  const { data: v } = await s.from('vendas').select('*').eq('numero', num).maybeSingle()
  if (!v) { console.log(`#${num} não encontrada`); continue }
  const { data: c } = v.caixa_id ? await s.from('caixas').select('id, loja_id, status, aberto_em').eq('id', v.caixa_id).maybeSingle() : { data: null }
  const { data: pes } = v.pessoa_id ? await s.from('pessoas').select('nome, telefone').eq('id', v.pessoa_id).maybeSingle() : { data: null }
  const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario, total_item').eq('venda_id', v.id)
  const { data: pv } = await s.from('pagamentos_venda').select('valor, taxa, status, formas_pagamento(nome, tipo)').eq('venda_id', v.id)
  const { data: l } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, conta_id').eq('venda_id', v.id)
  console.log(`\n=== VENDA #${num} ===`)
  console.log(JSON.stringify({ id: v.id, total: v.total, status: v.status, criada: sp(v.created_at), caixa: v.caixa_id, loja: c?.loja_id, caixa_status: c?.status,
    caixa_aberto: sp(c?.aberto_em), cliente: pes?.nome ?? v.pessoa_id ?? '-', telefone: pes?.telefone ?? null, desconto: v.desconto, obs: v.observacoes }, null, 1))
  for (const i of it ?? []) {
    const { data: pr } = await s.from('produtos').select('nome').eq('id', i.produto_id).maybeSingle()
    console.log(`  item ${i.quantidade} x ${brl(i.preco_unitario)} = ${brl(i.total_item)} | ${pr?.nome ?? i.produto_id}`)
  }
  console.log('  pagamentos:', JSON.stringify((pv ?? []).map((p) => `${p.formas_pagamento?.nome} ${brl(p.valor)} ${p.status}`)))
  console.log('  lançamentos:', JSON.stringify((l ?? []).map((x) => `${x.tipo} ${x.status} ${brl(x.valor)} ${x.forma_pagamento ?? '-'} ${x.descricao} ${x.id}`)))
}

// movimentos do caixa ligados a essas vendas (ex: recebimento de fiado)
console.log('\n=== movimentos de caixa ligados a elas ===')
for (const num of [20050, 20051]) {
  const { data: v } = await s.from('vendas').select('id').eq('numero', num).maybeSingle()
  if (!v) continue
  const { data: l } = await s.from('lancamentos').select('id').eq('venda_id', v.id)
  for (const x of l ?? []) {
    const { data: m } = await s.from('movimentos_caixa').select('*').eq('lancamento_id', x.id)
    for (const mm of m ?? []) console.log(`  #${num} | ${sp(mm.created_at)} | ${mm.tipo} | ${mm.forma_pagamento} | R$ ${brl(mm.valor)} | ${mm.motivo} | ${mm.id}`)
  }
}
