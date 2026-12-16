// SÓ LÊ. PIX lançado x comprovantes do caixa aberto de Teresópolis de 16/12 (d4ff808a).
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
const CAIXA = 'd4ff808a-6275-4bf8-8d3a-3db3d19e8732'

const { data: c } = await s.from('caixas').select('id, aberto_em, loja_id').eq('id', CAIXA).maybeSingle()
const itens = []
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at, pessoa_id').eq('caixa_id', CAIXA).eq('status', 'concluida').order('numero')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
for (const p of pags) {
  if (p.status !== 'pago' || p.formas_pagamento?.tipo !== 'pix') continue
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  let nome = '-'
  if (v?.pessoa_id) { const { data: pes } = await s.from('pessoas').select('nome').eq('id', v.pessoa_id).maybeSingle(); nome = pes?.nome ?? v.pessoa_id }
  itens.push({ tipo: 'venda', ref: `#${v?.numero} ${nome}`, valor: Number(p.valor), quando: v?.created_at })
}
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
for (const m of movs ?? []) {
  if (m.tipo !== 'recebimento' || !String(m.forma_pagamento ?? '').toLowerCase().includes('pix')) continue
  itens.push({ tipo: 'fiado', ref: (m.motivo ?? '').replace(/^Fiado recebido — /, ''), valor: Number(m.valor), quando: m.created_at, id: m.id })
}
for (const m of movs ?? []) {
  if (!['retirada', 'reforco'].includes(m.tipo) || !String(m.forma_pagamento ?? '').toLowerCase().includes('pix')) continue
  itens.push({ tipo: m.tipo, ref: m.motivo ?? '-', valor: m.tipo === 'retirada' ? -Number(m.valor) : Number(m.valor), quando: m.created_at })
}
itens.sort((a, b) => new Date(a.quando) - new Date(b.quando))
console.log('=== PIX LANÇADO NO CAIXA (aberto', sp(c.aberto_em), ') ===', itens.length, 'itens · total R$', brl(itens.reduce((t, x) => t + x.valor, 0)))
for (const x of itens) console.log(` ${sp(x.quando)} | ${x.tipo} | ${x.ref} | R$ ${brl(x.valor)}`)

const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, status, recebido_em, telegram_chat_id, cliente_sistema')
  .gte('recebido_em', c.aberto_em).order('recebido_em')
const val = (comps ?? []).filter((x) => x.status !== 'furo' && x.status !== 'data_divergente' && x.status !== 'duplicado')
const chat = (comps ?? []).filter((x) => x.telegram_chat_id === -5518480222 && !['furo', 'data_divergente', 'duplicado'].includes(x.status ?? ''))
console.log('\n=== COMPROVANTES (todos os chats) ===', val.length, '· R$', brl(val.reduce((t, x) => t + (Number(x.valor) || 0), 0)))
console.log('=== COMPROVANTES (chat Teresópolis) ===', chat.length, '· R$', brl(chat.reduce((t, x) => t + (Number(x.valor) || 0), 0)))
for (const x of chat) console.log(` ${sp(x.recebido_em)} | R$ ${brl(x.valor)} | ${x.pagador} → ${x.destinatario} | ${x.status} | ${x.cliente_sistema ?? '-'}`)
