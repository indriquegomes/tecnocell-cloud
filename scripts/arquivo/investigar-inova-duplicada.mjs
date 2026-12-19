// SÓ LÊ. Explica as duas fichas do INOVA (a ativa com a dívida e a cópia inativa).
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

const ATIVA = '63fcac1fb418e8b1b3a3471e'
const INATIVA = '0dcb7839-1dc6-408d-86c6-b4f4fb7811eb'

for (const id of [ATIVA, INATIVA]) {
  const { data: p } = await s.from('pessoas').select('*').eq('id', id).maybeSingle()
  console.log(`\n=== FICHA ${id} ===`)
  console.log(JSON.stringify({ nome: p?.nome, nome_fantasia: p?.nome_fantasia, tipo: p?.tipo, ativo: p?.ativo, cpf_cnpj: p?.cpf_cnpj,
    chave_pix: p?.chave_pix, telefone: p?.telefone, criado: sp(p?.created_at), atualizado: sp(p?.updated_at) }, null, 1))

  const { data: lanc } = await s.from('lancamentos').select('tipo, status, valor, valor_pago, loja_id').eq('pessoa_id', id)
  const resumo = {}
  for (const l of lanc ?? []) {
    const k = `${l.tipo}/${l.status}`
    resumo[k] = (resumo[k] ?? 0) + Number(l.valor ?? 0)
  }
  console.log('lançamentos por tipo/status (soma dos valores):', JSON.stringify(Object.fromEntries(Object.entries(resumo).map(([k, v]) => [k, Number(v).toFixed(2)]))))
  const pendente = (lanc ?? []).filter((l) => l.tipo === 'pagar' && l.status === 'pendente').reduce((t, l) => t + Number(l.valor ?? 0), 0)
  console.log('dívida em aberto (a pagar, pendente): R$', brl(pendente))

  const { data: notas } = await s.from('notas_entrada').select('id, numero, valor_total, status').eq('fornecedor_id', id)
  console.log('notas de entrada:', (notas ?? []).length, '| soma R$', brl((notas ?? []).reduce((t, n) => t + Number(n.valor_total ?? 0), 0)))

  const { data: chaves } = await s.from('pessoa_chaves_pix').select('chave, favorecido, ativo').eq('pessoa_id', id)
  console.log('chaves PIX:', JSON.stringify(chaves ?? []))

  const { data: vendas } = await s.from('vendas').select('id', { count: 'exact', head: true }).eq('pessoa_id', id)
  console.log('vendas com esse cliente:', vendas ? 'sim' : 'não')
}

console.log('\n=== DÍVIDA DO INOVA POR LINHA (as duas lojas) ===')
const { data: pend } = await s.from('lancamentos').select('id, valor, valor_pago, status, descricao, data_vencimento, loja_id, categoria, historico_pagamentos')
  .eq('pessoa_id', ATIVA).eq('tipo', 'pagar').eq('status', 'pendente').order('data_vencimento')
for (const l of pend ?? []) {
  const loja = l.loja_id === '81791d01-dc4a-485c-bbb8-f2b4cda6731c' ? 'Teresópolis' : l.loja_id === 'e41aa9ea-820d-44d2-a04a-2e4ecf8b0946' ? 'Petrópolis' : String(l.loja_id ?? '-')
  console.log(` ${loja} | venc ${String(l.data_vencimento ?? '').slice(0, 10)} | R$ ${brl(l.valor)} | pago ${brl(l.valor_pago ?? 0)} | ${String(l.descricao ?? '').slice(0, 90)}`)
}
console.log('TOTAL em aberto: R$', brl((pend ?? []).reduce((t, l) => t + Number(l.valor ?? 0), 0)))

console.log('\n=== pagamentos já feitos ao INOVA (historico_pagamentos das notas) ===')
const { data: todas } = await s.from('lancamentos').select('descricao, valor, valor_pago, status, historico_pagamentos')
  .eq('pessoa_id', ATIVA).eq('tipo', 'pagar').order('data_vencimento')
let pago = 0
for (const l of todas ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  for (const h of hist) pago += Number(h?.valor ?? 0)
}
console.log('soma do historico de abatimentos/pagamentos (todas as linhas): R$', brl(pago))
