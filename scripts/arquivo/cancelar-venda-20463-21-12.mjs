// CANCELA a venda #20463 (ADRIANO SILVA DE SIQUEIRA, placa conector Motorola G10/G20,
// R$ 15,00 em PIX, 21/12 12:22) — o mesmo PIX foi lançado duas vezes: a venda boa é a
// #20496 (13:29, mesmo item, mesmo valor). O comprovante de 12:21:57 é o único (o das
// 13:30 é reenvio do mesmo ID de transação e o bot marcou 'duplicado').
// Autorizado pelo dono em 21/12/2026 ("20463 - cancelar essa venda no pix, foi lançada 2 vezes").
//
// Só o cancelar_venda: venda em PIX não gera movimento de caixa, então não há nada para
// apagar em movimentos_caixa.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/cancelar-venda-20463-21-12.mjs [--aplicar]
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

const VENDA = '752924d8-a110-4908-a3be-811a0bd374a6'   // #20463
const CAIXA = '9594cd0c-eec9-4bb0-8e75-dfd5f653b369'   // caixa aberto de Teresópolis (21/12 09:08)

const { data: v } = await s.from('vendas').select('*').eq('id', VENDA).maybeSingle()
if (!v) { console.error('venda não encontrada'); process.exit(1) }
if (v.status === 'cancelada') { console.error('venda já está cancelada'); process.exit(0) }
const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario').eq('venda_id', VENDA)
const { data: lanc } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, descricao').eq('venda_id', VENDA)
const { data: pags } = await s.from('pagamentos_venda').select('valor, forma_pagamento_id, status').eq('venda_id', VENDA)
const { data: c } = await s.from('caixas').select('id, status, aberto_em').eq('id', CAIXA).maybeSingle()
const { data: movs } = await s.from('movimentos_caixa').select('id').eq('caixa_id', CAIXA).in('lancamento_id', (lanc ?? []).map((l) => l.id).concat(['00000000-0000-0000-0000-000000000000']))

console.log('venda #20463:', JSON.stringify({ total: v.total, status: v.status, criada: sp(v.created_at) }))
for (const i of it ?? []) {
  const { data: pr } = await s.from('produtos').select('nome').eq('id', i.produto_id).maybeSingle()
  const { data: es } = await s.from('estoque').select('quantidade').eq('produto_id', i.produto_id).eq('deposito_id', v.deposito_id).maybeSingle()
  console.log(` item ${i.quantidade} x ${brl(i.preco_unitario)} | ${pr?.nome ?? i.produto_id} | estoque no depósito ${es?.quantidade ?? '?'}`)
}
console.log('pagamentos:', JSON.stringify((pags ?? []).map((p) => `${p.status} ${brl(p.valor)}`)))
console.log('recebíveis da venda:', JSON.stringify((lanc ?? []).map((l) => `${l.tipo} ${l.status} ${brl(l.valor)} ${l.descricao}`)))
console.log('movimentos de caixa ligados:', (movs ?? []).length)
console.log('caixa:', c?.id, c?.status, '| aberto', sp(c?.aberto_em))
console.log('a venda boa é a #20496 (13:29, mesmo item e valor) — ela fica.')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-cancelar-venda-20463-21-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  venda_antes: v,
  itens: it ?? [],
  pagamentos: pags ?? [],
  lancamentos_antes: lanc ?? [],
  DESFAZER: 'restaurar "venda_antes" (status concluida, observacoes anteriores), reinserir "lancamentos_antes" se houver, e baixar 1 unidade do produto no depósito da venda',
}, null, 1))

const { data: r, error } = await s.rpc('cancelar_venda', {
  p_venda_id: VENDA,
  p_motivo: 'Venda lançada duas vezes com o mesmo PIX de R$ 15,00 — a venda boa é a #20496',
})
if (error) throw new Error('cancelar_venda: ' + error.message)
console.log('\ncancelar_venda:', JSON.stringify(r))

const { data: vd } = await s.from('vendas').select('numero, status, observacoes').eq('id', VENDA).maybeSingle()
console.log('venda #20463 agora:', JSON.stringify(vd))
const { data: es2 } = await s.from('estoque').select('quantidade').eq('produto_id', it?.[0]?.produto_id).eq('deposito_id', v.deposito_id).maybeSingle()
console.log('estoque do item agora:', es2?.quantidade)
console.log('backup + DESFAZER:', arquivo)
