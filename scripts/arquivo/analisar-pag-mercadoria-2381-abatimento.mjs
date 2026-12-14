// SÓ LÊ. O que o pagamento de 5.196,80 (ADL, hoje 08:29) abateu, e a dívida do ADL agora.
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
const ADL = '69d6bb5139449d9509f24978'

const { data: abatidos } = await s.from('lancamentos')
  .select('id, valor, valor_pago, status, descricao, data_vencimento, updated_at, historico_pagamentos, loja_id')
  .eq('pessoa_id', ADL).gte('updated_at', '2026-12-13T00:00:00-03:00')
  .order('updated_at', { ascending: false }).limit(40)
console.log('=== linhas do ADL mexidas desde 13/12 ===', (abatidos ?? []).length)
for (const l of abatidos ?? []) console.log(`${sp(l.updated_at)} | ${l.status} | R$ ${brl(l.valor)} | ${l.descricao} | hist ${JSON.stringify(l.historico_pagamentos)} | ${l.id}`)

const { data: pend } = await s.from('lancamentos')
  .select('id, valor, valor_pago, status, descricao, data_vencimento, loja_id, categoria')
  .eq('pessoa_id', ADL).eq('tipo', 'pagar').eq('status', 'pendente').order('data_vencimento').limit(200)
console.log('\n=== dívida ADL pendente (por vencimento) ===', (pend ?? []).length)
let total = 0
for (const l of pend ?? []) { total += Number(l.valor) || 0; console.log(`venc ${String(l.data_vencimento ?? '').slice(0, 10)} | R$ ${brl(l.valor)} | ${l.descricao} | loja ${String(l.loja_id ?? '').slice(0, 8)} | ${l.id}`) }
console.log('TOTAL pendente R$', brl(total))

// contas (para saber qual conta o 5.196,80 usou)
const { data: contas } = await s.from('contas').select('id, nome, ativo').eq('ativo', true)
console.log('\n=== contas ativas ===')
for (const c of contas ?? []) console.log(`${c.id} | ${c.nome}`)
