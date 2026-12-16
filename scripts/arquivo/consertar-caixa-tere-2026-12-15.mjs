// CORRIGE os dois erros que o dono apontou no caixa de Teresópolis de 15/12:
//   A) MICHEL GARCIA 18:13 — R$ 122,00 (fiado #19447) + R$ 18,00 (fiado #19446): foi
//      lançado em PIX, era DINHEIRO. Troca a forma do movimento do caixa e do lançamento
//      (e limpa a conta, porque dinheiro sai da gaveta, não do banco).
//   B) JONATHAN MATHEUS VICTORIA DA ROCHA 13:09 — baixas de R$ 62,00 (fiado #18885) e
//      R$ 50,63 (parte do fiado #18623): o comprovante é o MESMO PIX de R$ 113,00 de
//      10/12 que já tinha sido baixado às 10:40 (76,63 + 36,37) — o cliente reenviou o
//      comprovante e quitaram de novo. Desfaz estas duas baixas e apaga os dois
//      recebimentos do caixa.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node scripts/arquivo/consertar-caixa-tere-2026-12-15.mjs [--aplicar]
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
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

const CAIXA = 'cff758a3-78a3-421c-b831-a3dd0dc9734f'   // Teresópolis, aberto 15/12 07:58:58
const MOV_MIC_122 = '152ecf12-d09f-4482-9312-18e7ff8aaf00'
const MOV_MIC_18 = 'cb58ec06-5e1a-480b-9cb2-4e6f5277acad'
const LANC_MIC_122 = '65bbbeea-a6bc-4352-a36e-439a586ecfb5'
const LANC_MIC_18 = 'd0d9a253-3e12-42ff-9ded-a865f8619c90'
const MOV_JON_62 = 'a#62'   // resolvido por busca abaixo
const LANC_JON_62 = 'e8f7ad4a-b8c1-4f61-b351-26ec84cedfbd'  // fiado #18885
const LANC_JON_5063 = 'fecd6666-d759-4074-9eb3-b2d3663a5423' // fiado #18623 (parcial 50,63)

const { data: c } = await s.from('caixas').select('id, status, aberto_em').eq('id', CAIXA).maybeSingle()
if (!c || c.status !== 'aberto') { console.error('caixa não está aberto:', c?.status); process.exit(1) }
const { data: rpcAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })

// ── A: MICHEL GARCIA ───────────────────────────────────────────────────────────
const { data: movMic } = await s.from('movimentos_caixa').select('*').in('id', [MOV_MIC_122, MOV_MIC_18]).order('valor')
const { data: lancMic } = await s.from('lancamentos').select('*').in('id', [LANC_MIC_122, LANC_MIC_18])
console.log('=== A) MICHEL GARCIA (PIX → Dinheiro) ===')
for (const m of movMic ?? []) console.log(` movimento ${m.id.slice(0, 8)} | ${sp(m.created_at)} | ${m.forma_pagamento} R$ ${brl(m.valor)} | ${m.motivo}`)
for (const l of lancMic ?? []) console.log(` lançamento ${l.id.slice(0, 8)} | ${l.descricao} | R$ ${brl(l.valor)} | pago ${l.valor_pago} | forma ${l.forma_pagamento} | conta ${l.conta_id ?? '-'} | hist ${JSON.stringify(l.historico_pagamentos)}`)

// ── B: JONATHAN 13:09 ──────────────────────────────────────────────────────────
const { data: movJon } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).eq('lancamento_id', LANC_JON_62)
const { data: movJon2 } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).eq('lancamento_id', LANC_JON_5063)
const mov5063 = (movJon2 ?? []).find((m) => Number(m.valor) === 50.63)
const { data: lancJon } = await s.from('lancamentos').select('*').in('id', [LANC_JON_62, LANC_JON_5063])
console.log('\n=== B) JONATHAN MATHEUS VICTORIA DA ROCHA (13:09 — desfazer) ===')
for (const m of [...(movJon ?? []), ...(mov5063 ? [mov5063] : [])]) console.log(` movimento ${m.id.slice(0, 8)} | ${sp(m.created_at)} | ${m.forma_pagamento} R$ ${brl(m.valor)} | ${m.motivo}`)
for (const l of lancJon ?? []) console.log(` lançamento ${l.id.slice(0, 8)} | ${l.descricao} | R$ ${brl(l.valor)} | pago ${l.valor_pago} | ${l.status} | hist ${JSON.stringify(l.historico_pagamentos)}`)

