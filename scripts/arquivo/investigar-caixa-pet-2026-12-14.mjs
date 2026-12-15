// SÓ LÊ. Caixa de Petrópolis: os PIX do dia e as duas vendas de R$ 92,00 (EVANIR) e
// R$ 60,00 (JHONATAN OLIVEIRA) que o dono disse terem sido lançadas a mais.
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
const PET = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'

const { data: caixas } = await s.from('caixas').select('*').eq('loja_id', PET).order('aberto_em', { ascending: false }).limit(3)
console.log('=== CAIXAS PETRÓPOLIS (últimos 3) ===')
for (const c of caixas ?? []) {
  console.log(JSON.stringify({ id: c.id, status: c.status, aberto: sp(c.aberto_em), fechado: sp(c.fechado_em), abertura: c.valor_abertura, fechamento: c.valor_fechamento, obs: c.obs_fechamento, pix: c.pix_resolucao ? 'tem rastro' : null }))
}

const aberto = (caixas ?? []).find((c) => c.status === 'aberto')
if (!aberto) { console.log('\nNENHUM caixa aberto em Petrópolis'); process.exit(0) }
const CAIXA = aberto.id
const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\ncaixa aberto:', CAIXA, '| esperado da gaveta R$', brl(rpc))

// PIX das vendas do caixa
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, pessoa_id, created_at, caixa_id').eq('caixa_id', CAIXA).order('numero')
const ids = (vendas ?? []).map((v) => v.id)
const { fetchAll } = await import('@/lib/paginar').catch(() => ({ fetchAll: null }))
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, forma_pagamento_id, valor, taxa, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
const porTipo = {}
const pixVendas = []
for (const p of pags) {
  if (p.status !== 'pago') continue
  const tipo = p.formas_pagamento?.tipo ?? '?'
  porTipo[tipo] = (porTipo[tipo] ?? 0) + Number(p.valor ?? 0)
  if (tipo === 'pix') {
    const v = (vendas ?? []).find((x) => x.id === p.venda_id)
    pixVendas.push({ venda: v?.numero, valor: Number(p.valor ?? 0), total: Number(v?.total ?? 0), quando: v?.created_at })
  }
}
console.log('\nvendas do caixa:', (vendas ?? []).length, '| por tipo:', JSON.stringify(Object.fromEntries(Object.entries(porTipo).map(([k, v]) => [k, Number(v).toFixed(2)]))))

// movimentos (PIX recebidos de fiado)
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
const pixFiado = (movs ?? []).filter((m) => m.tipo === 'recebimento' && /pix/i.test(m.forma_pagamento ?? ''))
const retiradasPix = (movs ?? []).filter((m) => m.tipo === 'retirada' && /pix/i.test(m.forma_pagamento ?? ''))
console.log('recebimentos PIX (fiado): R$', brl(pixFiado.reduce((t, m) => t + Number(m.valor), 0)), '| retiradas PIX: R$', brl(retiradasPix.reduce((t, m) => t + Number(m.valor), 0)))

// as duas vendas citadas
for (const alvo of [92, 60]) {
  console.log(`\n=== vendas de R$ ${alvo},00 no caixa de Petrópolis ===`)
  for (const v of (vendas ?? []).filter((x) => Number(x.total) === alvo)) {
    const { data: pv } = await s.from('pagamentos_venda').select('valor, taxa, status, formas_pagamento(nome, tipo)').eq('venda_id', v.id)
    const { data: pes } = v.pessoa_id ? await s.from('pessoas').select('nome, telefone').eq('id', v.pessoa_id).maybeSingle() : { data: null }
    console.log(` #${v.numero} | R$ ${brl(v.total)} | ${v.status} | ${sp(v.created_at)} | cliente ${pes?.nome ?? v.pessoa_id ?? '-'} | pagamentos ${JSON.stringify((pv ?? []).map((p) => `${p.formas_pagamento?.nome} R$ ${brl(p.valor)}${p.taxa ? ` +taxa ${brl(p.taxa)}` : ''} ${p.status}`))} | ${v.id}`)
  }
}

console.log('\n=== PIX do caixa (vendas) ===')
for (const p of pixVendas) console.log(` #${p.venda} | PIX R$ ${brl(p.valor)} | venda total R$ ${brl(p.total)} | ${sp(p.quando)}`)
console.log('total PIX de vendas: R$', brl(pixVendas.reduce((t, p) => t + p.valor, 0)))
console.log('total PIX do caixa (vendas + fiado recebido): R$', brl(pixVendas.reduce((t, p) => t + p.valor, 0) + pixFiado.reduce((t, m) => t + Number(m.valor), 0)))
