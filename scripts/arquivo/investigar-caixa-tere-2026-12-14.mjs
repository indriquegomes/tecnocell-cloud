// SÓ LÊ. Caixa de Teresópolis de 14/12/2026: composição do dinheiro esperado x contado,
// e os dois casos relatados no grupo (H2O R$ 50,00 e LUIZ HENRIQUE R$ 7,00).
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
const TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const CAIXA = 'c98bee9f-1589-49b4-a833-639b77ad6a69'

const { data: c } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
console.log('=== CAIXA TERESÓPOLIS 14/12 ===')
console.log(JSON.stringify({ id: c.id, aberto: sp(c.aberto_em), fechado: sp(c.fechado_em), abertura: c.valor_abertura,
  fechamento: c.valor_fechamento, esperado: c.valor_esperado, status: c.status, divergencia: c.divergencia,
  fechado_por: c.fechado_por, pix_resolucao: c.pix_resolucao }, null, 1))

const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('RPC calcular_valor_esperado =', rpc)

// vendas em dinheiro do caixa
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, caixa_id').eq('caixa_id', CAIXA).eq('status', 'concluida').order('numero')
const ids = (vendas ?? []).map((v) => v.id)
const { data: pags } = await s.from('pagamentos_venda').select('venda_id, forma_pagamento_id, valor, status, formas_pagamento(nome, tipo)').in('venda_id', ids.length ? ids : ['x'])
let dinheiroVendas = 0
const porForma = {}
for (const p of pags ?? []) {
  if (p.status !== 'pago') continue
  const nome = p.formas_pagamento?.nome ?? p.forma_pagamento_id
  const tipo = p.formas_pagamento?.tipo ?? '?'
  porForma[`${nome} (${tipo})`] = (porForma[`${nome} (${tipo})`] ?? 0) + Number(p.valor ?? 0)
  if (tipo === 'dinheiro') dinheiroVendas += Number(p.valor ?? 0)
}
console.log('\nvendas do caixa:', (vendas ?? []).length, '| soma total vendas R$', brl((vendas ?? []).reduce((t, v) => t + Number(v.total ?? 0), 0)))
console.log('pagamentos por forma:'); for (const [k, v] of Object.entries(porForma).sort((a, b) => b[1] - a[1])) console.log('  ', k, 'R$', brl(v))
console.log('DINHEIRO das vendas: R$', brl(dinheiroVendas))

// movimentos do caixa
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
const somaMov = {}
for (const m of movs ?? []) {
  const k = `${m.tipo} · ${m.forma_pagamento ?? '-'}`
  somaMov[k] = (somaMov[k] ?? 0) + Number(m.valor ?? 0)
}
console.log('\nmovimentos do caixa:', (movs ?? []).length)
for (const [k, v] of Object.entries(somaMov)) console.log('  ', k, 'R$', brl(v))
const dinheiroMov = (movs ?? []).filter((m) => /dinheiro/i.test(m.forma_pagamento ?? ''))
console.log('  movimentos em DINHEIRO:')
for (const m of dinheiroMov) console.log(`   ${sp(m.created_at)} | ${m.tipo} | R$ ${brl(m.valor)} | ${m.motivo ?? '-'} | origem ${m.origem ?? '-'}`)