console.log('\nesperado da gaveta hoje: R$', brl(rpcAntes), '→ depois do ajuste de R$ 140,00: R$', brl(Number(rpcAntes) + 140))
console.log('a loja contou: R$ 2.194,00')
if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, caixa: c, antes: { movimentos: movMic, lancamentos: lancMic, mov_jontan: [...(movJon ?? []), mov5063 ?? null], lanc_jontan: lancJon }, DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-conserto-caixa-tere-2026-12-15-${agora.replace(/[:.]/g, '-')}.json`

// A) PIX → Dinheiro
for (const id of [MOV_MIC_122, MOV_MIC_18]) {
  const { error } = await s.from('movimentos_caixa').update({ forma_pagamento: 'Dinheiro' }).eq('id', id)
  if (error) throw new Error('movimento MICHEL: ' + error.message)
}
for (const l of lancMic ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  const histNovo = hist.map((h) => (String(h?.forma ?? '').toLowerCase().includes('pix') ? { ...h, forma: 'Dinheiro' } : h))
  const { error } = await s.from('lancamentos').update({
    forma_pagamento: 'Dinheiro', conta_id: null, historico_pagamentos: histNovo, updated_at: agora,
  }).eq('id', l.id)
  if (error) throw new Error('lançamento MICHEL: ' + error.message)
}

// B) desfaz as duas baixas de 13:09
for (const m of [...(movJon ?? []), ...(mov5063 ? [mov5063] : [])]) {
  const { error } = await s.from('movimentos_caixa').delete().eq('id', m.id)
  if (error) throw new Error('apagar movimento JONATHAN: ' + error.message)
}
{ // fiado #18885 (R$ 62,00) volta para pendente
  const { error } = await s.from('lancamentos').update({
    valor_pago: 0, status: 'pendente', forma_pagamento: null, conta_id: null, data_pagamento: null,
    historico_pagamentos: [], updated_at: agora,
  }).eq('id', LANC_JON_62)
  if (error) throw new Error('fiado #18885: ' + error.message)
}
{ // fiado #18623: tira o pedaço de 50,63, fica o de 36,37 de 10:40
  const l = (lancJon ?? []).find((x) => x.id === LANC_JON_5063)
  const hist = Array.isArray(l?.historico_pagamentos) ? l.historico_pagamentos : []
  const histNovo = hist.filter((h) => Number(h?.valor) !== 50.63)
  const restante = Math.round(((Number(l?.valor) || 0) - 36.37) * 100) / 100
  const { error } = await s.from('lancamentos').update({
    valor_pago: 36.37, status: restante <= 0.005 ? 'pago' : 'pendente', data_pagamento: null,
    historico_pagamentos: histNovo, updated_at: agora,
  }).eq('id', LANC_JON_5063)
  if (error) throw new Error('fiado #18623: ' + error.message)
}
backup.DESFAZER = {
  'A': 'update movimentos_caixa set forma_pagamento=\'PIX\' where id in (\'' + [MOV_MIC_122, MOV_MIC_18].join("','") + '\'); update lancamentos set forma_pagamento=\'PIX\', conta_id=\'24bff81f-9728-4e10-9b1b-9aad26a2952d\', historico_pagamentos=<de antes> where id in (...)',
  'B': 'reinserir os movimentos e os lançamentos como estão em "antes" deste arquivo',
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const { data: rpcDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\n=== FEITO ===')
console.log('esperado da gaveta agora: R$', brl(rpcDepois), '(a loja contou R$ 2.194,00 → diferença', brl(2194 - Number(rpcDepois)), ')')
console.log('backup + DESFAZER:', arquivo)
