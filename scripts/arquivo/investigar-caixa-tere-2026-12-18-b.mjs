// SÓ LÊ. Teresópolis 18/12: LEONARDO ROCHA (vendas 20005/20007 e a "Devolução" de 87,00) e
// os 2,00 de sobra na gaveta.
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
const CAIXA = '145aaed4-d671-44b3-a895-52b7c908fb1b'

for (const num of [20005, 20007]) {
  const { data: v } = await s.from('vendas').select('*').eq('numero', num).maybeSingle()
  if (!v) { console.log(`#${num} não encontrada`); continue }
  const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario, total_item').eq('venda_id', v.id)
  const { data: pv } = await s.from('pagamentos_venda').select('valor, taxa, status, formas_pagamento(nome, tipo)').eq('venda_id', v.id)
  const { data: l } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, conta_id, data_pagamento').eq('venda_id', v.id)
  console.log(`\n=== VENDA #${num} ===`)
  console.log(JSON.stringify({ id: v.id, total: v.total, status: v.status, criada: sp(v.created_at), pessoa: v.pessoa_id, caixa: v.caixa_id, desconto: v.desconto }, null, 1))
  for (const i of it ?? []) {
    const { data: pr } = await s.from('produtos').select('nome').eq('id', i.produto_id).maybeSingle()
    console.log(`  item ${i.quantidade} x ${brl(i.preco_unitario)} = ${brl(i.total_item)} | ${pr?.nome ?? i.produto_id}`)
  }
  console.log('  pagamentos:', JSON.stringify((pv ?? []).map((p) => `${p.formas_pagamento?.nome} (${p.formas_pagamento?.tipo}) R$ ${brl(p.valor)} ${p.status}`)))
  console.log('  lançamentos:', JSON.stringify((l ?? []).map((x) => `${x.tipo} ${x.status} R$ ${brl(x.valor)} ${x.forma_pagamento ?? '-'} ${x.descricao} ${x.id}`)))
}

console.log('\n=== devoluções do LEONARDO ROCHA ===')
const { data: dvs } = await s.from('devolucoes').select('*').gte('created_at', '2026-12-18T00:00:00-03:00').order('created_at')
for (const d of dvs ?? []) {
  if (!/20005|20007/.test(String(d.venda_id ?? ''))) {
    const { data: v } = d.venda_id ? await s.from('vendas').select('numero').eq('id', d.venda_id).maybeSingle() : { data: null }
    if (![20005, 20007].includes(Number(v?.numero))) continue
  }
  console.log(JSON.stringify({ id: d.id, venda_id: d.venda_id, valor: d.valor, status: d.status, criado: sp(d.created_at), tipo: d.tipo ?? d.forma_pagamento ?? null }))
}

console.log('\n=== lançamentos "Devolução — LEONARDO ROCHA" e vizinhos ===')
const { data: ls } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, pessoa_nome, conta_id, data_pagamento, devolucao_id, created_at')
  .gte('created_at', '2026-12-18T11:40:00-03:00').lte('created_at', '2026-12-18T12:10:00-03:00').order('created_at')
for (const l of ls ?? []) console.log(` ${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? '-'} | ${l.descricao} | conta ${String(l.conta_id ?? '-').slice(0,8)} | dev ${String(l.devolucao_id ?? '-').slice(0,8)}`)

console.log('\n=== movimentos PIX do caixa com valor 2,00 ou 87,00 (procurando os 2,00 de sobra) ===')
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
for (const m of movs ?? []) {
  const v = Number(m.valor)
  if (![2, 87].includes(v)) continue
  console.log(` ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(v)} | ${m.motivo} | lanc ${String(m.lancamento_id ?? '-').slice(0,8)}`)
}

console.log('\n=== vendas do caixa com total 2,00 ou 87,00 ===')
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at').eq('caixa_id', CAIXA).eq('status', 'concluida')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
for (const p of pags) {
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  const val = Number(p.valor)
  if ([2, 87].includes(val) || [2, 87].includes(Number(v?.total))) {
    console.log(` #${v?.numero} total R$ ${brl(v?.total)} | ${p.formas_pagamento?.nome} R$ ${brl(val)} ${p.status} | ${sp(v?.created_at)}`)
  }
}
