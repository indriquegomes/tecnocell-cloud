// SÓ LÊ. Venda #20024 no crédito loja que não aparece no F9 — cliente EDUARDO DOS SANTOS GONÇALVES.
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

const { data: v } = await s.from('vendas').select('*').eq('numero', 20024).maybeSingle()
if (!v) { console.log('venda 20024 não encontrada'); process.exit(0) }
console.log('=== VENDA #20024 ===')
console.log(JSON.stringify({ id: v.id, numero: v.numero, total: v.total, status: v.status, caixa_id: v.caixa_id, pessoa_id: v.pessoa_id,
  created_at: sp(v.created_at), forma_pagamento_id: v.forma_pagamento_id, deposito_id: v.deposito_id, observacoes: v.observacoes }, null, 1))

const { data: c } = v.caixa_id ? await s.from('caixas').select('id, loja_id, status, aberto_em').eq('id', v.caixa_id).maybeSingle() : { data: null }
console.log('caixa da venda:', JSON.stringify(c))
const { data: pes } = v.pessoa_id ? await s.from('pessoas').select('id, nome, telefone, ativo').eq('id', v.pessoa_id).maybeSingle() : { data: null }
console.log('cliente da venda:', JSON.stringify(pes))

const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario, total_item').eq('venda_id', v.id)
for (const i of it ?? []) {
  const { data: pr } = await s.from('produtos').select('nome').eq('id', i.produto_id).maybeSingle()
  console.log(`  item ${i.quantidade} x ${brl(i.preco_unitario)} = ${brl(i.total_item)} | ${pr?.nome ?? i.produto_id}`)
}
const { data: pv } = await s.from('pagamentos_venda').select('forma_pagamento_id, valor, taxa, status, formas_pagamento(nome, tipo)').eq('venda_id', v.id)
console.log('  pagamentos:', JSON.stringify((pv ?? []).map((p) => `${p.formas_pagamento?.nome} (${p.formas_pagamento?.tipo}) R$ ${brl(p.valor)} ${p.status}`)))

const { data: lanc } = await s.from('lancamentos').select('*').eq('venda_id', v.id)
console.log('\n=== LANÇAMENTOS DA VENDA ===')
for (const l of lanc ?? []) {
  console.log(JSON.stringify({ id: l.id, tipo: l.tipo, status: l.status, valor: l.valor, valor_pago: l.valor_pago, descricao: l.descricao,
    categoria: l.categoria, pessoa_id: l.pessoa_id, pessoa_nome: l.pessoa_nome, loja_id: l.loja_id, venda_id: l.venda_id,
    data_vencimento: l.data_vencimento, data_pagamento: l.data_pagamento, forma_pagamento: l.forma_pagamento, created_at: sp(l.created_at) }, null, 1))
}

console.log('\n=== TODOS OS FIADOS EM ABERTO DO EDUARDO DOS SANTOS GONÇALVES ===')
const { data: p2 } = await s.from('pessoas').select('id, nome').ilike('nome', '%EDUARDO DOS SANTOS GONCALVES%').limit(5)
const { data: p3 } = await s.from('pessoas').select('id, nome').ilike('nome', '%EDUARDO DOS SANTOS GONÇALVES%').limit(5)
console.log('cadastros:', JSON.stringify([...(p2 ?? []), ...(p3 ?? [])]))
for (const x of [...(p2 ?? []), ...(p3 ?? [])]) {
  const { data: pend } = await s.from('lancamentos').select('id, valor, valor_pago, status, descricao, loja_id, data_vencimento, created_at')
    .eq('pessoa_id', x.id).eq('tipo', 'receber').order('created_at', { ascending: false }).limit(12)
  for (const l of pend ?? []) console.log(`  #${String(l.descricao ?? '').slice(0, 40)} | ${l.status} | R$ ${brl(l.valor)} pago ${brl(l.valor_pago ?? 0)} | loja ${String(l.loja_id ?? 'NULL').slice(0, 8)} | venc ${String(l.data_vencimento ?? '').slice(0, 10)} | id ${l.id}`)
}

// tambem pelo nome no lançamento (sem pessoa_id)
console.log('\n=== lançamentos com o nome no campo pessoa_nome e sem pessoa_id ===')
const { data: porNome } = await s.from('lancamentos').select('id, tipo, status, valor, pessoa_nome, pessoa_id, loja_id, descricao, created_at')
  .ilike('pessoa_nome', '%EDUARDO DOS SANTOS%').order('created_at', { ascending: false }).limit(10)
for (const l of porNome ?? []) console.log(`  ${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pessoa_id ${l.pessoa_id ?? 'NULL'} | loja ${String(l.loja_id ?? 'NULL').slice(0, 8)} | ${l.descricao}`)
