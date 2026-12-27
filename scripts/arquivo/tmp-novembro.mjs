// Descartável: números de novembro para o fechamento (só leitura).
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = {}
for (const l of fs.readFileSync('.env.local', 'utf8').split('\n')) {
  const i = l.indexOf('=')
  if (i > 0 && !l.trim().startsWith('#')) env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, '')
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)
const LOJAS = { '81791d01-dc4a-485c-bbb8-f2b4cda6731c': 'Teresópolis', 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946': 'Petrópolis' }
const ini = '2026-11-01T00:00:00-03:00', fim = '2026-12-01T00:00:00-03:00'

async function pega(tabela, cols, filtros, ordem = 'id') {
  const out = []
  for (let off = 0; ; off += 1000) {
    let q = sb.from(tabela).select(cols).order(ordem).range(off, off + 999)
    for (const [k, op, v] of filtros) q = op === 'gte' ? q.gte(k, v) : op === 'lt' ? q.lt(k, v) : q.eq(k, v)
    const { data, error } = await q
    if (error) throw new Error(`${tabela}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}
const brl = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// caixas do mês
const caixas = await pega('caixas', 'id, loja_id, valor_abertura, valor_fechamento, aberto_em, fechado_em, status', [['aberto_em', 'gte', ini], ['aberto_em', 'lt', fim]])
console.log('CAIXAS DE NOVEMBRO')
for (const [id, nome] of Object.entries(LOJAS)) {
  const c = caixas.filter((x) => x.loja_id === id)
  const fechados = c.filter((x) => x.status === 'fechado')
  const somaFech = fechados.reduce((s, x) => s + Number(x.valor_fechamento ?? 0), 0)
  console.log(`${nome}: ${c.length} caixas (${fechados.length} fechados) · soma contada ${brl(somaFech)}`)
}
// despesas pagas no mês (competência = data_pagamento) e pendentes com vencimento no mês
const lanc = await pega('lancamentos', 'id,tipo,valor,valor_pago,status,data_pagamento,data_vencimento,categoria', [['data_vencimento', 'gte', '2026-11-01'], ['data_vencimento', 'lt', '2026-12-01']])
const pagos = lanc.filter((l) => l.status === 'pago')
const pagarPago = pagos.filter((l) => l.tipo === 'pagar').reduce((s, l) => s + Number(l.valor_pago ?? l.valor ?? 0), 0)
const receberPago = pagos.filter((l) => l.tipo === 'receber').reduce((s, l) => s + Number(l.valor_pago ?? l.valor ?? 0), 0)
const pend = lanc.filter((l) => l.status === 'pendente')
const pagarPend = pend.filter((l) => l.tipo === 'pagar').reduce((s, l) => s + Number(l.valor ?? 0) - Number(l.valor_pago ?? 0), 0)
const receberPend = pend.filter((l) => l.tipo === 'receber').reduce((s, l) => s + Number(l.valor ?? 0) - Number(l.valor_pago ?? 0), 0)
console.log(`\nCONTAS COM VENCIMENTO EM NOVEMBRO`)
console.log(`pago a pagar: ${brl(pagarPago)} · pago a receber: ${brl(receberPago)}`)
console.log(`ainda aberto a pagar: ${brl(pagarPend)} (${pend.filter((l) => l.tipo === 'pagar').length} linhas) · a receber: ${brl(receberPend)} (${pend.filter((l) => l.tipo === 'receber').length})`)
// perdas/ajustes de estoque do mês
try {
  const movs = await pega('movimentacoes_estoque', 'id,tipo,operacao,quantidade,created_at,deposito_id', [['created_at', 'gte', ini], ['created_at', 'lt', fim]])
  const agrupa = {}
  for (const m of movs) agrupa[m.operacao ?? m.tipo] = (agrupa[m.operacao ?? m.tipo] ?? 0) + Number(m.quantidade ?? 0)
  console.log('\nESTOQUE — movimentos de novembro:', agrupa)
} catch (e) { console.log('\nestoque:', e.message) }
