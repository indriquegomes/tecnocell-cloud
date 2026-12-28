// ACERTO DAS COBRANÇAS QUE O MOTOBOY RECEBEU NA RUA NO SÁBADO 26/12 (lançado em 28/12).
//
// Palavras do dono: "Cliente Amauri junior Recebi 224,00 · Center Cell 160,00 · Lucas maia
// 76,00 · Total 460,00 · Retirei 298,00 ... Sobrou pro acerto na loja 192,00 acerta tudo pra
// mim" e depois "esse foi o valor pago ao Rafael das corridas dele, ele recebeu na rua e já
// retirou o dele e eu abati no sistema, você tem apenas sincronizar tudo".
//
// O que existe no app e casa com o que ele passou (os três fiados de 26/12, em Teresópolis,
// todos ainda pendentes):
//   #21315 AMAURI JUNIOR  R$ 224,00
//   #21340 CENTER CEL     R$ 157,00   <- o dono falou 160,00; o fiado é 157,00
//   #21384 LUCAS MAIA     R$  76,00
// Soma R$ 457,00. O pagamento ao motoboy Rafael Thomaz De Souza já está lançado desde 27/12
// (categoria motoboy, Dinheiro, pago, SEM movimento de caixa — o dinheiro nunca passou pela
// gaveta) no valor de R$ 298,00. Sobra que entra na loja: 457,00 − 298,00 = R$ 159,00.
// (Com os números dele, 224 + 160 + 76 = 460,00 − 298,00 = R$ 162,00; os R$ 192,00 que ele
// citou não fecham com nenhuma das duas contas — diferença de R$ 30,00 sem registro. Fica
// anotado para ele conferir; o que se lança aqui é o que tem lastro no app.)
//
// O que este script faz:
//  1. baixa os três fiados em Dinheiro pela RPC receber_fiado_reais (mesma do F9), sem
//     movimento de caixa — o dinheiro foi recebido na rua pelo motoboy, e o caixa de 26/12
//     (b5171201) já está fechado com a contagem dele;
//  2. lança no caixa ABERTO de hoje (Teresópolis 341f7521) um recebimento em dinheiro de
//     R$ 159,00 — o acerto que sobra para a loja.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/acerto-cobrancas-rua-rafael-28-12.mjs [--aplicar]
import fs from 'node:fs'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const r2 = (n) => Math.round(Number(n) * 100) / 100

const LOJA_TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const CAIXA_HOJE = '341f7521-732f-4cb9-a1ae-bc9af6d5fc4e'   // caixa aberto de Teresópolis (28/12 08:01)
const PAGO_MOTOBOY = 298

const FIADOS = [
  { id: null, numero: 21315, pessoa: 'AMAURI JUNIOR', valor: 224 },
  { id: null, numero: 21340, pessoa: 'CENTER CEL', valor: 157 },
  { id: null, numero: 21384, pessoa: 'LUCAS MAIA', valor: 76 },
]

// ── 1. LER e CONFERIR ───────────────────────────────────────────────────────
const antes = []
for (const f of FIADOS) {
  const { data: l } = await s.from('lancamentos')
    .select('*')
    .eq('loja_id', LOJA_TERE).eq('tipo', 'receber').eq('descricao', `A Receber — Fiado #${f.numero}`)
    .maybeSingle()
  if (!l) throw new Error(`fiado #${f.numero}: não achei — pare`)
  if (l.status !== 'pendente') throw new Error(`fiado #${f.numero}: está ${l.status}, não pendente — pare`)
  if (r2(l.valor) !== f.valor) throw new Error(`fiado #${f.numero}: valor ${l.valor} não é ${f.valor} — pare`)
  if (Number(l.valor_pago ?? 0) !== 0) throw new Error(`fiado #${f.numero}: já tem ${l.valor_pago} pago — pare`)
  if (l.pessoa_nome !== f.pessoa) throw new Error(`fiado #${f.numero}: cliente é ${l.pessoa_nome}, não ${f.pessoa} — pare`)
  f.id = l.id
  antes.push(l)
  console.log(`#${f.numero} ${f.pessoa} — R$ ${brl(l.valor)} — ${l.status} — venc ${String(l.data_vencimento).slice(0, 10)}`)
}

const { data: cx } = await s.from('caixas').select('id, loja_id, status, aberto_em, valor_abertura').eq('id', CAIXA_HOJE).maybeSingle()
if (!cx) throw new Error('não achei o caixa de hoje — pare')
if (cx.status !== 'aberto') throw new Error(`o caixa ${CAIXA_HOJE} está ${cx.status}, não aberto — pare`)
if (cx.loja_id !== LOJA_TERE) throw new Error('o caixa de hoje não é de Teresópolis — pare')
console.log(`\ncaixa aberto: ${cx.id} — Teresópolis, aberto ${String(cx.aberto_em).slice(0, 16)}`)

const { data: moto } = await s.from('lancamentos')
  .select('id, descricao, valor, status, forma_pagamento, data_pagamento, categoria, pessoa_nome')
  .ilike('pessoa_nome', '%Rafael Thomaz%').eq('categoria', 'motoboy')
  .gte('data_vencimento', '2026-12-26').lte('data_vencimento', '2026-12-27').maybeSingle()
