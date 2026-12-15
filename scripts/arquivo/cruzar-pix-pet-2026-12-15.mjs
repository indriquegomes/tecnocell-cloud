// SÓ LÊ. Cruza o PIX lançado no caixa aberto de Petrópolis (vendas + fiado recebido) com
// os comprovantes do grupo, item a item, e mostra o que sobrou de cada lado.
// Uso: node --import ./test/alias.mjs scripts/arquivo/cruzar-pix-pet-2026-12-15.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { separarComprovantes } from '@/lib/pix-destinos'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'
const CAIXA = '79c0c226-331d-45f6-a9ac-d4f9af1ce3a3'
const CHAT = -5388974048

const { data: c } = await s.from('caixas').select('id, aberto_em, loja_id').eq('id', CAIXA).maybeSingle()

// PIX do caixa: vendas + fiado recebido
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at').eq('caixa_id', CAIXA).eq('status', 'concluida')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
const itens = []
for (const p of pags) {
  if (p.status !== 'pago' || p.formas_pagamento?.tipo !== 'pix') continue
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  itens.push({ tipo: 'venda', ref: `#${v?.numero}`, valor: Number(p.valor ?? 0), quando: v?.created_at })
}
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
for (const m of movs ?? []) {
  if (m.tipo !== 'recebimento') continue
  if (!String(m.forma_pagamento ?? '').toLowerCase().includes('pix')) continue
  itens.push({ tipo: 'fiado', ref: (m.motivo ?? '').replace(/^Fiado recebido — /, ''), valor: Number(m.valor ?? 0), quando: m.created_at, id: m.id })
}
itens.sort((a, b) => new Date(a.quando) - new Date(b.quando))

// comprovantes válidos do grupo, como o fechamento lê
const { data: comps } = await s.from('comprovantes_pix')
  .select('valor, destinatario, extraido_raw, transacao_id, status, pagador, data_pix, recebido_em')
  .eq('telegram_chat_id', CHAT).neq('status', 'furo').neq('status', 'data_divergente')
  .gte('recebido_em', c.aberto_em).order('recebido_em')
const sep = separarComprovantes((comps ?? []).map((x) => ({
  valor: Number(x.valor) || null, destinatario: x.destinatario ?? null,
  doc: (x.extraido_raw && x.extraido_raw.destinatario_doc) || null,
  transacaoId: x.transacao_id ?? null, status: x.status ?? null, pagador: x.pagador ?? null, dia: x.data_pix ?? null,
})), { transacoesDoOutroGrupo: [] })
console.log('comprovantes válidos (como o fechamento lê): R$', brl(sep.validos.reduce((t, x) => t + (Number(x.valor) || 0), 0)), sep.validos.length, 'linhas')
console.log('itens PIX no caixa: R$', brl(itens.reduce((t, p) => t + p.valor, 0)), itens.length, 'itens')
console.log('diferença:', brl(itens.reduce((t, p) => t + p.valor, 0) - sep.validos.reduce((t, x) => t + (Number(x.valor) || 0), 0)))

// casa 1:1 por valor e mostra sobras dos dois lados
const compsVals = sep.validos.map((x) => ({ valor: Number(x.valor) || 0, pagador: x.pagador ?? null, quando: x.data_pix ?? null }))
const usadoC = new Array(compsVals.length).fill(false)
const usadoI = new Array(itens.length).fill(false)
for (let i = 0; i < itens.length; i++) {
  const j = compsVals.findIndex((cv, k) => !usadoC[k] && Math.abs(cv.valor - itens[i].valor) < 0.005)
  if (j !== -1) { usadoC[j] = true; usadoI[i] = true }
}
console.log('\n=== PIX DO CAIXA SEM COMPROVANTE DE MESMO VALOR ===')
for (let i = 0; i < itens.length; i++) if (!usadoI[i]) console.log(`  ${sp(itens[i].quando)} | ${itens[i].tipo} | ${itens[i].ref} | R$ ${brl(itens[i].valor)}${itens[i].id ? ` | mov ${itens[i].id}` : ''}`)
console.log('\n=== COMPROVANTE SEM PIX DE MESMO VALOR ===')
for (let k = 0; k < compsVals.length; k++) if (!usadoC[k]) console.log(`  ${compsVals[k].pagador} | R$ ${brl(compsVals[k].valor)}`)
