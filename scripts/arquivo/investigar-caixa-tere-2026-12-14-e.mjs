// SÓ LÊ (parte 3). Lançamento R$ 7,00 "Venda #19106", seqüência de vendas de hoje em
// Teresópolis, crédito da Tati cell e o fiado #17943 do ELMO.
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

const { data: l7 } = await s.from('lancamentos').select('*').eq('id', '017cdc2b-30f5-49d7-8072-a0f35c50826e').maybeSingle()
console.log('=== lançamento R$ 7,00 ===')
console.log(JSON.stringify({ id: l7?.id, venda_id: l7?.venda_id, descricao: l7?.descricao, valor: l7?.valor, valor_pago: l7?.valor_pago,
  tipo: l7?.tipo, status: l7?.status, forma: l7?.forma_pagamento, pessoa_nome: l7?.pessoa_nome, pessoa_id: l7?.pessoa_id,
  categoria: l7?.categoria, loja: l7?.loja_id, criado: sp(l7?.created_at), pagamento: sp(l7?.data_pagamento), criado_por: l7?.criado_por, conta: l7?.conta_id }, null, 1))
if (l7?.venda_id) {
  const { data: v } = await s.from('vendas').select('*').eq('id', l7.venda_id).maybeSingle()
  console.log('venda do lançamento:', JSON.stringify({ id: v?.id, numero: v?.numero, total: v?.total, status: v?.status, loja: v?.loja_id, pessoa_id: v?.pessoa_id, criado: sp(v?.created_at), caixa_id: v?.caixa_id, forma_pagamento_id: v?.forma_pagamento_id }, null, 1))
  const { data: pv } = await s.from('pagamentos_venda').select('*').eq('venda_id', l7.venda_id)
  console.log('pagamentos_venda:', JSON.stringify(pv, null, 1))
  if (pv?.length) for (const p of pv) { const { data: f } = await s.from('formas_pagamento').select('id, nome, tipo').eq('id', p.forma_pagamento_id).maybeSingle(); console.log('  forma:', JSON.stringify(f)) }
  const { data: it } = await s.from('itens_venda').select('*').eq('venda_id', l7.venda_id)
  console.log('itens:', JSON.stringify(it, null, 1).slice(0, 900))
} else {
  console.log('lançamento SEM venda_id — a "Venda #19106" não existe em vendas')
}

const { data: seq } = await s.from('vendas').select('numero, total, status, created_at').eq('loja_id', TERE)
  .gte('created_at', '2026-12-14T13:40:00-03:00').lte('created_at', '2026-12-14T14:20:00-03:00').order('numero')
console.log('\nvendas de Teresópolis entre 13:40 e 14:20:', (seq ?? []).length)
for (const v of seq ?? []) console.log(`  #${v.numero} | R$ ${brl(v.total)} | ${v.status} | ${sp(v.created_at)}`)

// créditos da Tati cell
const { data: pes } = await s.from('pessoas').select('id, nome').ilike('nome', '%TATIANA CORREA%')
console.log('\ncadastro TATIANA CORREA FLORES:', JSON.stringify(pes))
const ids = (pes ?? []).map((p) => p.id)
if (ids.length) {
  const { data: cred } = await s.from('creditos_clientes').select('*').in('pessoa_id', ids)
  console.log('créditos:', JSON.stringify(cred, null, 1))
}
const { data: credAll } = await s.from('creditos_clientes').select('*').limit(2)
console.log('colunas de creditos_clientes:', Object.keys(credAll?.[0] ?? {}).join(', '))

// fiado #17943 do ELMO (149,00 marcado pago com 103,00)
const { data: f17943 } = await s.from('lancamentos').select('*').eq('id', '7cc3d40c-e263-48d9-a9b2-49b694cd85b5').maybeSingle()
console.log('\n=== fiado #17943 ELMO ===')
console.log(JSON.stringify({ id: f17943?.id, valor: f17943?.valor, valor_pago: f17943?.valor_pago, status: f17943?.status, descricao: f17943?.descricao, hist: f17943?.historico_pagamentos, updated: sp(f17943?.updated_at) }, null, 1))
const { data: mov105 } = await s.from('movimentos_caixa').select('*').eq('valor', 105).gte('created_at', '2026-12-14T00:00:00-03:00')
console.log('\nmovimentos de R$ 105,00 hoje:')
for (const m of mov105 ?? []) console.log(`  ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | ${m.motivo} | origem ${m.origem ?? '-'} | lanc ${m.lancamento_id ?? '-'}`)
