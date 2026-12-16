// SÓ LÊ. 16/12: procura o PIX de R$ 75,00 e a baixa de R$ 87,00 do DENILSON PEÇAS.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
void s
const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

console.log('agora (SP):', new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))

console.log('\n=== movimentos de caixa de 16/12 com valor 75 ou 87 ===')
const { data: movs } = await svc.from('movimentos_caixa').select('*').gte('created_at', '2026-12-16T00:00:00-03:00').order('created_at')
for (const m of movs ?? []) {
  const v = Number(m.valor)
  if (v !== 75 && v !== 87) continue
  let nome = ''
  if (m.lancamento_id) {
    const { data: l } = await svc.from('lancamentos').select('pessoa_nome, descricao').eq('id', m.lancamento_id).maybeSingle()
    nome = ` | ${l?.pessoa_nome ?? ''} ${l?.descricao ?? ''}`
  }
  console.log(` ${sp(m.created_at)} | caixa ${String(m.caixa_id).slice(0, 8)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(v)} | ${m.motivo}${nome} | ${m.id}`)
}

console.log('\n=== lançamentos de 16/12 com valor_pago 75, 87 ou historico de hoje com esses valores ===')
const { data: lancs } = await svc.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, pessoa_nome, pessoa_id, descricao, data_pagamento, updated_at, loja_id, historico_pagamentos, conta_id')
  .gte('updated_at', '2026-12-16T00:00:00-03:00').order('updated_at')
console.log('total mexidos hoje:', (lancs ?? []).length)
for (const l of lancs ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  const hoje = hist.filter((h) => String(h?.data ?? '').includes('2026-12-16'))
  const valores = [Number(l.valor_pago ?? 0), ...hoje.map((h) => Number(h?.valor ?? 0))]
  if (!valores.some((v) => v === 75 || v === 87)) continue
  console.log(` ${sp(l.updated_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${brl(l.valor_pago ?? 0)} | ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? l.pessoa_id ?? '-'} | ${l.descricao} | hist hoje ${JSON.stringify(hoje)} | ${l.id}`)
}

console.log('\n=== comprovantes de 16/12 (todos, com status) ===')
const { data: comps } = await svc.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em, telegram_chat_id, data_pix')
  .gte('recebido_em', '2026-12-16T00:00:00-03:00').order('recebido_em')
for (const c of comps ?? []) console.log(` ${sp(c.recebido_em)} | chat ${c.telegram_chat_id} | R$ ${brl(c.valor)} | ${c.pagador} → ${c.destinatario} | ${c.cliente_sistema ?? '-'} | ${c.status} | data_pix ${c.data_pix}`)
