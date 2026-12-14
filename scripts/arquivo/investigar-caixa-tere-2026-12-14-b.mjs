// SÓ LÊ. Venda 19106 (R$ 7,00 de luiz henrique ricardo), o fiado do ELMO (R$ 119,22 —
// suspeito do R$ 0,22 de diferença) e o PIX do dia de Teresópolis em 14/12.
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
const TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'

console.log('=== VENDA #19106 (Teresópolis, R$ 7,00) ===')
const { data: v } = await s.from('vendas').select('*').eq('numero', 19106).eq('loja_id', TERE).maybeSingle()
if (!v) console.log('venda 19106 não encontrada')
else {
  console.log(JSON.stringify({ id: v.id, numero: v.numero, total: v.total, status: v.status, caixa_id: v.caixa_id,
    pessoa_id: v.pessoa_id, created_at: sp(v.created_at), forma_pagamento_id: v.forma_pagamento_id,
    observacoes: v.observacoes, desconto: v.desconto, loja_id: v.loja_id }, null, 1))
  const { data: pv } = await s.from('pagamentos_venda').select('*').eq('venda_id', v.id)
  console.log('pagamentos_venda:', JSON.stringify(pv, null, 1))
  for (const p of pv ?? []) {
    const { data: f } = await s.from('formas_pagamento').select('id, nome, tipo').eq('id', p.forma_pagamento_id).maybeSingle()
    console.log('  forma:', JSON.stringify(f))
  }
  const { data: itens } = await s.from('itens_venda').select('*').eq('venda_id', v.id)
  console.log('itens:', JSON.stringify(itens, null, 1).slice(0, 1200))
}

console.log('\n=== LANÇAMENTO DA VENDA 19106 ===')
const { data: lv } = await s.from('lancamentos').select('*').eq('venda_id', (v?.id) ?? 'x')
console.log(JSON.stringify(lv, null, 1))

console.log('\n=== FIADO DO ELMO TELLES MACHADO AMMCELL (R$ 119,22 + R$ 103,00) ===')
const { data: elmo } = await s.from('lancamentos').select('*')
  .ilike('pessoa_nome', '%ELMO%').gte('created_at', '2026-12-10T00:00:00-03:00').order('created_at')
for (const l of elmo ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? '-'} | forma ${l.forma_pagamento ?? '-'} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.descricao} | ${l.id}`)
}
const { data: movElmo } = await s.from('movimentos_caixa').select('*').ilike('motivo', '%ELMO%').order('created_at')
console.log('movimentos do ELMO:')
for (const m of movElmo ?? []) console.log(`  ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | origem ${m.origem ?? '-'}`)

console.log('\n=== PIX DO DIA de Teresópolis (14/12) ===')
const { data: preg } = await s.from('pix_periodos').select('*').eq('loja_id', TERE).order('created_at', { ascending: false }).limit(3)
for (const p of preg ?? []) console.log(JSON.stringify({ id: p.id, aberto: sp(p.aberto_em), fechado: sp(p.fechado_em), ativo: p.ativo }))
const { data: cfg } = await s.from('configuracoes').select('chave, valor').like('chave', 'pix_do_dia:%')
console.log('configuracoes pix_do_dia:', JSON.stringify(cfg))

console.log('\n=== TATIANA CORREA FLORES / TATI CELL ===')
const { data: tati } = await s.from('lancamentos').select('*')
  .or('pessoa_nome.ilike.%tati%,descricao.ilike.%tati%').gte('created_at', '2026-12-12T00:00:00-03:00').order('created_at')
for (const l of tati ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? '-'} | forma ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? '-'} | cat ${l.categoria ?? '-'} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.descricao} | ${l.id}`)
}
