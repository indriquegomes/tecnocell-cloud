// SÓ LÊ. Reproduz o painel "PIX sem comprovante" do fechamento de Petrópolis (mesma
// conta do page.tsx) para ver exatamente quais PIX sobram e quanto somam.
// Uso: node --import ./test/alias.mjs scripts/arquivo/pix-sem-comprovante-pet-2026-12-15.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { pixSemComprovante } from '@/lib/pix-pendentes'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'
const CAIXA = '79c0c226-331d-45f6-a9ac-d4f9af1ce3a3'

const { data: c } = await s.from('caixas').select('id, aberto_em, loja_id, status').eq('id', CAIXA).maybeSingle()
console.log('caixa:', CAIXA, '| aberto', sp(c.aberto_em), '| status', c.status)

const tipoDoTexto = (t) => {
  const x = String(t ?? '').toLowerCase()
  if (x.includes('pix')) return 'pix'
  if (x.includes('dinheiro')) return 'dinheiro'
  if (x.includes('fiado')) return 'fiado'
  if (x.includes('débito') || x.includes('debito')) return 'debito'
  if (x.includes('crédito') || x.includes('credito')) return 'credito'
  return 'outros'
}

const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at').eq('caixa_id', CAIXA).eq('status', 'concluida')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, taxa, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
const pixDoCaixa = []
for (const p of pags) {
  if (p.status !== 'pago' || p.formas_pagamento?.tipo !== 'pix') continue
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  pixDoCaixa.push({ id: p.venda_id, cliente: `#${v?.numero}`, valor: Number(p.valor ?? 0), hora: v?.created_at, total: Number(v?.total ?? 0) })
}

const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
const pixFiado = (movs ?? []).filter((m) => m.tipo === 'recebimento' && tipoDoTexto(m.forma_pagamento) === 'pix')
  .map((m) => ({ id: m.id, cliente: (m.motivo ?? '').replace(/^Fiado recebido — /, ''), valor: Number(m.valor ?? 0), hora: m.created_at }))

const { data: comps } = await s.from('comprovantes_pix').select('valor, recebido_em, pagador, destinatario, telegram_chat_id, status')
  .neq('status', 'furo').neq('status', 'data_divergente').not('valor', 'is', null).gte('recebido_em', c.aberto_em)

console.log('PIX de vendas:', pixDoCaixa.length, 'R$', brl(pixDoCaixa.reduce((t, p) => t + p.valor, 0)))
console.log('PIX de fiado recebido:', pixFiado.length, 'R$', brl(pixFiado.reduce((t, p) => t + p.valor, 0)))
console.log('comprovantes na janela (todos os chats):', (comps ?? []).length, 'R$', brl((comps ?? []).reduce((t, x) => t + (Number(x.valor) || 0), 0)))

const pend = pixSemComprovante(
  pixDoCaixa.map((p) => ({ id: p.id, cliente: p.cliente, valor: p.valor, hora: p.hora })),
  pixFiado,
  (comps ?? []).map((x) => ({ valor: Number(x.valor) || 0 })),
)
console.log('\n=== PIX SEM COMPROVANTE ===', pend.length, '· total R$', brl(pend.reduce((t, p) => t + p.valor, 0)))
for (const p of pend) console.log(`  ${sp(p.hora)} | ${p.cliente} | R$ ${brl(p.valor)} | id ${p.id}`)

console.log('\n=== FIADO RECEBIDO EM PIX (extras) ===')
for (const p of pixFiado) console.log(`  ${sp(p.hora)} | ${p.cliente} | R$ ${brl(p.valor)} | id ${p.id}`)

console.log('\n=== MOVIMENTOS QUE NÃO SÃO PIX/DINHEIRO (fiado recebido em compensação etc.) ===')
for (const m of movs ?? []) if (m.tipo === 'recebimento' && !['dinheiro', 'pix'].includes(tipoDoTexto(m.forma_pagamento))) {
  console.log(`  ${sp(m.created_at)} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${m.lancamento_id}`)
}
