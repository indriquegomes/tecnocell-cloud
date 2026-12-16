// SÓ LÊ (parte 2). Lista completa dos movimentos do caixa de Teresópolis de 15/12 e os
// comprovantes do grupo com o status, para fechar a conta do PIX.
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
const CAIXA = 'cff758a3-78a3-421c-b831-a3dd0dc9734f'
const CHAT = -5518480222

const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
console.log('=== MOVIMENTOS DO CAIXA ===', (movs ?? []).length)
for (const m of movs ?? []) {
  console.log(`${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${String(m.lancamento_id ?? '-').slice(0, 8)}`)
}

const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em')
  .eq('telegram_chat_id', CHAT).gte('recebido_em', '2026-12-15T07:58:58-03:00').order('recebido_em')
const porStatus = {}
for (const c of comps ?? []) porStatus[c.status ?? '?'] = (porStatus[c.status ?? '?'] ?? 0) + (Number(c.valor) || 0)
console.log('\n=== COMPROVANTES DO GRUPO por status ===', (comps ?? []).length)
console.log(JSON.stringify(Object.fromEntries(Object.entries(porStatus).map(([k, v]) => [k, Number(v).toFixed(2)]))))
console.log('total bruto R$', brl((comps ?? []).reduce((t, x) => t + (Number(x.valor) || 0), 0)))
for (const c of comps ?? []) if (c.status !== 'extraido') console.log(`  ATENÇÃO ${sp(c.recebido_em)} | R$ ${brl(c.valor)} | ${c.pagador} | ${c.status}`)
