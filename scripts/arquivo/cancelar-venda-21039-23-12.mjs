// CANCELA a venda #21039 (R$ 98,00 em PIX, 23/12 14:38, caixa aberto de Teresópolis
// 2d453c60) — venda lançada em duplicidade: o MOHAMED já tinha as duas peças no fiado
// (#20980 frontal R$ 67,00 às 12:51 e #21012 tampa R$ 31,00 às 13:48) e o PIX de R$ 98,00
// dele (comprovante 13:41:56) virou pagamento de uma venda nova. Pedido do dono em 23/12.
//
// Só o cancelar_venda: devolve 2 peças ao estoque, apaga o a receber "Venda #21039" e o PIX
// de R$ 98,00 sai do caixa sozinho (o caixa só soma venda concluída; PIX não gera movimento).
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/cancelar-venda-21039-23-12.mjs [--aplicar]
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
const sp = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-')

const VENDA = '25f3cc75-cebd-400e-bef8-ff4361a134b3'   // #21039
const CAIXA = '2d453c60-ae46-40ec-b0aa-91ff0dc9b4d3'

const { data: v } = await s.from('vendas').select('*').eq('id', VENDA).maybeSingle()
if (!v) { console.error('venda não encontrada'); process.exit(1) }
if (v.status === 'cancelada') { console.error('venda já está cancelada'); process.exit(0) }
const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario').eq('venda_id', VENDA)
const { data: pags } = await s.from('pagamentos_venda').select('valor, forma_pagamento_id, status').eq('venda_id', VENDA)
const { data: lanc } = await s.from('lancamentos').select('id, descricao, tipo, status, valor, valor_pago').eq('venda_id', VENDA)

console.log('venda #21039:', JSON.stringify({ total: v.total, status: v.status, criada: sp(v.created_at), caixa: v.caixa_id }))
for (const i of it ?? []) {
  const { data: pr } = await s.from('produtos').select('nome').eq('id', i.produto_id).maybeSingle()
  console.log(`  item ${i.quantidade} x ${brl(i.preco_unitario)} | ${pr?.nome ?? i.produto_id}`)
}
console.log('pagamentos:', JSON.stringify((pags ?? []).map((p) => `${p.status} ${brl(p.valor)}`)))
console.log('recebíveis:', JSON.stringify((lanc ?? []).map((l) => `${l.descricao} ${l.status} ${brl(l.valor)}`)))

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-cancelar-venda-21039-23-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  venda_antes: v,
  itens: it ?? [],
  pagamentos: pags ?? [],
  lancamentos_antes: lanc ?? [],
  DESFAZER: 'restaurar "venda_antes" (status concluida e observacoes anteriores), reinserir "lancamentos_antes" e pagamentos, e baixar do estoque as peças devolvidas',
}, null, 1))

const { data: r, error } = await s.rpc('cancelar_venda', {
  p_venda_id: VENDA,
  p_motivo: 'Venda lançada em duplicidade — o MOHAMED já tinha as duas peças no fiado (#20980 e #21012); o PIX de R$ 98,00 foi baixado indevidamente',
})
if (error) throw new Error('cancelar_venda: ' + error.message)
console.log('\ncancelar_venda:', JSON.stringify(r))

const { data: vd } = await s.from('vendas').select('numero, status, observacoes').eq('id', VENDA).maybeSingle()
console.log('venda agora:', JSON.stringify(vd))
const { data: esp } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('gaveta esperada do caixa (não muda): R$', brl(esp))
console.log('backup + DESFAZER:', arquivo)
