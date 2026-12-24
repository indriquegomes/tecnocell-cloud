// CONSERTA A BAIXA DOS DOIS FIADOS DO ITOOLS CENTRO (24/12/2026, caixa de Petrópolis
// 55c64036): foram quitados às 09:26:45 como "Pagamento Cartão Crédito", mas o cliente pagou
// em PIX — comprovante de R$ 158,00 às 09:27:23 no grupo de Petrópolis (pagador ITOOLS).
//
// Pedido do dono em 24/12: "o sistema está dando um erro da venda do ITOOLS, quitamos, não tá
// no F9 mas não tá constando nos lançamentos no PIX". Os dois fiados (#21158 R$ 87,00 e
// #21161 R$ 71,00) estão pagos — por isso não aparecem no F9 —, mas o pagamento entrou como
// cartão: o PIX do dia ficava com R$ 158,00 de comprovante a mais e o cartão com R$ 158,00
// que nunca passou na maquininha.
//
// Mexe em: os 2 movimentos do caixa (forma Pagamento Cartão Crédito -> PIX) e os 2
// lançamentos (forma_pagamento, histórico e conta: Cartão Petrópolis (Stone) -> Conta
// Principal Petrópolis (PagBank), que é a conta do PIX, como nas outras baixas em PIX).
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/consertar-fiado-itools-24-12.mjs [--aplicar]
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

const LANC = ['94d63565-28f0-492a-ab77-41e61c5d3e29', 'ead200ce-e242-491b-ac96-c4f472f1318a'] // #21158 87,00 e #21161 71,00
const MOV = ['f6c57706-61aa-4ff4-9139-aae958158ad6', '3c2faf43-2704-46c5-afb5-c46e1274fded']
const CAIXA = '55c64036-bf08-497e-81fc-8f3417115bb8'
const CONTA_PIX_PET = '24bff81f-9728-4e10-9b1b-9aad26a2952d'   // Conta Principal Petrópolis (PagBank)
const DE = 'Pagamento Cartão Crédito'
const PARA = 'PIX'

const { data: lancs } = await s.from('lancamentos').select('*').in('id', LANC)
const { data: movs } = await s.from('movimentos_caixa').select('*').in('id', MOV)
const { data: caixa } = await s.from('caixas').select('id, status, valor_abertura, aberto_em').eq('id', CAIXA).maybeSingle()
console.log('caixa:', JSON.stringify(caixa))
for (const l of lancs ?? []) console.log(`  fiado ${l.descricao} | ${l.status} | R$ ${brl(l.valor)} | forma ${l.forma_pagamento} | conta ${l.conta_id} | hist ${JSON.stringify(l.historico_pagamentos)}`)
for (const m of movs ?? []) console.log(`  movimento ${m.id} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo}`)
if ((lancs ?? []).some((l) => l.forma_pagamento !== DE)) throw new Error('algum fiado não está com a forma de cartão — pare e confira')
if ((movs ?? []).length !== 2) throw new Error('não achei os 2 movimentos do caixa — pare')

if (!APLICAR) { console.log('\nDRY RUN — vai virar PIX no movimento e no fiado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fiado-itools-24-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  lancamentos_antes: lancs ?? [],
  movimentos_antes: movs ?? [],
  DESFAZER: `update movimentos_caixa set forma_pagamento='${DE}' where id in (${MOV.map((i) => `'${i}'`).join(',')}); update lancamentos set forma_pagamento='${DE}', conta_id='bf56901a-9585-430f-a273-3a4918040128', historico_pagamentos='${JSON.stringify(lancs?.[0]?.historico_pagamentos ?? [])}'::jsonb where id in (${LANC.map((i) => `'${i}'`).join(',')})`,
}, null, 1))

for (const l of lancs ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  const novo = hist.map((h) => (String(h?.forma ?? '') === DE ? { ...h, forma: PARA } : h))
  const { error } = await s.from('lancamentos').update({
    forma_pagamento: PARA, conta_id: CONTA_PIX_PET, historico_pagamentos: novo, updated_at: agora,
  }).eq('id', l.id)
  if (error) throw new Error(`lançamento ${l.descricao}: ${error.message}`)
  console.log(`  ${l.descricao}: cartão -> PIX (conta Conta Principal Petrópolis)`)
}
const { error: em } = await s.from('movimentos_caixa').update({ forma_pagamento: PARA }).in('id', MOV)
if (em) throw new Error('movimentos: ' + em.message)
console.log('  2 movimentos do caixa passaram para PIX')

const { data: movsDepois } = await s.from('movimentos_caixa').select('id, forma_pagamento, valor, motivo').in('id', MOV)
for (const m of movsDepois ?? []) console.log(`  ${m.id} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo}`)
const { data: lancsDepois } = await s.from('lancamentos').select('descricao, forma_pagamento, conta_id, valor_pago').in('id', LANC)
for (const l of lancsDepois ?? []) console.log(`  ${l.descricao} | ${l.forma_pagamento} | conta ${l.conta_id} | pago R$ ${brl(l.valor_pago)}`)
console.log('backup + DESFAZER:', arquivo)
