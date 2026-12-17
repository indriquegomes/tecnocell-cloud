// CANCELA a venda #19915 (MOHAMED, frontal Motorola G05 vivid, R$ 77,00) e o recebimento
// de R$ 77,00 em PIX que ela gerou no caixa — o mesmo PIX já tinha quitado a venda #19929.
// Autorizado pelo dono ("cancela essa 19915") em 17/12/2026.
//
// 1. cancelar_venda (#19915) — devolve 1 frontal ao estoque e apaga o a receber 5a4b46fb;
// 2. apaga o movimento "Fiado recebido — MOHAMED" (PIX R$ 77,00, 17:17:39, lanc 5a4b46fb)
//    do caixa aberto de Teresópolis (81791d01) — o cancelar_venda não mexe em movimento.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node scripts/arquivo/cancelar-venda-19915-17-12.mjs [--aplicar]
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

const VENDA = 'c6d79a5a-2a87-498f-9fc8-bfe00e76a4d4'   // #19915
const CAIXA = '541dfa08-dac5-4828-a7cd-5863f340ca41'
const LANC_FIADO = '5a4b46fb-909e-4625-9d7e-cc71301ed2ec'

const { data: v, error: eV } = await s.from('vendas').select('*').eq('id', VENDA).maybeSingle()
if (eV) throw new Error(eV.message)
if (!v) { console.error('venda não encontrada'); process.exit(1) }
if (v.status === 'cancelada') { console.error('venda já está cancelada'); process.exit(0) }
const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario').eq('venda_id', VENDA)
const { data: lanc } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao').eq('venda_id', VENDA)
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).eq('lancamento_id', LANC_FIADO)
const { data: c } = await s.from('caixas').select('id, status, aberto_em').eq('id', CAIXA).maybeSingle()
const { data: rpcAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })

console.log('venda #19915:', JSON.stringify({ total: v.total, status: v.status, criada: sp(v.created_at) }))
for (const i of it ?? []) {
  const { data: pr } = await s.from('produtos').select('nome, estoque').eq('id', i.produto_id).maybeSingle()
  console.log(` item ${i.quantidade} x ${brl(i.preco_unitario)} | ${pr?.nome ?? i.produto_id} | estoque hoje ${pr?.estoque ?? '?'}`)
}
console.log('recebíveis da venda:', JSON.stringify((lanc ?? []).map((x) => `${x.tipo} ${x.status} ${brl(x.valor)} ${x.forma_pagamento ?? '-'} ${x.descricao} ${x.id}`)))
console.log('movimentos do caixa ligados ao fiado:', JSON.stringify((movs ?? []).map((m) => `${sp(m.created_at)} ${m.tipo} ${m.forma_pagamento} ${brl(m.valor)} ${m.motivo} ${m.id}`)))
console.log('caixa:', c?.id, c?.status, '| aberto', sp(c?.aberto_em), '| esperado da gaveta R$', brl(rpcAntes), '(PIX não mexe)')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, venda_antes: v, itens: it ?? [], lancamentos_antes: lanc ?? [], movimentos_antes: movs ?? [], DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-cancelar-venda-19915-17-12-${agora.replace(/[:.]/g, '-')}.json`

const { data: r, error } = await s.rpc('cancelar_venda', {
  p_venda_id: VENDA,
  p_motivo: 'Nota a mais do mesmo cliente MOHAMED — o PIX de R$ 77,00 já quitou a venda #19929',
})
if (error) throw new Error('cancelar_venda: ' + error.message)
console.log('\ncancelar_venda:', JSON.stringify(r))

if (movs?.length) {
  for (const m of movs) {
    const { error: eM } = await s.from('movimentos_caixa').delete().eq('id', m.id)
    if (eM) throw new Error('apagar movimento do caixa: ' + eM.message)
  }
}
backup.DESFAZER = {
  'venda': 'a venda virou cancelada com o estoque devolvido e o recebível apagado — para voltar, restaurar "venda_antes", reinserir "lancamentos_antes" e baixar 1 unidade do estoque',
  'movimento': 'reinserir "movimentos_antes" em movimentos_caixa',
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const { data: vd } = await s.from('vendas').select('numero, status').eq('id', VENDA).maybeSingle()
const { data: rpcDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('venda #19915 agora:', vd?.status, '| esperado da gaveta R$', brl(rpcDepois), '(não muda)')
console.log('backup + DESFAZER:', arquivo)
