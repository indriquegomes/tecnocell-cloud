// SÓ LÊ. Contexto do caixa e do cadastro do ADL para o lançamento de R$ 2.381,00.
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

const { data: caixa } = await s.from('caixas').select('*').eq('id', 'c98bee9f-1589-49b4-a833-639b77ad6a69').maybeSingle()
console.log('=== CAIXA do movimento ===')
console.log(JSON.stringify({ id: caixa?.id, loja: caixa?.loja_id, aberto: sp(caixa?.aberto_em), fechado: sp(caixa?.fechado_em),
  abertura: caixa?.valor_abertura, fechamento: caixa?.valor_fechamento, status: caixa?.status,
  pix_resolucao: caixa?.pix_resolucao, operador: caixa?.operador_id }, null, 1))

const { data: operador } = await s.from('perfis').select('id, nome, username, is_master').eq('id', '4b6fe389-0c65-4af9-9dbd-b4f788e2b6c0').maybeSingle()
console.log('\n=== quem lançou (criado_por) ===', JSON.stringify(operador))

// movimentos do caixa de hoje (Teresópolis)
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', 'c98bee9f-1589-49b4-a833-639b77ad6a69')
  .order('created_at').limit(200)
console.log('\n=== movimentos do caixa de hoje ===', (movs ?? []).length)
for (const m of movs ?? []) {
  console.log(`${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento ?? '-'} | R$ ${brl(m.valor)} | ${m.motivo ?? '-'} | origem ${m.origem ?? '-'} | lanc ${m.lancamento_id ?? '-'}`)
}

// cadastro do ADL
const { data: pessoas } = await s.from('pessoas').select('id, nome, cpf, cnpj, tipo, ativo').ilike('nome', '%ADL%').limit(10)
console.log('\n=== cadastros com ADL no nome ===')
for (const p of pessoas ?? []) console.log(JSON.stringify(p))

// pagamentos de mercadoria do ADL de hoje (pagar)
const { data: hojeAdl } = await s.from('lancamentos').select('*')
  .gt('valor', 0).gte('created_at', '2026-12-14T00:00:00-03:00')
  .ilike('pessoa_nome', '%ADL%').order('created_at')
console.log('\n=== linhas de ADL de hoje ===', (hojeAdl ?? []).length)
for (const l of hojeAdl ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? '-'} | cat ${l.categoria ?? '-'} | pessoa_id ${l.pessoa_id ?? '-'} | conta ${l.conta_id ?? '-'} | forma ${l.forma_pagamento ?? '-'} | ${l.descricao} | ${l.id}`)
}

// notas de entrada do ADL em aberto
const { data: notas } = await s.from('notas_entrada').select('id, numero, data_emissao, valor_total, valor_pago, status, fornecedor_id, loja_id')
  .eq('status', 'recebida').order('data_emissao', { ascending: false }).limit(30)
console.log('\n=== notas de entrada recebidas (últimas 30) ===')
for (const n of notas ?? []) {
  const aberto = (Number(n.valor_total) || 0) - (Number(n.valor_pago) || 0)
  console.log(`nº ${n.numero ?? '-'} | ${String(n.data_emissao ?? '').slice(0, 10)} | total R$ ${brl(n.valor_total)} | pago R$ ${brl(n.valor_pago)} | aberto R$ ${brl(aberto)} | forn ${n.fornecedor_id?.slice(0, 8) ?? '-'} | loja ${n.loja_id?.slice(0, 8)} | ${n.id}`)
}