if (!moto) throw new Error('não achei o pagamento de motoboy de 26/12 do Rafael Thomaz De Souza — pare')
if (r2(moto.valor) !== PAGO_MOTOBOY) throw new Error(`o pagamento do Rafael é ${moto.valor}, não ${PAGO_MOTOBOY} — pare`)
if (moto.status !== 'pago') throw new Error(`o pagamento do Rafael está ${moto.status} — pare`)
console.log(`pagamento do motoboy já lançado: R$ ${brl(moto.valor)} | ${moto.forma_pagamento} | pago em ${String(moto.data_pagamento).slice(0, 16)} | ${moto.descricao}`)
const { data: movMoto } = await s.from('movimentos_caixa').select('id').eq('lancamento_id', moto.id)
if ((movMoto ?? []).length > 0) throw new Error('o pagamento do motoboy tem movimento de caixa — conferir à mão')

const recebido = FIADOS.reduce((t, f) => t + f.valor, 0)
const sobra = r2(recebido - PAGO_MOTOBOY)
console.log(`\nrecebido na rua: R$ ${brl(recebido)} (224 + 157 + 76)`)
console.log(`menos o pagamento do motoboy: R$ ${brl(PAGO_MOTOBOY)}`)
console.log(`SOBRA para o acerto na loja: R$ ${brl(sobra)}`)
console.log('(com os números do dono — Center Cell 160 — daria R$ 162,00; os R$ 192,00 citados não fecham com nenhuma conta)')

const { data: jaMov } = await s.from('movimentos_caixa').select('id')
  .eq('caixa_id', CAIXA_HOJE).eq('tipo', 'recebimento').eq('forma_pagamento', 'Dinheiro')
  .ilike('motivo', '%Acerto do motoboy%')
if ((jaMov ?? []).length > 0) throw new Error('já existe movimento de acerto do motoboy neste caixa — pare')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar para valer.'); process.exit(0) }

// ── 2. BACKUP ────────────────────────────────────────────────────────────────
const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-acerto-cobrancas-rua-${agora.replace(/[:.]/g, '-')}.json`
const idMov = crypto.randomUUID()
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Sincronizar as cobranças que o motoboy Rafael Thomaz De Souza recebeu na rua em 26/12 (Amauri Junior 224,00 + Center Cell 157,00 + Lucas Maia 76,00) e o acerto de R$ 159,00 no caixa de 28/12',
  antes,
  criados: { movimento_acerto: idMov },
  DESFAZER: [
    `delete from movimentos_caixa where id = '${idMov}';`,
    ...antes.map((l) => `update lancamentos set valor_pago = 0, status = 'pendente', forma_pagamento = null, conta_id = null, data_pagamento = null, historico_pagamentos = '${JSON.stringify(l.historico_pagamentos ?? [])}'::jsonb where id = '${l.id}';`),
  ].join('\n'),
}, null, 1))
console.log('\nbackup:', arquivo)

// ── 3. GRAVAR ────────────────────────────────────────────────────────────────
for (const f of FIADOS) {
  const hist = [{
    data: agora,
    forma: 'Dinheiro',
    valor: f.valor,
    observacao: 'Recebido na rua pelo motoboy Rafael Thomaz De Souza em 26/12/2026 — acerto lançado em 28/12',
  }]
  const { error } = await s.rpc('receber_fiado_reais', {
    p_lancamento_id: f.id,
    p_valor: f.valor,
    p_forma: 'Dinheiro',
    p_historico: hist,
    p_conta_id: null,
    p_loja_id: LOJA_TERE,
  })
  if (error) throw new Error(`fiado #${f.numero}: erro ao dar baixa: ${error.message}`)
}

const { error: eM } = await s.from('movimentos_caixa').insert({
  id: idMov,
  caixa_id: CAIXA_HOJE,
  tipo: 'recebimento',
  motivo: 'Acerto do motoboy Rafael Thomaz De Souza — sobra das cobranças recebidas na rua em 26/12 (AMAURI JUNIOR 224,00 + CENTER CEL 157,00 + LUCAS MAIA 76,00 − 298,00 pagos a ele)',
  forma_pagamento: 'Dinheiro',
  valor: sobra,
  lancamento_id: null,
  origem: 'correcao',
})
if (eM) throw new Error(`erro ao lançar o acerto no caixa: ${eM.message}`)

// ── 4. CONFERIR ──────────────────────────────────────────────────────────────
console.log('\n── DEPOIS ──')
for (const f of FIADOS) {
  const { data: l } = await s.from('lancamentos').select('descricao, valor, valor_pago, status, forma_pagamento, data_pagamento, historico_pagamentos').eq('id', f.id).maybeSingle()
  console.log(`#${f.numero} ${f.pessoa}: R$ ${brl(l.valor)} | pago R$ ${brl(l.valor_pago)} | ${l.status} | ${l.forma_pagamento} | ${String(l.data_pagamento).slice(0, 16)}`)
}
const { data: mov } = await s.from('movimentos_caixa').select('id, tipo, forma_pagamento, valor, motivo, created_at').eq('id', idMov).maybeSingle()
console.log('movimento do acerto:', JSON.stringify(mov))
const { data: esperado } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA_HOJE })
console.log('valor esperado do caixa de hoje (RPC):', JSON.stringify(esperado))
