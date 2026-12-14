// SÓ LÊ (parte 2). Fecha as três dúvidas do grupo de Teresópolis de 14/12.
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
const CHAT_TERE = -5518480222

// 1) comprovantes do chat Teresópolis hoje
const { data: compT } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em, transacao_id')
  .eq('telegram_chat_id', CHAT_TERE).gte('recebido_em', '2026-12-14T07:53:44-03:00').order('recebido_em')
console.log('=== comprovantes chat TERESÓPOLIS hoje:', (compT ?? []).length, 'total R$', brl((compT ?? []).reduce((t, c) => t + Number(c.valor ?? 0), 0)))
for (const c of compT ?? []) console.log(` ${sp(c.recebido_em)} | R$ ${brl(c.valor)} | ${c.pagador} → ${c.destinatario} | ${c.cliente_sistema ?? '-'} | ${c.status}`)

// 2) venda 19106
const { data: v7 } = await s.from('vendas').select('id, numero, total, status, loja_id, pessoa_id, created_at, caixa_id, forma_pagamento_id')
  .eq('numero', 19106)
console.log('\n=== vendas numero 19106 (qualquer loja) ===', JSON.stringify(v7, null, 1))
if (v7?.[0]) {
  const { data: pv } = await s.from('pagamentos_venda').select('*, formas_pagamento(nome, tipo)').eq('venda_id', v7[0].id)
  console.log('pagamentos:', JSON.stringify(pv, null, 1))
  const { data: it } = await s.from('itens_venda').select('descricao, quantidade, valor_unitario, valor_total, produto_id').eq('venda_id', v7[0].id)
  console.log('itens:', JSON.stringify(it, null, 1))
}

// 3) crédito de cliente: Tati cell
const { data: tabs } = await s.from('information_schema.tables' in {} ? 'x' : 'configuracoes').select('chave').limit(1)
const { data: creds } = await s.from('creditos_clientes').select('*').order('created_at', { ascending: false }).limit(1).then((r) => r, (e) => ({ data: null, error: e }))
console.log('\ncreditos_clientes ok?', creds ? 'sim' : 'tabela diferente')

// 4) linhas de desconto / perda de hoje em Teresópolis (ELMO)
const { data: desc } = await s.from('lancamentos').select('id, tipo, status, valor, categoria, subcategoria, pessoa_nome, descricao, created_at')
  .eq('loja_id', '81791d01-dc4a-485c-bbb8-f2b4cda6731c').gte('created_at', '2026-12-14T00:00:00-03:00')
  .or('categoria.ilike.%desconto%,categoria.ilike.%perda%,descricao.ilike.%desconto%')
console.log('\n=== descontos/perdas de hoje (Teresópolis) ===', (desc ?? []).length)
for (const d of desc ?? []) console.log(`${sp(d.created_at)} | ${d.tipo} | ${d.status} | R$ ${brl(d.valor)} | ${d.pessoa_nome ?? '-'} | ${d.categoria}/${d.subcategoria ?? '-'} | ${d.descricao}`)
