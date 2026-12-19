// CONSERTA os dois lançamentos que a loja de Teresópolis apontou no caixa de 18/12
// (145aaed4, aberto 08:06):
//   A) RENAN BENTO CALASANS DOS SANTOS — R$ 50,00 às 18:40:10: foi pago em DINHEIRO e
//      lançado em PIX ("eu (vitor) lancei errado"). Tira o PIX e passa para Dinheiro.
//   B) LEONARDO ROCHA — R$ 87,00 às 11:52: a venda #20005 foi lançada para LEONARDO, mas
//      o PIX de 11:52:31 é do RICARDO DA SILVA FERREIRA (que é o cliente da venda #20007,
//      refeita 5 min depois). A venda #20005 e a devolução dela (com reembolso de
//      R$ 87,00 em PIX) são fantasmas: cancela a venda e apaga o lançamento
//      "Devolução — LEONARDO ROCHA" que tirou R$ 87,00 da conta de Teresópolis.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node scripts/arquivo/consertar-caixa-tere-2026-12-18.mjs [--aplicar]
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

const CAIXA = '145aaed4-d671-44b3-a895-52b7c908fb1b'
const MOV_RENAN = 'e3e63f50-188e-4b91-92d3-bda2934f98b7'     // PIX 50,00 18:40:10
const LANC_RENAN = '616d9d2a-4203-4569-b9f2-6c8c2f098b1d'    // A Receber — Fiado #20144
const VENDA_LEO = '17eb71b3-6061-4e3f-8d70-1be357fd7d80'     // #20005
const LANC_DEVOLUCAO = '27539462-ed6c-4959-9ac8-867b6884b985' // "Devolução — LEONARDO ROCHA" 87,00 pix

const { data: c } = await s.from('caixas').select('id, status, aberto_em').eq('id', CAIXA).maybeSingle()
if (!c || c.status !== 'aberto') { console.error('caixa não está aberto:', c?.status); process.exit(1) }
const { data: rpcAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })

const { data: movR } = await s.from('movimentos_caixa').select('*').eq('id', MOV_RENAN).maybeSingle()
const { data: lancR } = await s.from('lancamentos').select('*').eq('id', LANC_RENAN).maybeSingle()
const { data: vLeo } = await s.from('vendas').select('*').eq('id', VENDA_LEO).maybeSingle()
const { data: lancLeo } = await s.from('lancamentos').select('*').eq('id', LANC_DEVOLUCAO).maybeSingle()
const { data: lancVenda } = await s.from('lancamentos').select('id, tipo, status, valor, descricao').eq('venda_id', VENDA_LEO)

console.log('=== A) RENAN 50,00 ===')
console.log(' movimento:', JSON.stringify({ id: movR?.id, forma: movR?.forma_pagamento, valor: movR?.valor, motivo: movR?.motivo, quando: sp(movR?.created_at) }))
console.log(' fiado #20144:', JSON.stringify({ status: lancR?.status, valor: lancR?.valor, pago: lancR?.valor_pago, forma: lancR?.forma_pagamento, hist: lancR?.historico_pagamentos }))
console.log('\n=== B) LEONARDO ROCHA 87,00 ===')
console.log(' venda #20005:', JSON.stringify({ numero: vLeo?.numero, total: vLeo?.total, status: vLeo?.status, criada: sp(vLeo?.created_at) }))
console.log(' recebível:', JSON.stringify((lancVenda ?? []).map((x) => `${x.tipo} ${x.status} R$ ${brl(x.valor)} ${x.descricao}`)))
console.log(' "Devolução — LEONARDO ROCHA":', JSON.stringify({ id: lancLeo?.id, tipo: lancLeo?.tipo, status: lancLeo?.status, valor: lancLeo?.valor, forma: lancLeo?.forma_pagamento, conta: lancLeo?.conta_id, dev: lancLeo?.devolucao_id }))
console.log('\nesperado da gaveta agora: R$', brl(rpcAntes), '| depois de A (+50,00 de dinheiro): R$', brl(Number(rpcAntes) + 50), '| a loja contou R$ 805,00')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, renan: { movimento: movR, lancamento: lancR }, leonardo: { venda: vLeo, lancamentos: lancVenda ?? [], devolucao_lancamento: lancLeo }, DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-conserto-caixa-tere-2026-12-18-${agora.replace(/[:.]/g, '-')}.json`

// A) PIX → Dinheiro
{
  const { error: e1 } = await s.from('movimentos_caixa').update({ forma_pagamento: 'Dinheiro' }).eq('id', MOV_RENAN)
  if (e1) throw new Error('movimento RENAN: ' + e1.message)
  const hist = Array.isArray(lancR?.historico_pagamentos) ? lancR.historico_pagamentos : []
  const histNovo = hist.map((h) => (Number(h?.valor) === 50 && String(h?.forma ?? '').toLowerCase().includes('pix') ? { ...h, forma: 'Dinheiro' } : h))
  const { error: e2 } = await s.from('lancamentos').update({ historico_pagamentos: histNovo, updated_at: agora }).eq('id', LANC_RENAN)
  if (e2) throw new Error('fiado #20144: ' + e2.message)
  backup.renan.historico_depois = histNovo
}

// B) cancela a venda do LEONARDO e apaga o reembolso em PIX que ela gerou
{
  const { data: r, error } = await s.rpc('cancelar_venda', {
    p_venda_id: VENDA_LEO,
    p_motivo: 'Cliente errado — o PIX de R$ 87,00 é do RICARDO DA SILVA FERREIRA (venda #20007); venda duplicada',
  })
  if (error) throw new Error('cancelar_venda #20005: ' + error.message)
  console.log('cancelar_venda #20005:', JSON.stringify(r))
  backup.leonardo.cancelamento = r
  if (lancLeo) {
    const { error: e3 } = await s.from('lancamentos').delete().eq('id', LANC_DEVOLUCAO)
    if (e3) throw new Error('apagar "Devolução — LEONARDO ROCHA": ' + e3.message)
  }
}

backup.DESFAZER = {
  'A': `update movimentos_caixa set forma_pagamento='PIX' where id='${MOV_RENAN}'; update lancamentos set historico_pagamentos=<ver renan.lancamento.historico_pagamentos> where id='${LANC_RENAN}'`,
  'B': `restaurar a venda #20005 (status concluida) e reinserir os lançamentos de leonardo.lancamentos + devolucao_lancamento`,
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const { data: rpcDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\nesperado da gaveta agora: R$', brl(rpcDepois), '| a loja contou R$ 805,00 → diferença', brl(805 - Number(rpcDepois)))
console.log('fiado #20144 hist:', JSON.stringify((await s.from('lancamentos').select('historico_pagamentos, valor_pago, status').eq('id', LANC_RENAN).maybeSingle()).data))
console.log('venda #20005:', (await s.from('vendas').select('status').eq('id', VENDA_LEO).maybeSingle()).data)
console.log('lançamento de devolução existe?', (await s.from('lancamentos').select('id').eq('id', LANC_DEVOLUCAO).maybeSingle()).data ? 'sim' : 'não')
console.log('backup + DESFAZER:', arquivo)
