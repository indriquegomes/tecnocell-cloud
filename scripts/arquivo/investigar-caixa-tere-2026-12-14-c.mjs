// SÓ LÊ. Fiados baixados hoje em Teresópolis (para achar onde foram parar os R$ 105,00,
// R$ 103,00 e R$ 119,22 do ELMO), o PIX do dia do chat de Teresópolis, e o lançamento
// R$ 7,00 "Venda #19106".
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
const TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const CHAT_TERE = -5518480222

const { data: lancs, error } = await s.from('lancamentos')
  .select('id, tipo, status, valor, valor_pago, forma_pagamento, pessoa_nome, pessoa_id, data_pagamento, historico_pagamentos, descricao, loja_id, updated_at')
  .eq('tipo', 'receber').eq('loja_id', TERE)
  .gte('updated_at', '2026-12-14T09:00:00-03:00')
  .order('updated_at')
console.log('lançamentos a receber mexidos hoje (Teresópolis):', (lancs ?? []).length, error?.message ?? '')
const alvos = [105, 103, 119.22, 7]
for (const l of lancs ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  const deHoje = hist.filter((h) => String(h?.data ?? '').startsWith('2026-12-14'))
  if (deHoje.length === 0 && !alvos.includes(Number(l.valor_pago ?? 0))) continue
  console.log(`${sp(l.updated_at)} | ${l.status} | valor R$ ${brl(l.valor)} | pago R$ ${brl(l.valor_pago ?? 0)} | ${l.pessoa_nome ?? l.pessoa_id ?? '-'} | ${l.descricao} | hist hoje ${JSON.stringify(deHoje)} | ${l.id}`)
}

console.log('\n=== COMPROVANTE TATIANA R$ 50,00 (todas as linhas com msg 8761) ===')
const { data: c8761 } = await s.from('comprovantes_pix').select('*').eq('telegram_message_id', 8761)
for (const c of c8761 ?? []) console.log(JSON.stringify({ chat: c.telegram_chat_id, recebido: sp(c.recebido_em), valor: c.valor, pagador: c.pagador, destinatario: c.destinatario, sistema: c.cliente_sistema, status: c.status, transacao: c.transacao_id, msg: c.telegram_message_id }))

console.log('\n=== COMPROVANTES DO CHAT TERESÓPOLIS HOJE (PIX do dia) ===')
const { data: compT } = await s.from('comprovantes_pix').select('*')
  .eq('telegram_chat_id', CHAT_TERE).gte('recebido_em', '2026-12-14T07:53:44-03:00').order('recebido_em')
let totT = 0
for (const c of compT ?? []) { totT += Number(c.valor ?? 0); console.log(`${sp(c.recebido_em)} | R$ ${brl(c.valor)} | ${c.pagador} → ${c.destinatario} | ${c.cliente_sistema ?? '-'} | ${c.status}`) }
console.log('total bruto do chat Teresópolis hoje: R$', brl(totT), '| comprovantes:', (compT ?? []).length)

console.log('\n=== LANÇAMENTO R$ 7,00 "Venda #19106" ===')
const { data: l7 } = await s.from('lancamentos').select('*').eq('id', '017cdc2b-30f5-49d7-8072-a0f35c50826e').maybeSingle()
console.log(JSON.stringify(l7, null, 1))
const { data: v7 } = await s.from('vendas').select('id, numero, total, status, loja_id, pessoa_id, created_at, caixa_id').eq('numero', 19106)
console.log('vendas com numero 19106:', JSON.stringify(v7, null, 1))
