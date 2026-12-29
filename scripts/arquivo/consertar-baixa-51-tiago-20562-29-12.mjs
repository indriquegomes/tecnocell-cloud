// BAIXA ERRADA DO PIX DO TIAGO CELULARES (29/12/2026, caixa de Petrópolis 4cfcc478): abateu
// R$ 51,00 no fiado #20562 quando o certo era R$ 13,00.
//
// Palavras do dono: "Seu pagamento de R$ 51,00 foi recebido em PIX e abatido na nota 20562.
// esse pagamento foi quitado errado na loja petrópolis. era pra ter abatido somente 13,0 no
// pix, e abatemos 51! ficando o restante em aberto, por consertar pfv".
//
// A conta que fecha com o comprovante: o PIX do TIAGO CELULARES de hoje é UM só, de R$ 50,00
// (14:28, pagador 58.094.713 TIAGO LOPES NEVES). A atendente abateu R$ 37,00 no fiado #21545
// (certo) e R$ 51,00 no #20562 (errado — o certo é R$ 13,00): 37 + 13 = 50,00.
//
// O que este script faz:
//   fiado #20562: valor_pago 65,00 → 27,00 (14,00 de 22/12 + 13,00 de hoje), status volta a
//     'pendente', data_pagamento volta a nulo, conta_id volta a nulo e a linha de hoje do
//     historico_pagamentos passa de 51,00 para 13,00 — sobram R$ 38,00 em aberto;
//   movimento do caixa 2d55b8f6 (PIX, Fiado recebido — TIAGO CELULARES): 51,00 → 13,00.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/consertar-baixa-51-tiago-20562-29-12.mjs [--aplicar]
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

const FIADO = 'f253994b-793a-48b6-9a11-dd8557b1ce3b'          // A Receber — Fiado #20562
const MOV = '2d55b8f6-60f1-4706-8c0a-0cb454e15aad'            // recebimento PIX de hoje
const CERTEZA = 13
const ERRADO = 51

const { data: l } = await s.from('lancamentos').select('*').eq('id', FIADO).maybeSingle()
const { data: m } = await s.from('movimentos_caixa').select('*').eq('id', MOV).maybeSingle()
if (!l || !m) throw new Error('não achei o fiado ou o movimento — pare')
if (l.descricao !== 'A Receber — Fiado #20562') throw new Error('não é o fiado #20562 — pare')
if (l.status !== 'pago' || Number(l.valor) !== 65 || Number(l.valor_pago) !== 65) throw new Error('o fiado não está quitado em 65,00 — pare')
if (Number(m.valor) !== ERRADO || m.forma_pagamento !== 'PIX' || m.lancamento_id !== FIADO) throw new Error('o movimento não é o PIX de 51,00 desta baixa — pare')
const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
const idx = hist.findIndex((h) => Number(h.valor) === ERRADO && String(h.data ?? '').startsWith('2026-12-29'))
if (idx === -1) throw new Error('não achei a linha de 51,00 de hoje no histórico — pare')

console.log(`fiado #20562: R$ ${brl(l.valor)} | pago R$ ${brl(l.valor_pago)} | ${l.status} | histórico ${hist.length} linhas`)
for (const h of hist) console.log('   ', String(h.data).slice(0, 16), '| R$', h.valor, '|', h.forma)
console.log(`movimento: PIX R$ ${brl(m.valor)} | caixa ${m.caixa_id} | ${String(m.created_at).slice(0, 16)}`)
console.log(`DEPOIS: pago R$ ${brl(14 + CERTEZA)} (14,00 + 13,00), ${brl(65 - 14 - CERTEZA)} em aberto, movimento PIX R$ ${brl(CERTEZA)}`)

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-baixa-51-tiago-20562-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Baixa do PIX do TIAGO CELULARES no fiado #20562 saiu 51,00 e era 13,00 (o comprovante de hoje é 50,00 = 37,00 do #21545 + 13,00 do #20562)',
  antes: { fiado: l, movimento: m },
  DESFAZER: [
    `update lancamentos set valor_pago = ${l.valor_pago}, status = '${l.status}', data_pagamento = '${l.data_pagamento}', conta_id = '${l.conta_id}', historico_pagamentos = '${JSON.stringify(hist)}'::jsonb where id = '${FIADO}';`,
    `update movimentos_caixa set valor = ${ERRADO} where id = '${MOV}';`,
  ].join('\n'),
}, null, 1))
console.log('backup:', arquivo)

const novoHist = hist.map((h, i) => (i === idx ? { ...h, valor: CERTEZA } : h))
const { error: e1 } = await s.from('lancamentos').update({
  valor_pago: 14 + CERTEZA,
  status: 'pendente',
  data_pagamento: null,
  conta_id: null,
  historico_pagamentos: novoHist,
}).eq('id', FIADO)
if (e1) throw new Error('erro no fiado: ' + e1.message)

const { error: e2 } = await s.from('movimentos_caixa').update({ valor: CERTEZA }).eq('id', MOV)
if (e2) throw new Error('erro no movimento: ' + e2.message)

const { data: dep } = await s.from('lancamentos').select('valor, valor_pago, status, forma_pagamento, conta_id, data_pagamento, historico_pagamentos').eq('id', FIADO).maybeSingle()
const { data: movDep } = await s.from('movimentos_caixa').select('valor, forma_pagamento, motivo').eq('id', MOV).maybeSingle()
console.log('\n─ DEPOIS ─')
console.log('fiado:', JSON.stringify(dep))
console.log('movimento:', JSON.stringify(movDep))
console.log('em aberto no #20562: R$', brl(Number(dep.valor) - Number(dep.valor_pago)))
