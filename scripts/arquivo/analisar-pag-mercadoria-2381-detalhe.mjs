// SÓ LÊ. Detalhe do lançamento R$ 2.381,00 (ADL, tipo receber) e o que existe em volta:
// linhas criadas no mesmo instante, caixa do dia em Teresópolis, movimentos do caixa.
// Uso: node scripts/analisar-pag-mercadoria-2381-detalhe.mjs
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
const ID = '0c6a5374-7077-46ef-b500-5853cf3f7687'

const { data: l, error } = await s.from('lancamentos').select('*').eq('id', ID).maybeSingle()
if (error) throw new Error(error.message)
console.log('=== LINHA COMPLETA ===')
console.log(JSON.stringify(l, null, 1))

// linhas criadas entre 08:50 e 09:10 de hoje (SP = UTC-3) — 11:50 a 12:10 UTC
const { data: perto } = await s.from('lancamentos')
  .select('id, tipo, status, valor, descricao, pessoa_nome, pessoa_id, forma_pagamento, categoria, loja_id, created_at, data_pagamento')
  .gte('created_at', '2026-12-14T11:40:00Z').lte('created_at', '2026-12-14T12:20:00Z')
  .order('created_at')
console.log('\n=== LANÇAMENTOS CRIADOS ENTRE 08:40 E 09:20 (SP) DE HOJE ===')
for (const x of perto ?? []) {
  console.log(`${sp(x.created_at)} | ${x.tipo} | ${x.status} | R$ ${brl(x.valor)} | ${x.forma_pagamento ?? '-'} | ${x.pessoa_nome ?? x.pessoa_id ?? '-'} | cat ${x.categoria ?? '-'} | ${x.descricao} | ${x.loja_id?.slice(0, 8)} | ${x.id}`)
}

// caixa de Teresópolis de hoje
const { data: caixas } = await s.from('caixas')
  .select('id, loja_id, aberto_em, fechado_em, valor_abertura, valor_fechamento, status, pix_resolucao, operador_id, fechado_por')
  .eq('loja_id', '81791d01-dc4a-485c-bbb8-f2b4cda6731c')
  .gte('aberto_em', '2026-12-13T00:00:00-03:00')
  .order('aberto_em', { ascending: false }).limit(5)
console.log('\n=== CAIXAS TERESÓPOLIS (13/12 em diante) ===')
for (const c of caixas ?? []) {
  console.log(JSON.stringify({ id: c.id, aberto: sp(c.aberto_em), fechado: sp(c.fechado_em), abertura: c.valor_abertura, fechamento: c.valor_fechamento, status: c.status, pix: c.pix_resolucao }, null, 1))
}

// movimentos de caixa com 2.381 hoje
const { data: movs } = await s.from('movimentos_caixa')
  .select('*').gte('valor', 2380.99).lte('valor', 2381.01)
  .gte('created_at', '2026-12-01T00:00:00-03:00')
console.log('\n=== movimentos_caixa de R$ 2.381,00 (desde 01/12) ===')
for (const m of movs ?? []) console.log(JSON.stringify(m))

// ADL: cadastro e lançamentos de hoje
const { data: adl } = await s.from('pessoas').select('id, nome, cnpj, cpf, fornecedor, ativo').or('nome.ilike.%ADL%,nome.ilike.%ARMAÇÃO%').limit(10)
console.log('\n=== cadastros ADL ===')
for (const p of adl ?? []) console.log(JSON.stringify(p))
