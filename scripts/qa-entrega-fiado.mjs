// MEDIÇÃO READ-ONLY (nada é gravado): quanto do "fiado" e da "devolução" do mês
// nasceu de venda com ENTREGA (motoboy) e não de crédito de verdade.
// Uso: node scripts/qa-entrega-fiado.mjs 2026-12-01 2026-12-31
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const [de = '2026-12-01', ate = '2026-12-31'] = process.argv.slice(2)
const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const PAGINA = 1000
async function tudo(fazer) {
  const out = []
  for (let from = 0; from < 500000; from += PAGINA) {
    const { data, error } = await fazer(from, from + PAGINA - 1)
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) break
    out.push(...data)
    if (data.length < PAGINA) break
  }
  return out
}

const vendas = await tudo((from, to) => s.from('vendas')
  .select('id, numero, total, status, tipo_entrega, created_at, deposito_id')
  .gte('created_at', `${de}T00:00:00-03:00`).lte('created_at', `${ate}T23:59:59-03:00`)
  .order('id').range(from, to))

const porId = new Map(vendas.map((v) => [v.id, v]))
const entrega = vendas.filter((v) => v.tipo_entrega === 'entrega')
const retirada = vendas.filter((v) => v.tipo_entrega !== 'entrega')

async function lancamentosDe(ids) {
  const out = []
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200)
    const ls = await tudo((from, to) => s.from('lancamentos')
      .select('id, tipo, status, valor, valor_pago, categoria, venda_id, created_at, data_pagamento, data_vencimento')
      .in('venda_id', chunk).order('id').range(from, to))
    out.push(...ls)
  }
  return out
}
async function devolucoesDe(ids) {
  const out = []
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200)
    const ds = await tudo((from, to) => s.from('devolucoes')
      .select('id, venda_id, valor_total, tipo_credito, created_at')
      .in('venda_id', chunk).order('id').range(from, to))
    out.push(...ds)
  }
  return out
}

const dia = (iso) => (iso ? String(iso).slice(0, 10) : null)
const dinheiro = (n) => (Math.round((n ?? 0) * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })

const lEntrega = await lancamentosDe(entrega.map((v) => v.id))
const lRetirada = await lancamentosDe(retirada.map((v) => v.id))
const dEntrega = await devolucoesDe(entrega.map((v) => v.id))
const dRetirada = await devolucoesDe(retirada.map((v) => v.id))

const fiado = (ls) => ls.filter((l) => l.tipo === 'receber')
const comb = (ls) => fiado(ls).filter((l) => l.categoria === 'Combinado na entrega')

function resumo(nome, vs, ls, ds) {
  const f = fiado(ls)
  const c = comb(ls)
  const quitadoMesmoDia = c.filter((l) => dia(l.data_pagamento) === dia(porId.get(l.venda_id)?.created_at))
  const devs = ds
  const devCancelaFiado = devs.filter((d) => d.tipo_credito === 'cancelamento_fiado')
  const soma = (arr, k) => arr.reduce((t, x) => t + (x[k] ?? 0), 0)
  console.log(`\n=== ${nome} ===`)
  console.log(`vendas: ${vs.length} | total R$ ${dinheiro(soma(vs, 'total'))}`)
  console.log(`fiado nascido nessas vendas: ${f.length} notas | R$ ${dinheiro(soma(f, 'valor'))}`)
  console.log(`  das quais marcadas "Combinado na entrega": ${c.length} | R$ ${dinheiro(soma(c, 'valor'))}`)
  console.log(`  "Combinado na entrega" quitado no MESMO dia: ${quitadoMesmoDia.length} | R$ ${dinheiro(soma(quitadoMesmoDia, 'valor'))}`)
  console.log(`  "Combinado na entrega" ainda pendente: ${c.filter((l) => l.status === 'pendente').length} | R$ ${dinheiro(c.filter((l) => l.status === 'pendente').reduce((t, l) => t + ((l.valor ?? 0) - (l.valor_pago ?? 0)), 0))}`)
  console.log(`  fiado SEM a marcação: ${f.length - c.length} | R$ ${dinheiro(soma(f, 'valor') - soma(c, 'valor'))}`)
  console.log(`devoluções dessas vendas: ${devs.length} | R$ ${dinheiro(soma(devs, 'valor_total'))}`)
  console.log(`  por motivo: ${JSON.stringify(devs.reduce((m, d) => ({ ...m, [d.tipo_credito ?? 'nulo']: (m[d.tipo_credito ?? 'nulo'] ?? 0) + 1 }), {}))}`)
  console.log(`  cancelamento_fiado: ${devCancelaFiado.length} | R$ ${dinheiro(soma(devCancelaFiado, 'valor_total'))}`)
}

