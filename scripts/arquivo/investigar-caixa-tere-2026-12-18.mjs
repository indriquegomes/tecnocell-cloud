// SÓ LÊ. Caixa de Teresópolis de 18/12 (145aaed4): RENAN BENTO CALASANS DOS SANTOS 50,00
// (dinheiro lançado em PIX) e LEONARDO ROCHA 87,00 (quitado em PIX sem pagar).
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

const { data: c } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
console.log('caixa Teresópolis 18/12:', JSON.stringify({ status: c?.status, aberto: sp(c?.aberto_em), abertura: c?.valor_abertura, fechado: c?.fechado_em ? sp(c.fechado_em) : null }))
const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('esperado da gaveta (RPC): R$', brl(rpc), '| a loja contou R$ 805,00')

console.log('\n=== movimentos com RENAN / LEONARDO ===')
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
for (const m of movs ?? []) {
  if (/RENAN|LEONARDO/i.test(String(m.motivo ?? ''))) {
    console.log(` ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${String(m.lancamento_id ?? '-').slice(0,8)} | origem ${m.origem ?? '-'} | ${m.id}`)
  }
}

const procurar = async (nome) => {
  const { data: pes } = await s.from('pessoas').select('id, nome, telefone').ilike('nome', `%${nome}%`).limit(8)
  console.log(`\n=== cadastros ${nome} ===`)
  for (const p of pes ?? []) {
    console.log(' ', p.id, '|', p.nome, '|', p.telefone ?? '-')
    const { data: ls } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, data_pagamento, updated_at, loja_id, historico_pagamentos, conta_id')
      .eq('pessoa_id', p.id).gte('updated_at', '2026-12-18T00:00:00-03:00').order('updated_at')
    for (const l of ls ?? []) console.log(`   ${sp(l.updated_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${brl(l.valor_pago ?? 0)} | ${l.forma_pagamento ?? '-'} | conta ${String(l.conta_id ?? '-').slice(0,8)} | ${l.descricao} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.id}`)
  }
}
await procurar('RENAN BENTO')
await procurar('LEONARDO ROCHA')

console.log('\n=== vendas/movimentos do caixa entre 18:30 e 18:50 (dinheiro e PIX) ===')
const { data: vd } = await s.from('vendas').select('numero, total, status, created_at, pessoa_id').eq('caixa_id', CAIXA).gte('created_at', '2026-12-18T11:40:00-03:00').lte('created_at', '2026-12-18T12:00:00-03:00').order('created_at')
for (const v of vd ?? []) console.log(` #${v.numero} | R$ ${brl(v.total)} | ${v.status} | ${sp(v.created_at)}`)
for (const m of movs ?? []) if (m.created_at >= '2026-12-18T18:30:00-03:00' && m.created_at <= '2026-12-18T18:50:00-03:00') console.log(` ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo}`)

console.log('\n=== movimentos em dinheiro do caixa (para a conta da gaveta) ===')
for (const m of movs ?? []) {
  if (!String(m.forma_pagamento ?? '').toLowerCase().includes('dinheiro')) continue
  console.log(` ${sp(m.created_at)} | ${m.tipo} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${String(m.lancamento_id ?? '-').slice(0,8)}`)
}
