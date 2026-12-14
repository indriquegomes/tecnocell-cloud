// SÓ LÊ (parte 4). Abatimentos do H2O hoje, desconto da venda 19106 e o crédito
// 2200ddbb da Tati cell.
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

// H2O: notas e abatimentos de hoje
const { data: h2o } = await s.from('pessoas').select('id, nome, cpf_cnpj').in('tipo', ['fornecedor', 'ambos'])
  .or('nome.ilike.%H2O%,nome.ilike.%STOR%,nome_fantasia.ilike.%H2O%')
console.log('cadastros H2O/STOR:', JSON.stringify(h2o))
for (const f of h2o ?? []) {
  const { data: pend } = await s.from('lancamentos').select('id, valor, status, descricao, data_vencimento, historico_pagamentos, loja_id')
    .eq('pessoa_id', f.id).eq('tipo', 'pagar').order('data_vencimento')
  console.log(`\n--- ${f.nome} (${f.id}) linhas:`, (pend ?? []).length)
  let tot = 0
  for (const l of pend ?? []) {
    const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
    const hoje = hist.filter((h) => String(h?.data ?? '').startsWith('2026-12-14'))
    if (l.status !== 'cancelado') tot += Number(l.valor ?? 0)
    if (hoje.length) console.log(`  HOJE ${String(l.data_vencimento ?? '').slice(0, 10)} | ${l.status} | R$ ${brl(l.valor)} | ${String(l.descricao ?? '').slice(0, 70)} | hist hoje ${JSON.stringify(hoje)}`)
  }
  console.log('  aberto total (não cancelado): R$', brl(tot))
}

// venda 19106 desconto
const { data: v } = await s.from('vendas').select('*').eq('id', '630eeae5-45df-4663-a84f-b3ea0525aa44').maybeSingle()
console.log('\n=== venda 19106 ===')
console.log(JSON.stringify({ numero: v?.numero, total: v?.total, desconto: v?.desconto, subtotal: v?.subtotal, status: v?.status,
  pessoa_id: v?.pessoa_id, observacoes: v?.observacoes, caixa_id: v?.caixa_id, created_at: sp(v?.created_at), forma_pagamento_id: v?.forma_pagamento_id }, null, 1))

// crédito 2200ddbb da Tati cell
const { data: cred } = await s.from('creditos_clientes').select('*')
  .or('id.eq.2200ddbb,descricao.ilike.%2200ddbb%').limit(5).then((r) => r, () => ({ data: null }))
console.log('\n=== créditos com id/descrição 2200ddbb ===', JSON.stringify(cred))
const { data: tati } = await s.from('pessoas').select('id, nome, telefone').ilike('nome', '%tati%').limit(6)
console.log('cadastros tati:', JSON.stringify(tati))
for (const p of tati ?? []) {
  const { data: cr } = await s.from('creditos_clientes').select('id, valor, tipo, descricao, created_at, loja_id, estorna_credito_id').eq('pessoa_id', p.id).order('created_at')
  if ((cr ?? []).length) { console.log(` créditos de ${p.nome}:`); for (const c of cr ?? []) console.log(`   ${sp(c.created_at)} | ${c.tipo} | R$ ${brl(c.valor)} | ${c.descricao} | ${c.id} | estorna ${c.estorna_credito_id ?? '-'}`) }
}
