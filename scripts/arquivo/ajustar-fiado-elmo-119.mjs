// AJUSTA (se o dono confirmar) a baixa do fiado #18550 do ELMO TELLES MACHADO AMMCELL,
// gravada como R$ 119,22 quando a gaveta contada fechou redonda em R$ 2.905,00 — é o
// único lançamento em dinheiro do dia com centavos, e a diferença do caixa é R$ 0,22.
//
// Efeito: movimento do caixa e histórico do fiado passam de R$ 119,22 para R$ 119,00; o
// esperado da gaveta cai de R$ 2.905,22 para R$ 2.905,00 e o caixa fecha sem divergência.
// O que o cliente deve vai de R$ 35,78 para R$ 36,00.
//
// DRY por padrão. Grava só com `--aplicar` — e só depois de o ELMO confirmar que pagou
// R$ 119,00 (a contagem da gaveta é indício forte, não prova).
// Uso: node scripts/arquivo/ajustar-fiado-elmo-119.mjs [--aplicar]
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

const FIADO = '56e1d237-c44d-47a6-aa65-ab92787c4e09'   // Fiado #18550 (R$ 155,00)
const CAIXA = 'c98bee9f-1589-49b4-a833-639b77ad6a69'
const DE = 119.22
const PARA = 119

const { data: fiado } = await s.from('lancamentos').select('*').eq('id', FIADO).maybeSingle()
if (!fiado) { console.error('fiado não encontrado'); process.exit(1) }
const { data: movs } = await s.from('movimentos_caixa').select('*')
  .eq('caixa_id', CAIXA).eq('tipo', 'recebimento').gte('valor', 119.2).lte('valor', 119.25)
if ((movs ?? []).length !== 1) {
  console.error('esperava 1 movimento de R$ 119,22 no caixa e achei', (movs ?? []).length,
    (movs ?? []).map((m) => `${sp(m.created_at)} ${m.motivo} ${m.valor}`).join(' | '))
  process.exit(1)
}
const mov = movs[0]
const { data: rpcAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })

console.log('fiado:', JSON.stringify({ valor: fiado.valor, valor_pago: fiado.valor_pago, status: fiado.status,
  forma: fiado.forma_pagamento, hist: fiado.historico_pagamentos, pessoa: fiado.pessoa_nome }, null, 1))
console.log('movimento:', JSON.stringify({ id: mov.id, valor: mov.valor, forma: mov.forma_pagamento, motivo: mov.motivo, quando: sp(mov.created_at) }, null, 1))
console.log(`esperado da gaveta hoje: R$ ${brl(rpcAntes)} · contado pela loja: R$ 2.905,00 · depois do ajuste: R$ ${brl(Number(rpcAntes) - (DE - PARA))}`)
console.log(`o que o ELMO passa a dever no fiado #18550: R$ ${brl(Number(fiado.valor) - PARA)} (hoje R$ ${brl(Number(fiado.valor) - Number(fiado.valor_pago))})`)

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar depois de confirmar com o ELMO.'); process.exit(0) }

const agora = new Date().toISOString()
const hist = Array.isArray(fiado.historico_pagamentos) ? fiado.historico_pagamentos : []
const histNovo = hist.map((h) => (Number(h?.valor) === DE ? { ...h, valor: PARA } : h))
const backup = {
  feitoEm: agora,
  motivo: 'baixa de R$ 119,22 do fiado #18550 (ELMO) ajustada para R$ 119,00 — gaveta contada fechou redonda em R$ 2.905,00',
  antes: { fiado, movimento: mov, esperado: rpcAntes },
  DESFAZER: {
    '1': `update movimentos_caixa set valor = 119.22 where id = '${mov.id}'`,
    '2': `update lancamentos set valor_pago = 119.22, historico_pagamentos = '${JSON.stringify(hist)}'::jsonb where id = '${FIADO}'`,
  },
}
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-ajuste-elmo-119-${agora.replace(/[:.]/g, '-')}.json`

const { error: e1 } = await s.from('movimentos_caixa').update({ valor: PARA }).eq('id', mov.id)
if (e1) throw new Error('movimento: ' + e1.message)
const { error: e2 } = await s.from('lancamentos').update({ valor_pago: PARA, historico_pagamentos: histNovo, updated_at: agora }).eq('id', FIADO)
if (e2) throw new Error('fiado: ' + e2.message)
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const { data: rpcDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\nFEITO. esperado da gaveta agora: R$', brl(rpcDepois), '| backup + DESFAZER:', arquivo)
