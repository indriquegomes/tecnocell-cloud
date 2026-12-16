// SÓ LÊ. Caixa de 16/12 (onde estão as vendas do DENILSON PEÇAS) e o PIX x comprovantes.
// Uso: node --import ./test/alias.mjs scripts/arquivo/investigar-denilson-pecas-16-12-b.mjs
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
const DEN = '643477dc775a50294778e2b1'

const { data: v } = await s.from('vendas').select('id, numero, caixa_id').eq('numero', 19646).maybeSingle()
console.log('venda #19646 | caixa', v?.caixa_id)
const { data: c } = await s.from('caixas').select('*').eq('id', v.caixa_id).maybeSingle()
console.log('caixa:', JSON.stringify({ id: c?.id, loja: c?.loja_id, status: c?.status, aberto: sp(c?.aberto_em), fechado: sp(c?.fechado_em), abertura: c?.valor_abertura, fechamento: c?.valor_fechamento }))
const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: c.id })
console.log('esperado da gaveta:', brl(rpc))

// PIX do caixa
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at, pessoa_id').eq('caixa_id', c.id).eq('status', 'concluida').order('numero')
const ids = (vendas ?? []).map((x) => x.id)
let pixV = 0
const pixItens = []
const pessoas = new Map()
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  for (const p of data ?? []) {
    if (p.status !== 'pago' || p.formas_pagamento?.tipo !== 'pix') continue
    const vv = (vendas ?? []).find((x) => x.id === p.venda_id)
    pixV += Number(p.valor)
    let nome = '-'
    if (vv?.pessoa_id) {
      if (!pessoas.has(vv.pessoa_id)) { const { data: pes } = await s.from('pessoas').select('nome').eq('id', vv.pessoa_id).maybeSingle(); pessoas.set(vv.pessoa_id, pes?.nome ?? vv.pessoa_id) }
      nome = pessoas.get(vv.pessoa_id)
    }
    pixItens.push(`#${vv?.numero} ${brl(p.valor)} ${nome}`)
  }
}
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', c.id).order('created_at')
const pixF = (movs ?? []).filter((m) => m.tipo === 'recebimento' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
const ref = (movs ?? []).filter((m) => m.tipo === 'reforco' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
const ret = (movs ?? []).filter((m) => m.tipo === 'retirada' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
console.log('\nPIX no caixa: vendas', brl(pixV), '+ fiado', brl(pixF), '+ reforço', brl(ref), '- retiradas', brl(ret), '=', brl(pixV + pixF + ref - ret))

const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
let tot = 0
console.log('\n=== PIX DO DIA (comprovantes) ===')
for (const x of d) { tot += x.total; console.log(` ${x.propria ? '[conta nossa]' : x.fornecedorId ? '[FORNECEDOR]' : '[não id]'} ${x.nome} · R$ ${brl(x.total)} · ${x.comprovantes} comprovante(s)${x.fornecedorNome ? ` → ${x.fornecedorNome}` : ''}`) }
console.log('total comprovantes válidos: R$', brl(tot), '| diferença contra o caixa:', brl(pixV + pixF + ref - ret - tot))

console.log('\n=== vendas PIX do caixa ===')
for (const it of pixItens) console.log('  ', it)

console.log('\n=== fiados do DENILSON PEÇAS em aberto ===')
const { data: pend } = await s.from('lancamentos').select('id, valor, valor_pago, status, descricao, data_vencimento').eq('pessoa_id', DEN).eq('tipo', 'receber').eq('status', 'pendente').order('data_vencimento')
for (const l of pend ?? []) console.log(`  ${String(l.data_vencimento ?? '').slice(0, 10)} | R$ ${brl(l.valor)} | pago ${brl(l.valor_pago ?? 0)} | ${l.descricao} | ${l.id}`)
console.log('total em aberto: R$', brl((pend ?? []).reduce((t, l) => t + Number(l.valor) - Number(l.valor_pago ?? 0), 0)))