resumo('ENTREGA (motoboy)', entrega, lEntrega, dEntrega)
resumo('RETIRADA (balcão)', retirada, lRetirada, dRetirada)

// fiado nascido e quitado no MESMO dia, com ou sem marcação — o "fiado de mentira"
function mesmoDia(nome, vs, ls) {
  const f = fiado(ls)
  const mesmo = f.filter((l) => dia(l.data_pagamento) === dia(porId.get(l.venda_id)?.created_at))
  const soma = (arr) => arr.reduce((t, x) => t + (x.valor ?? 0), 0)
  const horas = mesmo.map((l) => (new Date(l.data_pagamento).getTime() - new Date(porId.get(l.venda_id).created_at).getTime()) / 3600000)
  horas.sort((a, b) => a - b)
  console.log(`\n[${nome}] fiado quitado no MESMO dia: ${mesmo.length}/${f.length} notas | R$ ${dinheiro(soma(mesmo))}`)
  if (horas.length) console.log(`  horas até a quitação: mediana ${horas[Math.floor(horas.length / 2)].toFixed(1)}h | 90% em até ${horas[Math.floor(horas.length * 0.9)].toFixed(1)}h`)
  console.log(`  fiado que segue pendente: ${f.filter((l) => l.status === 'pendente').length} | R$ ${dinheiro(f.filter((l) => l.status === 'pendente').reduce((t, l) => t + ((l.valor ?? 0) - (l.valor_pago ?? 0)), 0))}`)
  console.log(`  fiado cancelado: ${f.filter((l) => l.status === 'cancelado').length} | R$ ${dinheiro(soma(f.filter((l) => l.status === 'cancelado')))}`)
}
mesmoDia('ENTREGA', entrega, lEntrega)
mesmoDia('RETIRADA', retirada, lRetirada)

// CONSOLIDADO: tudo que está marcado "Combinado na entrega" no mês (entrega + retirada)
const todosComb = comb([...lEntrega, ...lRetirada])
const somaV = (arr) => arr.reduce((t, x) => t + (x.valor ?? 0), 0)
const somaR = (arr) => arr.reduce((t, x) => t + Math.max(0, (x.valor ?? 0) - (x.valor_pago ?? 0)), 0)
console.log(`\n=== CONSOLIDADO "Combinado na entrega" (as duas origens) ===`)
console.log(`notas: ${todosComb.length} | R$ ${dinheiro(somaV(todosComb))}`)
for (const st of ['pendente', 'pago', 'cancelado']) {
  const a = todosComb.filter((l) => l.status === st)
  console.log(`  ${st}: ${a.length} | R$ ${dinheiro(somaV(a))}${st === 'pendente' ? ` em aberto R$ ${dinheiro(somaR(a))}` : ''}`)
}
const aindaAbertas = todosComb.filter((l) => l.status === 'pendente' && somaR([l]) > 0.01)
const vencer = aindaAbertas.filter((l) => dia(l.data_vencimento) && dia(l.data_vencimento) < '2026-12-23')
console.log(`  pendente e já vencido: ${vencer.length} | R$ ${dinheiro(somaR(vencer))}`)

// clientes com "combinado na entrega" quitado no mesmo dia: quantos são clientes
// que têm permite_fiado = true (fiado liberado de verdade)?
const vendaCombinada = [...new Set(todosComb.map((l) => l.venda_id))]
const pessoaDaVenda = new Map()
for (let i = 0; i < vendaCombinada.length; i += 200) {
  const { data } = await s.from('vendas').select('id, pessoa_id').in('id', vendaCombinada.slice(i, i + 200))
  for (const v of data ?? []) pessoaDaVenda.set(v.id, v.pessoa_id)
}
const pessoas = [...new Set([...pessoaDaVenda.values()].filter(Boolean))]
const permite = new Map()
for (let i = 0; i < pessoas.length; i += 200) {
  const { data } = await s.from('pessoas').select('id, permite_fiado').in('id', pessoas.slice(i, i + 200))
  for (const p of data ?? []) permite.set(p.id, !!p.permite_fiado)
}
let sim = 0, nao = 0, semCadastro = 0
for (const l of todosComb) {
  const p = pessoaDaVenda.get(l.venda_id)
  if (!p) { semCadastro++; continue }
  if (permite.get(p)) sim++; else nao++
}
console.log(`\n"Combinado na entrega" x cadastro do cliente: fiado liberado ${sim} | sem fiado liberado ${nao} | venda sem cliente ${semCadastro}`)
