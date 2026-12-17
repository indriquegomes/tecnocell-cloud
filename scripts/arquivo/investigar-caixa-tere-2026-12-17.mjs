// SÓ LÊ. Caixa aberto de Teresópolis de 17/12 (541dfa08): PIX x comprovantes e o MOHAMED.
// Uso: node --import ./test/alias.mjs scripts/arquivo/investigar-caixa-tere-2026-12-17.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { resolverPixDoDia } from '@/lib/pix-do-dia'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'
const CAIXA = '541dfa08-dac5-4828-a7cd-5863f340ca41'

const { data: c } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
console.log('caixa:', JSON.stringify({ status: c.status, aberto: sp(c.aberto_em), loja: c.loja_id }))
const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('esperado da gaveta: R$', brl(rpc))

const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at, pessoa_id').eq('caixa_id', CAIXA).eq('status', 'concluida')
const ids = (vendas ?? []).map((v) => v.id)
let pixV = 0
const pixVendas = []
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
for (const p of pags) {
  if (p.status !== 'pago' || p.formas_pagamento?.tipo !== 'pix') continue
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  pixV += Number(p.valor)
  pixVendas.push(`#${v?.numero} ${brl(p.valor)} ${sp(v?.created_at)}`)
}
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
const pixF = (movs ?? []).filter((m) => m.tipo === 'recebimento' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix'))
const ref = (movs ?? []).filter((m) => m.tipo === 'reforco' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
const ret = (movs ?? []).filter((m) => m.tipo === 'retirada' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
const pixFiado = pixF.reduce((t, m) => t + Number(m.valor), 0)

const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
const comp = d.reduce((t, x) => t + x.total, 0)
console.log('\nPIX vendas R$', brl(pixV), '| fiado recebido PIX R$', brl(pixFiado), '| reforço R$', brl(ref), '| retiradas R$', brl(ret))
console.log('PIX lançado no caixa R$', brl(pixV + pixFiado + ref - ret))
console.log('comprovantes válidos (régua do fechamento) R$', brl(comp))
console.log('diferença R$', brl(pixV + pixFiado + ref - ret - comp))
for (const x of d) console.log(`  ${x.propria ? '[conta nossa]' : x.fornecedorId ? '[fornecedor]' : '[não id]'} ${x.nome} · R$ ${brl(x.total)} · ${x.comprovantes} comprovante(s)${x.fornecedorNome ? ` → ${x.fornecedorNome}` : ''}`)

console.log('\n=== PIX de vendas ===')
for (const x of pixVendas) console.log('  ', x)
console.log('\n=== recebimentos PIX (fiado) ===')
for (const m of pixF) console.log(`  ${sp(m.created_at)} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${String(m.lancamento_id ?? '-').slice(0, 8)}`)

console.log('\n=== comprovantes do chat Teresópolis hoje ===')
const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em, data_pix')
  .eq('telegram_chat_id', -5518480222).gte('recebido_em', c.aberto_em).order('recebido_em')
for (const x of comps ?? []) console.log(`  ${sp(x.recebido_em)} | R$ ${brl(x.valor)} | ${x.pagador} → ${x.destinatario} | ${x.cliente_sistema ?? '-'} | ${x.status}`)
