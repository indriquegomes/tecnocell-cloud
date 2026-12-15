// SÓ LÊ. Reconciliação por cliente: PIX lançado no caixa aberto de Petrópolis (vendas +
// fiado recebido em PIX) contra os comprovantes do grupo, agrupados por cliente.
// Uso: node --import ./test/alias.mjs scripts/arquivo/reconciliar-pix-pet-2026-12-15.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()
const CAIXA = '79c0c226-331d-45f6-a9ac-d4f9af1ce3a3'
const CHAT = -5388974048

const { data: c } = await s.from('caixas').select('id, aberto_em').eq('id', CAIXA).maybeSingle()

// sistema: vendas PIX + fiado PIX, por cliente
const sistema = new Map()
const add = (mapa, k, v, det) => {
  const atual = mapa.get(k) ?? { total: 0, itens: [] }
  atual.total += v
  atual.itens.push(det)
  mapa.set(k, atual)
}
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at, pessoa_id').eq('caixa_id', CAIXA).eq('status', 'concluida')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
const pessoas = new Map()
for (const p of pags) {
  if (p.status !== 'pago' || p.formas_pagamento?.tipo !== 'pix') continue
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  let nome = `venda #${v?.numero}`
  if (v?.pessoa_id) {
    if (!pessoas.has(v.pessoa_id)) {
      const { data } = await s.from('pessoas').select('nome').eq('id', v.pessoa_id).maybeSingle()
      pessoas.set(v.pessoa_id, data?.nome ?? v.pessoa_id)
    }
    nome = pessoas.get(v.pessoa_id)
  }
  add(sistema, norm(nome), Number(p.valor ?? 0), `venda #${v?.numero}`)
}
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
for (const m of movs ?? []) {
  if (m.tipo !== 'recebimento' || !String(m.forma_pagamento ?? '').toLowerCase().includes('pix')) continue
  const nome = String(m.motivo ?? '').replace(/^Fiado recebido — /, '')
  add(sistema, norm(nome), Number(m.valor ?? 0), `fiado ${m.valor}`)
}

// comprovantes do grupo
const { data: comps } = await s.from('comprovantes_pix')
  .select('valor, pagador, cliente_sistema, status, recebido_em')
  .eq('telegram_chat_id', CHAT).neq('status', 'furo').neq('status', 'data_divergente')
  .gte('recebido_em', c.aberto_em).order('recebido_em')
const comp = new Map()
for (const x of comps ?? []) {
  const k = norm(x.cliente_sistema) || norm(x.pagador)
  add(comp, k, Number(x.valor ?? 0), `${brl(x.valor)} ${x.pagador ?? ''} ${x.status}`)
}

const chaves = new Set([...sistema.keys(), ...comp.keys()])
const linhas = []
for (const k of chaves) {
  const a = sistema.get(k)?.total ?? 0
  const b = comp.get(k)?.total ?? 0
  linhas.push({ k, sistema: a, comp: b, dif: Math.round((a - b) * 100) / 100 })
}
linhas.sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif))
console.log('total sistema R$', brl([...sistema.values()].reduce((t, v) => t + v.total, 0)), '| comprovantes R$', brl([...comp.values()].reduce((t, v) => t + v.total, 0)))
console.log('\n=== DIFERENÇA POR CLIENTE (sistema - comprovante) ===')
for (const l of linhas) {
  if (Math.abs(l.dif) < 0.005) continue
  console.log(`${l.k.padEnd(38)} sistema ${brl(l.sistema).padStart(10)} | comp ${brl(l.comp).padStart(10)} | dif ${brl(l.dif).padStart(10)}`)
  if (sistema.get(l.k)) console.log('     sistema:', sistema.get(l.k).itens.join(' § '))
  if (comp.get(l.k)) console.log('     comprov :', comp.get(l.k).itens.join(' § '))
}
console.log('\n=== IGUAIS (conferem) ===', linhas.filter((l) => Math.abs(l.dif) < 0.005).length)
