// QUITAÇÃO DO FIADO #21574 (BRENO EMANOEL OLIVEIRA) — SAIU TUDO EM DINHEIRO, MAS ELE PAGOU
// R$ 74,00 EM PIX E ABATEU R$ 3,00 DE TROCOS ANTERIORES.
//
// Palavras do dono: "corrige a quitação da nota #21574 do Breno de hoje, pfv. Foi lançado
// R$ 77 em dinheiro, mas ele pagou R$ 74 no Pix e abatemos R$ 3 de trocos anteriores.
// Corrigindo isso, o Pix bate certinho em R$ 7.044,74 e fica só R$ 1 de diferença no
// dinheiro."
//
// O que existe hoje (Teresópolis, caixa aberto 341f7521):
//   lançamento 37022804 "A Receber — Fiado #21574"  R$ 77,00  pago  forma Dinheiro
//     conta_id f56081a9 (conta Caixa)  historico [{Dinheiro, 77}]
//   movimento 193c267b  caixa 341f7521  recebimento  Dinheiro  R$ 77,00
//
// Depois do conserto:
//   lançamento  forma PIX, conta 46f729d4 (Conta Principal Teresópolis), valor_pago 77,00,
//               historico [{PIX, 74,00}, {Troco abatido, 3,00}]  (o fiado continua quitado)
//   movimento  recebimento PIX de R$ 74,00 (o dinheiro que de fato entrou), mesmo motivo
// A baixa de 3,00 de troco não vira dinheiro nem PIX: ela só explica o que faltou para os
// R$ 77,00 do fiado.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/consertar-quitacao-21574-breno-28-12.mjs [--aplicar]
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

const LANC = '37022804-f408-4fe4-803e-ab075736f496'
const MOV = '193c267b-79a4-4bf7-9611-a4fe83cd3fae'
const CAIXA = '341f7521-732f-4cb9-a1ae-bc9af6d5fc4e'
const CONTA_PIX_TERE = '46f729d4-7456-431f-823b-60283533d67b'
const TOTAL = 77
const PIX = 74
const TROCO = 3

const { data: l } = await s.from('lancamentos').select('*').eq('id', LANC).maybeSingle()
const { data: m } = await s.from('movimentos_caixa').select('*').eq('id', MOV).maybeSingle()
if (!l || !m) throw new Error('não achei o lançamento ou o movimento do #21574 — pare')
if (l.descricao !== 'A Receber — Fiado #21574') throw new Error('o lançamento não é o #21574 — pare')
if (l.status !== 'pago' || Number(l.valor) !== TOTAL || Number(l.valor_pago) !== TOTAL) throw new Error('o fiado #21574 não está quitado em 77,00 — pare')
if (l.forma_pagamento !== 'Dinheiro') throw new Error(`a forma já é ${l.forma_pagamento}, não Dinheiro — pare`)
if (m.forma_pagamento !== 'Dinheiro' || Number(m.valor) !== TOTAL) throw new Error('o movimento da baixa não é Dinheiro 77,00 — pare')
if (m.lancamento_id !== LANC || m.caixa_id !== CAIXA) throw new Error('o movimento não é o da baixa no caixa de hoje — pare')
if (l.loja_id !== '81791d01-dc4a-485c-bbb8-f2b4cda6731c') throw new Error('o lançamento não é de Teresópolis — pare')
const { data: cx } = await s.from('caixas').select('id, status').eq('id', CAIXA).maybeSingle()
if (cx?.status !== 'aberto') throw new Error('o caixa de hoje não está aberto — pare')

console.log(`lançamento: ${l.descricao} | R$ ${brl(l.valor)} | ${l.status} | ${l.forma_pagamento} | conta ${l.conta_id}`)
console.log(`movimento:  recebimento ${m.forma_pagamento} R$ ${brl(m.valor)} | caixa ${m.caixa_id} | ${String(m.created_at).slice(11, 16)}`)
console.log(`DEPOIS: forma PIX, conta ${CONTA_PIX_TERE} (Conta Principal Teresópolis), movimento PIX R$ ${brl(PIX)} e histórico com PIX R$ ${brl(PIX)} + troco abatido R$ ${brl(TROCO)}`)
if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar para valer.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-quitacao-21574-breno-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Quitação do fiado #21574 (BRENO EMANOEL OLIVEIRA): R$ 77,00 em dinheiro -> R$ 74,00 em PIX + R$ 3,00 abatidos de trocos anteriores',
  antes: { lancamento: l, movimento: m },
  DESFAZER: [
    `update lancamentos set forma_pagamento = 'Dinheiro', conta_id = 'f56081a9-c5b9-4e29-80b8-d56359ed9a7b', historico_pagamentos = '${JSON.stringify(l.historico_pagamentos ?? [])}'::jsonb where id = '${LANC}';`,
    `update movimentos_caixa set forma_pagamento = 'Dinheiro', valor = ${TOTAL} where id = '${MOV}';`,
  ].join('\n'),
}, null, 1))
console.log('backup:', arquivo)

const dataPag = l.data_pagamento
const historico = [
  { data: dataPag, forma: 'PIX', valor: PIX },
  { data: dataPag, forma: 'Troco abatido', valor: TROCO, observacao: 'R$ 3,00 de trocos anteriores abatidos na quitação (#21574)' },
]
const { error: eL } = await s.from('lancamentos').update({ forma_pagamento: 'PIX', conta_id: CONTA_PIX_TERE, historico_pagamentos: historico }).eq('id', LANC)
if (eL) throw new Error('erro ao gravar o lançamento: ' + eL.message)
const { error: eM } = await s.from('movimentos_caixa').update({ forma_pagamento: 'PIX', valor: PIX }).eq('id', MOV)
if (eM) throw new Error('erro ao gravar o movimento: ' + eM.message)

const { data: depois } = await s.from('lancamentos').select('valor, valor_pago, status, forma_pagamento, conta_id, historico_pagamentos').eq('id', LANC).maybeSingle()
const { data: movDepois } = await s.from('movimentos_caixa').select('forma_pagamento, valor, motivo').eq('id', MOV).maybeSingle()
console.log('\nDEPOIS:', JSON.stringify(depois))
console.log('movimento:', JSON.stringify(movDepois))
