// SÓ LÊ. Procura o lançamento de R$ 2.381,00 "PAGAMENTO DE MERCADORIA" que o dono
// disse ter entrado como PIX, e mostra tudo em volta (caixa, movimentos, nota).
// Uso: node scripts/analisar-pag-mercadoria-2381.mjs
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

// 1) lançamentos com valor perto de 2.381,00
const { data: porValor, error: e1 } = await s.from('lancamentos')
  .select('*').gte('valor', 2380.99).lte('valor', 2381.01).order('created_at', { ascending: false }).limit(50)
if (e1) throw new Error(e1.message)
console.log('=== lançamentos com valor 2.381,00:', (porValor ?? []).length)
for (const l of porValor ?? []) {
  const { data: pess } = l.pessoa_id ? await s.from('pessoas').select('nome').eq('id', l.pessoa_id).maybeSingle() : { data: null }
  const { data: conta } = l.conta_id ? await s.from('contas').select('nome').eq('id', l.conta_id).maybeSingle() : { data: null }
  const { data: cat } = l.categoria_id ? await s.from('categorias').select('nome').eq('id', l.categoria_id).maybeSingle() : { data: null }
  console.log(JSON.stringify({
    id: l.id, tipo: l.tipo, status: l.status, valor: l.valor, valor_pago: l.valor_pago,
    descricao: l.descricao, pessoa_id: l.pessoa_id, pessoa_nome: l.pessoa_nome, pessoa_cadastro: pess?.nome ?? null,
    categoria: cat?.nome ?? null, subcategoria: l.subcategoria, conta: conta?.nome ?? null,
    loja_id: l.loja_id, forma_pagamento: l.forma_pagamento, venc: l.data_vencimento, pag: l.data_pagamento,
    competencia: l.data_competencia, criado: sp(l.created_at), venda_id: l.venda_id ?? null,
    nota_id: l.nota_entrada_id ?? null, historico: l.historico_pagamentos ?? null,
  }, null, 1))
}

// 2) qualquer lançamento cuja descrição cite PAGAMENTO DE MERCADORIA com valor alto recente
const { data: porTexto, error: e2 } = await s.from('lancamentos')
  .select('id, tipo, status, valor, valor_pago, descricao, pessoa_nome, pessoa_id, forma_pagamento, created_at, data_pagamento, loja_id')
  .ilike('descricao', '%PAGAMENTO DE MERCADORIA%')
  .gte('created_at', '2026-11-01T00:00:00-03:00')
  .order('created_at', { ascending: false }).limit(60)
if (e2) throw new Error(e2.message)
console.log('\n=== descrição PAGAMENTO DE MERCADORIA desde 01/11:', (porTexto ?? []).length)
for (const l of porTexto ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? '-'} | ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? l.pessoa_id ?? '-'} | ${l.descricao} | id ${l.id}`)
}

// 3) descrição com "Recebido"
const { data: porRecebido, error: e3 } = await s.from('lancamentos')
  .select('id, tipo, status, valor, valor_pago, descricao, pessoa_nome, forma_pagamento, created_at')
  .ilike('descricao', '%Recebido%')
  .gte('created_at', '2026-11-01T00:00:00-03:00')
  .order('created_at', { ascending: false }).limit(40)
if (e3) throw new Error(e3.message)
console.log('\n=== descrição com Recebido desde 01/11:', (porRecebido ?? []).length)
for (const l of porRecebido ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? '-'} | ${l.descricao} | id ${l.id}`)
}
