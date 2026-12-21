// CONSERTA O PIX DO CAIXA DE TERESÓPOLIS DE 19/12/2026 (caixa 4ff768a1, ainda aberto):
//
// 1. LOJA CAMPISTA (WILLIAM FERNANDES DE MORAES) pagou R$ 1.300,00 por PIX às 14:35 e a
//    loja baixou 15 fiados dele às 14:36 somando os mesmos R$ 1.300,00 marcados como
//    DINHEIRO. Os 15 movimentos e as 15 linhas do histórico passam para PIX.
// 2. PONTO DIGITAL não pagou nada em PIX: o recebimento de R$ 14,00 das 13:42 foi lançado
//    em PIX e era dinheiro. Movimento e histórico passam para Dinheiro.
// 3. NATHAN DELTA: R$ 65,00 do PIX de R$ 967,00 das 10:09 ficaram sem baixa. Entram em
//    PIX nos fiados mais antigos em aberto da loja (FIFO): #18106 R$ 4,00, #19578
//    R$ 49,63 e #19611 R$ 11,37 — total R$ 65,00.
// 4. O comprovante de R$ 232,00 do PH CELL (apagado, recebido 09:17) é o PIX de 18/12
//    21:36 já baixado em 18/12 (214,00 + 14,00 + 4,00 = 232,00): não se lança nada.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/consertar-caixa-tere-19-12-pix.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const CAIXA = '4ff768a1-b210-4cf4-9010-995179697aeb'
const LOJA = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const MOV_PONTO = '714bc7c4-9126-447c-85a9-1e7576f95d16'
const LANC_PONTO = 'cb360766-81a4-4275-900c-06c18dd5ca5a'
const NATHAN = [
  { lanc: '1a0b0d95-32cc-4e92-bf4e-c54bb9e8a023', valor: 4.00 },   // Fiado #18106
  { lanc: '40f58ee5-666f-4002-8b47-e06579f2136c', valor: 49.63 },  // Fiado #19578 (falta)
  { lanc: '77ce26c0-17d8-4065-9dc5-693ea39a9642', valor: 11.37 },  // Fiado #19611 (parcial)
]

const { data: caixa } = await s.from('caixas').select('id, status, valor_abertura').eq('id', CAIXA).maybeSingle()
if (!caixa) throw new Error('caixa não existe')
console.log('caixa:', JSON.stringify(caixa))
if (caixa.status !== 'aberto') throw new Error('caixa não está aberto — pare e confira')

// ── LOJA CAMPISTA: as 15 baixas em dinheiro ─────────────────────────────────
const { data: movsCampista } = await s.from('movimentos_caixa')
  .select('*').eq('caixa_id', CAIXA).like('motivo', '%LOJA CAMPISTA%').order('created_at')
const somaCamp = (movsCampista ?? []).reduce((t, m) => t + Number(m.valor ?? 0), 0)
console.log('\nLOJA CAMPISTA em dinheiro:', (movsCampista ?? []).length, 'movimentos, R$', brl(somaCamp))
for (const m of movsCampista ?? []) console.log(`  ${m.id} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | lanc ${m.lancamento_id}`)
if (Math.abs(somaCamp - 1300) > 0.005) throw new Error('a soma das baixas da LOJA CAMPISTA não é R$ 1.300,00 — pare')

const { data: pontual } = await s.from('movimentos_caixa').select('*').eq('id', MOV_PONTO).maybeSingle()
const { data: pontLanc } = await s.from('lancamentos').select('id, descricao, valor, valor_pago, historico_pagamentos').eq('id', LANC_PONTO).maybeSingle()
console.log('\nPONTO DIGITAL:', JSON.stringify(pontual))
console.log('  fiado:', JSON.stringify(pontLanc))
if (!pontual || pontual.forma_pagamento !== 'PIX' || Number(pontual.valor) !== 14) throw new Error('movimento do PONTO DIGITAL fora do esperado — pare')

const lancIds = (movsCampista ?? []).map((m) => m.lancamento_id).filter(Boolean)
const { data: lancsCampista } = await s.from('lancamentos').select('id, descricao, valor, valor_pago, status, historico_pagamentos').in('id', lancIds)
console.log('\nlançamentos da LOJA CAMPISTA:', (lancsCampista ?? []).length)
for (const l of lancsCampista ?? []) console.log(`  ${l.descricao} | R$ ${brl(l.valor)} | pago R$ ${brl(l.valor_pago)} | ${l.status} | hist ${JSON.stringify(l.historico_pagamentos)}`)

console.log('\nNATHAN DELTA — baixas novas em PIX (FIFO):')
for (const n of NATHAN) {
  const { data: l } = await s.from('lancamentos').select('descricao, valor, valor_pago, status').eq('id', n.lanc).maybeSingle()
  console.log(`  ${l?.descricao} | R$ ${brl(n.valor)} | falta hoje R$ ${brl(Number(l?.valor ?? 0) - Number(l?.valor_pago ?? 0))} | ${l?.status}`)
}

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-caixa-tere-19-12-pix-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  movimentos_campista_antes: movsCampista ?? [],
  lancamentos_campista_antes: lancsCampista ?? [],
  movimento_ponto_antes: pontual,
  lancamento_ponto_antes: pontLanc,
  DESFAZER: 'devolver forma_pagamento PIX->Dinheiro nos movimentos/históricos da LOJA CAMPISTA, Dinheiro->PIX no PONTO DIGITAL, e apagar as baixas/movimentos do NATHAN listados no backup',
}, null, 1))

