// SÓ LÊ. Cadastro do ADL, dívida e notas, comprovantes de PIX de hoje.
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

const { data: p } = await s.from('pessoas').select('*').eq('id', '69d6bb5139449d9509f24978').maybeSingle()
console.log('=== cadastro pessoa_id do pagamento de 5.196,80 ===')
console.log(JSON.stringify({ id: p?.id, nome: p?.nome, cpf: p?.cpf, cnpj: p?.cnpj, tipo: p?.tipo, eh_fornecedor: p?.eh_fornecedor, ativo: p?.ativo, loja_id: p?.loja_id }, null, 1))

// status das notas
const { data: todasNotas } = await s.from('notas_entrada').select('status').limit(500)
const contagem = {}
for (const n of todasNotas ?? []) contagem[n.status] = (contagem[n.status] ?? 0) + 1
console.log('\n=== status das notas_entrada ===', JSON.stringify(contagem))

// notas desse fornecedor
const { data: notas } = await s.from('notas_entrada')
  .select('id, numero, data_emissao, valor_total, valor_pago, status, fornecedor_id, loja_id, created_at')
  .eq('fornecedor_id', '69d6bb5139449d9509f24978').order('data_emissao', { ascending: false }).limit(25)
console.log('\n=== notas do fornecedor ===', (notas ?? []).length)
let abertoTotal = 0
for (const n of notas ?? []) {
  const aberto = (Number(n.valor_total) || 0) - (Number(n.valor_pago) || 0)
  if (n.status !== 'cancelada') abertoTotal += aberto
  console.log(`nº ${n.numero ?? '-'} | emissão ${String(n.data_emissao ?? '').slice(0, 10)} | ${n.status} | total R$ ${brl(n.valor_total)} | pago R$ ${brl(n.valor_pago)} | aberto R$ ${brl(aberto)} | loja ${String(n.loja_id ?? '').slice(0, 8)} | ${n.id}`)
}
console.log('aberto total (notas não canceladas):', brl(abertoTotal))

// dívida pelo app: lançamentos pendentes de mercadoria do fornecedor
const { data: pend } = await s.from('lancamentos').select('id, tipo, valor, valor_pago, status, descricao, categoria, loja_id, data_vencimento')
  .eq('pessoa_id', '69d6bb5139449d9509f24978').eq('tipo', 'pagar').neq('status', 'cancelado').limit(300)
let pendAberto = 0
for (const l of pend ?? []) if (l.status !== 'pago') pendAberto += (Number(l.valor) || 0) - (Number(l.valor_pago) || 0)
console.log('\ncontas a pagar do fornecedor (não canceladas):', (pend ?? []).length, '· aberto R$', brl(pendAberto))

// comprovantes de PIX das últimas 24h
const { data: comps } = await s.from('comprovantes_pix').select('*')
  .gte('created_at', '2026-12-13T00:00:00-03:00').order('created_at', { ascending: false }).limit(40)
console.log('\n=== comprovantes_pix desde 13/12 ===', (comps ?? []).length)
for (const c of comps ?? []) {
  const linha = JSON.stringify(c)
  console.log(`${sp(c.created_at)} | ${linha.slice(0, 400)}`)
}
