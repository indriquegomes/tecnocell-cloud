// CORRIGE A BAIXA DO FIADO #20428 (CLEITON ZIMBRAO MENEIROS IGNACIO) — PIX de R$ 62,00
// lançado como R$ 72,00 (R$ 10,00 a mais), pedido do dono em 22/12/2026:
// "quitamos 10 reais a mais no pix na venda do cliente cleiton zimbrao (...) dessa nota,
//  quite apenas 62,00 e nao 72,00".
//
// O comprovante do grupo de Petrópolis é de R$ 62,00 às 09:54:02 (Cleiton Zimbrão Medeiros
// Ignácio) e a baixa das 09:54:12 foi de R$ 72,00 — os R$ 10,00 voltam para a dívida da
// venda (o fiado sai de R$ 40,00 em aberto para R$ 50,00).
//
// Mexe em: movimentos_caixa fdc0b579 (72,00 -> 62,00) e no lançamento d8a49020
// (valor_pago 72,00 -> 62,00 e a linha do histórico 72 -> 62). O resto não muda.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/ajustar-fiado-20428-cleiton-22-12.mjs [--aplicar]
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

const LANC = 'd8a49020-dad7-4471-9a0d-ea555e22e661'   // A Receber — Fiado #20428
const MOV = 'fdc0b579-373d-4d42-8374-5f0c11f87767'    // Fiado recebido — CLEITON (PIX 72,00)
const CAIXA = '768bca2a-a138-43e2-a15d-057ec82f35de'  // caixa aberto de Petrópolis
const DE = 72
const PARA = 62

const { data: lanc } = await s.from('lancamentos').select('*').eq('id', LANC).maybeSingle()
const { data: mov } = await s.from('movimentos_caixa').select('*').eq('id', MOV).maybeSingle()
const { data: caixa } = await s.from('caixas').select('id, status, valor_abertura').eq('id', CAIXA).maybeSingle()
if (!lanc || !mov) throw new Error('lançamento ou movimento não encontrado')
console.log('lançamento:', JSON.stringify({ descricao: lanc.descricao, valor: lanc.valor, valor_pago: lanc.valor_pago, status: lanc.status, hist: lanc.historico_pagamentos }))
console.log('movimento:', JSON.stringify({ valor: mov.valor, forma: mov.forma_pagamento, motivo: mov.motivo, caixa: mov.caixa_id }))
console.log('caixa:', JSON.stringify(caixa))
if (Number(lanc.valor_pago) !== DE || Number(mov.valor) !== DE) throw new Error('os valores não são R$ 72,00 — pare e confira')

const esperadoAntes = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\ngaveta esperada (PIX não mexe): R$', brl(esperadoAntes.data))

if (!APLICAR) { console.log('\nDRY RUN — vai virar R$ 62,00 no lançamento e no movimento. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fiado-20428-cleiton-22-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  lancamento_antes: lanc,
  movimento_antes: mov,
  DESFAZER: `update lancamentos set valor_pago = ${DE}, historico_pagamentos = '${JSON.stringify(lanc.historico_pagamentos)}'::jsonb where id = '${LANC}'; update movimentos_caixa set valor = ${DE} where id = '${MOV}'`,
}, null, 1))

// histórico: a linha do PIX de 72,00 passa a 62,00
const hist = Array.isArray(lanc.historico_pagamentos) ? lanc.historico_pagamentos : []
const novoHist = hist.map((h) => {
  if (String(h?.forma ?? '').toUpperCase() !== 'PIX') return h
  if (Math.abs(Number(h?.valor ?? 0) - DE) > 0.005) return h
  return { ...h, valor: PARA }
})
if (!novoHist.some((h) => Math.abs(Number(h?.valor ?? 0) - PARA) < 0.005)) throw new Error('não achei a linha do PIX no histórico')

const { error: e1 } = await s.from('lancamentos').update({ valor_pago: PARA, historico_pagamentos: novoHist, updated_at: agora }).eq('id', LANC)
if (e1) throw new Error('lançamento: ' + e1.message)
const { error: e2 } = await s.from('movimentos_caixa').update({ valor: PARA }).eq('id', MOV)
if (e2) throw new Error('movimento: ' + e2.message)

const { data: depois } = await s.from('lancamentos').select('descricao, valor, valor_pago, status, historico_pagamentos').eq('id', LANC).maybeSingle()
console.log('\ndepois:', JSON.stringify(depois), '| em aberto R$', brl(Number(depois?.valor ?? 0) - Number(depois?.valor_pago ?? 0)))
const { data: movDepois } = await s.from('movimentos_caixa').select('valor, forma_pagamento, motivo').eq('id', MOV).maybeSingle()
console.log('movimento agora:', JSON.stringify(movDepois))
console.log('backup + DESFAZER:', arquivo)
