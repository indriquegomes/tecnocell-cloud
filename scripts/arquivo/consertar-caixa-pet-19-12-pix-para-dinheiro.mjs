// CONSERTA 4 BAIXAS DE FIADO LANÇADAS EM PIX QUE FORAM RECEBIDAS EM DINHEIRO
// (caixa aberto de Petrópolis 7131b354, 19/12/2026):
//
// DENER PEDREIRA DE AMORIM ALMEIDA — R$ 110,00 em 3 fiados (13:01 de Brasília):
//   #20265 (34e28e95) R$ 52,00 · #19024 (6b76617f) R$ 40,00 · #18843 (f9c4b616) R$ 18,00
// BRUNA ALVES — R$ 82,00 (13:01 de Brasília):
//   #20257 (f6356c5e) R$ 82,00
//
// Os 4 movimentos de caixa passam de PIX para Dinheiro e as 4 linhas do
// historico_pagamentos acompanham. O caixa de Petrópolis está ABERTO: a gaveta
// esperada sobe R$ 192,00 e o PIX lançado do dia cai R$ 192,00.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/consertar-caixa-pet-19-12-pix-para-dinheiro.mjs [--aplicar]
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

const CAIXA = '7131b354-0b6a-4c5a-9eaf-f279226a2d28'
const MOVIMENTOS = [
  'f9cd3e90-c741-4b82-9732-1622c68a7652', // DENER #20265 R$ 52,00
  '18f86160-3710-4572-a54c-baea4d51745f', // DENER #19024 R$ 40,00
  'e694660e-d18e-4094-910d-7ebdf47e466a', // DENER #18843 R$ 18,00
  '7cf77ed5-fc76-4e3e-b9a1-5143906d33af', // BRUNA ALVES #20257 R$ 82,00
]
const FIADOS = [
  '34e28e95-c2c1-4c02-89f7-ec15328cfdb5',
  '6b76617f-a1bc-4805-9fb0-f2aa4966b603',
  'f9c4b616-e5a2-4a3e-b745-adc7c976cd05',
  'f6356c5e-b4b1-4544-8b72-faa7d5cee71f',
]

const { data: caixa } = await s.from('caixas').select('id, loja_id, status, valor_abertura, aberto_em, fechado_em').eq('id', CAIXA).maybeSingle()
if (!caixa) throw new Error('caixa não existe')
console.log('caixa:', JSON.stringify(caixa))
if (caixa.status !== 'aberto') throw new Error('caixa não está aberto — pare e confira antes')

const { data: movs } = await s.from('movimentos_caixa').select('*').in('id', MOVIMENTOS).order('created_at')
const { data: fiados } = await s.from('lancamentos').select('*').in('id', FIADOS)
console.log('\nmovimentos:')
for (const m of movs ?? []) console.log(`  ${m.id} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.tipo} | ${m.motivo}`)
console.log('\nfiados:')
for (const f of fiados ?? []) console.log(`  ${f.id} | ${f.descricao} | valor R$ ${brl(f.valor)} | pago R$ ${brl(f.valor_pago)} | ${f.status} | hist ${JSON.stringify(f.historico_pagamentos)}`)

const antes = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\ngaveta esperada ANTES:', antes.error ? 'erro ' + antes.error.message : 'R$ ' + brl(antes.data))
const pixAntes = (movs ?? []).filter((m) => m.forma_pagamento === 'PIX').reduce((t, m) => t + Number(m.valor ?? 0), 0)
console.log('soma dos 4 movimentos em PIX:', 'R$ ' + brl(pixAntes))

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-pix-para-dinheiro-pet-19-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  movimentos_antes: movs ?? [],
  fiados_antes: fiados ?? [],
  DESFAZER: 'update movimentos_caixa set forma_pagamento = ' + "'PIX'" + ' where id in (' + MOVIMENTOS.map((i) => `'${i}'`).join(',') + '); e devolver historico_pagamentos/fiados_antes de cada lançamento',
}, null, 1))

const { error: e1 } = await s.from('movimentos_caixa').update({ forma_pagamento: 'Dinheiro' }).in('id', MOVIMENTOS)
if (e1) throw new Error('movimentos: ' + e1.message)
console.log('\n4 movimentos passados para Dinheiro')

for (const f of fiados ?? []) {
  const hist = Array.isArray(f.historico_pagamentos) ? f.historico_pagamentos : []
  let mudou = 0
  const novo = hist.map((h) => {
    if (String(h?.forma ?? '').toUpperCase() !== 'PIX') return h
    mudou++
    return { ...h, forma: 'Dinheiro' }
  })
  if (!mudou) { console.log(`  ${f.descricao}: nenhuma linha PIX no histórico — pulado`); continue }
  const { error } = await s.from('lancamentos').update({ historico_pagamentos: novo, updated_at: agora }).eq('id', f.id)
  if (error) throw new Error(`histórico ${f.descricao}: ${error.message}`)
  console.log(`  ${f.descricao}: ${mudou} linha(s) do histórico PIX -> Dinheiro`)
}

const depois = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\ngaveta esperada DEPOIS:', depois.error ? 'erro ' + depois.error.message : 'R$ ' + brl(depois.data))

const { data: movsDepois } = await s.from('movimentos_caixa').select('id, forma_pagamento, valor, motivo').in('id', MOVIMENTOS)
for (const m of movsDepois ?? []) console.log(`  ${m.id} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo}`)
const { data: fiadosDepois } = await s.from('lancamentos').select('id, descricao, historico_pagamentos').in('id', FIADOS)
for (const f of fiadosDepois ?? []) console.log(`  ${f.descricao}: ${JSON.stringify(f.historico_pagamentos)}`)
console.log('\nbackup + DESFAZER:', arquivo)