// composição pela fórmula oficial
const recDin = (movs ?? []).filter((m) => m.tipo === 'recebimento' && /dinheiro/i.test(m.forma_pagamento ?? '')).reduce((t, m) => t + Number(m.valor), 0)
const refDin = (movs ?? []).filter((m) => m.tipo === 'reforco' && /dinheiro/i.test(m.forma_pagamento ?? '')).reduce((t, m) => t + Number(m.valor), 0)
const retDin = (movs ?? []).filter((m) => m.tipo === 'retirada' && /dinheiro/i.test(m.forma_pagamento ?? '')).reduce((t, m) => t + Number(m.valor), 0)
const devDin = (movs ?? []).filter((m) => m.tipo === 'devolucao' && /dinheiro/i.test(m.forma_pagamento ?? '')).reduce((t, m) => t + Number(m.valor), 0)
console.log('\n=== COMPOSIÇÃO PELA FÓRMULA OFICIAL ===')
console.log('  troco inicial .........', brl(c.valor_abertura))
console.log('  + vendas em dinheiro ..', brl(dinheiroVendas))
console.log('  + fiado/receb. dinheiro', brl(recDin))
console.log('  + reforços ............', brl(refDin))
console.log('  - retiradas ...........', brl(retDin))
console.log('  - devoluções ..........', brl(devDin))
console.log('  = ESPERADO ............', brl(Number(c.valor_abertura) + dinheiroVendas + recDin + refDin - retDin - devDin))
console.log('  CONTADO (valor_fechamento) =', brl(c.valor_fechamento))

// ── caso 1: H2O R$ 50,00 (TATIANA CORREA FLORES / tati cell) 14/12 ─────────────
console.log('\n=== H2O / TATIANA R$ 50,00 (14/12) ===')
const { data: l50 } = await s.from('lancamentos').select('*')
  .eq('valor', 50).gte('created_at', '2026-12-14T00:00:00-03:00')
for (const l of l50 ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? '-'} | forma ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? '-'} | cat ${l.categoria ?? '-'} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.descricao} | id ${l.id}`)
}
const { data: mov50 } = await s.from('movimentos_caixa').select('*')
  .eq('valor', 50).gte('created_at', '2026-12-14T00:00:00-03:00')
console.log('movimentos de caixa de R$ 50,00 hoje:', (mov50 ?? []).length)
for (const m of mov50 ?? []) console.log(`  ${sp(m.created_at)} | caixa ${m.caixa_id === CAIXA ? 'TERESÓPOLIS(14/12)' : m.caixa_id} | ${m.tipo} | ${m.forma_pagamento} | ${m.motivo} | origem ${m.origem ?? '-'} | lanc ${m.lancamento_id ?? '-'}`)
const { data: comp50 } = await s.from('comprovantes_pix').select('*').eq('valor', 50).gte('created_at', '2026-12-14T00:00:00-03:00')
console.log('comprovantes_pix de R$ 50,00 hoje:', (comp50 ?? []).length, JSON.stringify(comp50 ?? []).slice(0, 600))

// ── caso 2: LUIZ HENRIQUE R$ 7,00 às 13:59 de 14/12 ────────────────────────────
console.log('\n=== LUIZ HENRIQUE R$ 7,00 (14/12 13:59) ===')
const { data: l7 } = await s.from('lancamentos').select('*')
  .eq('valor', 7).gte('created_at', '2026-12-14T00:00:00-03:00')
for (const l of l7 ?? []) {
  console.log(`${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | forma ${l.forma_pagamento ?? '-'} | ${l.pessoa_nome ?? l.pessoa_id ?? '-'} | cat ${l.categoria ?? '-'} | ${l.descricao} | conta ${l.conta_id ?? '-'} | loja ${String(l.loja_id ?? '').slice(0, 8)} | id ${l.id}`)
}
const { data: mov7 } = await s.from('movimentos_caixa').select('*').eq('valor', 7).gte('created_at', '2026-12-14T00:00:00-03:00')
console.log('movimentos de caixa de R$ 7,00 hoje:', (mov7 ?? []).length)
for (const m of mov7 ?? []) console.log(`  ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | ${m.motivo} | origem ${m.origem ?? '-'} | lanc ${m.lancamento_id ?? '-'}`)
const { data: pessoas7 } = await s.from('pessoas').select('id, nome, telefone, celular').ilike('nome', '%LUIZ HENRIQUE%').limit(5)
console.log('cadastros LUIZ HENRIQUE:', JSON.stringify(pessoas7))