// 1. LOJA CAMPISTA -> PIX
{
  const ids = (movsCampista ?? []).map((m) => m.id)
  const { error } = await s.from('movimentos_caixa').update({ forma_pagamento: 'PIX' }).in('id', ids)
  if (error) throw new Error('LOJA CAMPISTA movimentos: ' + error.message)
  console.log('\nLOJA CAMPISTA: 15 movimentos passados para PIX')
  for (const l of lancsCampista ?? []) {
    const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
    let mudou = 0
    const novo = hist.map((h) => {
      if (String(h?.forma ?? '').toLowerCase() !== 'dinheiro') return h
      if (!String(h?.data ?? '').startsWith('2026-12-19T17:36')) return h
      mudou++
      return { ...h, forma: 'PIX' }
    })
    if (!mudou) { console.log(`  ${l.descricao}: nenhuma linha de dinheiro das 14:36 — pulado`); continue }
    const { error: e2 } = await s.from('lancamentos').update({ historico_pagamentos: novo, forma_pagamento: 'PIX', updated_at: agora }).eq('id', l.id)
    if (e2) throw new Error(`histórico ${l.descricao}: ${e2.message}`)
    console.log(`  ${l.descricao}: histórico Dinheiro -> PIX`)
  }
}

// 2. PONTO DIGITAL -> Dinheiro
{
  const { error } = await s.from('movimentos_caixa').update({ forma_pagamento: 'Dinheiro' }).eq('id', MOV_PONTO)
  if (error) throw new Error('PONTO DIGITAL movimento: ' + error.message)
  const hist = Array.isArray(pontLanc?.historico_pagamentos) ? pontLanc.historico_pagamentos : []
  let mudou = 0
  const novo = hist.map((h) => {
    if (String(h?.forma ?? '').toUpperCase() !== 'PIX') return h
    mudou++
    return { ...h, forma: 'Dinheiro' }
  })
  const { error: e2 } = await s.from('lancamentos').update({ historico_pagamentos: novo, updated_at: agora }).eq('id', LANC_PONTO)
  if (e2) throw new Error('PONTO DIGITAL histórico: ' + e2.message)
  console.log('\nPONTO DIGITAL: movimento e', mudou, 'linha(s) do histórico passaram para Dinheiro')
}

// 3. NATHAN DELTA — 65,00 em PIX nos fiados mais antigos
for (const n of NATHAN) {
  const { data: r, error } = await s.rpc('receber_fiado_reais', {
    p_lancamento_id: n.lanc,
    p_valor: n.valor,
    p_forma: 'PIX',
    p_historico: [{ data: agora, forma: 'PIX', valor: n.valor, observacao: 'PIX de 19/12 10:09 (R$ 967,00) — baixa complementar' }],
    p_conta_id: null,
    p_loja_id: LOJA,
  })
  if (error) throw new Error(`receber_fiado_reais ${n.lanc}: ${error.message}`)
  const { error: em } = await s.from('movimentos_caixa').insert({
    caixa_id: CAIXA, tipo: 'recebimento', motivo: 'Fiado recebido — NATHAN DELTA',
    forma_pagamento: 'PIX', valor: n.valor, lancamento_id: n.lanc, origem: 'fiado',
  })
  if (em) throw new Error(`movimento do NATHAN ${n.lanc}: ${em.message}`)
  console.log(`\nNATHAN: R$ ${brl(n.valor)} em PIX no fiado ${n.lanc} ->`, JSON.stringify(r))
}

// ── confere ────────────────────────────────────────────────────────────────
const { data: movsPix } = await s.from('movimentos_caixa').select('valor').eq('caixa_id', CAIXA).eq('tipo', 'recebimento').eq('forma_pagamento', 'PIX')
const { data: vendasPix } = await s.from('vendas').select('id').eq('caixa_id', CAIXA).eq('status', 'concluida')
const idsVendas = (vendasPix ?? []).map((v) => v.id)
const { data: formas } = await s.from('formas_pagamento').select('id, tipo')
const idsPix = new Set((formas ?? []).filter((f) => f.tipo === 'pix').map((f) => f.id))
let pixVendas = 0
for (let i = 0; i < idsVendas.length; i += 200) {
  const { data: pags } = await s.from('pagamentos_venda').select('valor, forma_pagamento_id').in('venda_id', idsVendas.slice(i, i + 200))
  for (const p of pags ?? []) if (idsPix.has(p.forma_pagamento_id)) pixVendas += Number(p.valor ?? 0)
}
const pixFiado = (movsPix ?? []).reduce((t, m) => t + Number(m.valor ?? 0), 0)
console.log('\nPIX lançado no caixa agora: R$', brl(pixVendas), '(vendas) + R$', brl(pixFiado), '(fiado) = R$', brl(pixVendas + pixFiado))
const { data: esp } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('gaveta esperada agora: R$', brl(esp))
console.log('backup + DESFAZER:', arquivo)
