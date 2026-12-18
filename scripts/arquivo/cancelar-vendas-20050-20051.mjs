// CANCELA as vendas #20050 e #20051 (Petrópolis, 18/12), lançadas em PIX por engano — o
// cliente não fez esses pedidos. Ordem do dono: "apenas cancelar o lançamento no sistema".
//
// Usa o RPC cancelar_venda: devolve o estoque, tira o recebível e deixa a venda como
// cancelada. Essas duas não têm movimento de caixa (venda PIX não gera movimento — o PIX
// do caixa é lido de pagamentos_venda), então cancelar já tira o valor do PIX do caixa.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node scripts/arquivo/cancelar-vendas-20050-20051.mjs [--aplicar]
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

const VENDAS = ['a604e4cf-988a-4961-870e-5122ffb01c4e', 'ed202bd0-796f-4b2f-9df7-c5f67d39803f'] // #20050, #20051
const MOTIVO = 'Lançada em PIX por engano — o cliente não fez esse pedido (correção pedida pelo dono)'

const antes = []
for (const id of VENDAS) {
  const { data: v } = await s.from('vendas').select('*').eq('id', id).maybeSingle()
  if (!v) { console.log('venda não encontrada:', id); continue }
  const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario, total_item').eq('venda_id', id)
  const { data: pv } = await s.from('pagamentos_venda').select('valor, taxa, status, forma_pagamento_id').eq('venda_id', id)
  const { data: l } = await s.from('lancamentos').select('*').eq('venda_id', id)
  antes.push({ venda: v, itens: it ?? [], pagamentos: pv ?? [], lancamentos: l ?? [] })
  console.log(`#${v.numero} | R$ ${brl(v.total)} | ${v.status} | ${sp(v.created_at)} | caixa ${String(v.caixa_id).slice(0, 8)} | itens ${(it ?? []).map((i) => `${i.quantidade}x ${brl(i.preco_unitario)}`).join(' + ')} | pagto ${(pv ?? []).map((p) => `${brl(p.valor)} ${p.status}`).join(', ')} | recebível ${(l ?? []).map((x) => `${x.status} ${brl(x.valor)}`).join(', ')}`)
}

// PIX do caixa de Petrópolis antes/depois (conferência)
const CAIXA = antes[0]?.venda?.caixa_id
const { data: c } = await s.from('caixas').select('id, status, aberto_em, loja_id').eq('id', CAIXA).maybeSingle()
const pixCaixa = async () => {
  const { data: vendas } = await s.from('vendas').select('id').eq('caixa_id', CAIXA).eq('status', 'concluida')
  const ids = (vendas ?? []).map((x) => x.id)
  let tot = 0
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await s.from('pagamentos_venda').select('valor, status, formas_pagamento(tipo)').in('venda_id', ids.slice(i, i + 100))
    for (const p of data ?? []) if (p.status === 'pago' && p.formas_pagamento?.tipo === 'pix') tot += Number(p.valor)
  }
  return tot
}
const pixAntes = await pixCaixa()
console.log(`\ncaixa ${CAIXA?.slice(0, 8)} | ${c?.status} | aberto ${sp(c?.aberto_em)} | PIX de vendas agora: R$ ${brl(pixAntes)}`)
console.log(`depois de cancelar as duas (R$ ${brl(antes.reduce((t, a) => t + Number(a.venda.total), 0))}): R$ ${brl(pixAntes - antes.reduce((t, a) => t + Number(a.venda.total), 0))}`)

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, antes, DESFAZER: 'restaurar cada venda como está em "antes" (status, itens, pagamentos, lançamentos) e baixar 1 unidade de cada item do estoque' }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-cancelar-vendas-20050-20051-${agora.replace(/[:.]/g, '-')}.json`

for (const { venda } of antes) {
  const { data: r, error } = await s.rpc('cancelar_venda', { p_venda_id: venda.id, p_motivo: MOTIVO })
  if (error) throw new Error(`cancelar_venda #${venda.numero}: ${error.message}`)
  console.log(`cancelada #${venda.numero}:`, JSON.stringify(r))
  backup.resultado = backup.resultado ?? []
  backup.resultado.push({ numero: venda.numero, r })
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const pixDepois = await pixCaixa()
console.log('\nPIX de vendas no caixa agora: R$', brl(pixDepois))
for (const { venda } of antes) {
  const { data: v } = await s.from('vendas').select('numero, status').eq('id', venda.id).maybeSingle()
  console.log(`#${v?.numero}:`, v?.status)
}
console.log('backup + DESFAZER:', arquivo)
