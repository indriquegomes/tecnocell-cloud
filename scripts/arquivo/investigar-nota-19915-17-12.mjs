// SÓ LÊ. 17/12 Teresópolis: nota #19915 (frontal G05 com aro vivid, R$ 77,00) e a venda
// irmã do mesmo cliente, as duas quitadas com o mesmo PIX.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

const { data: v } = await s.from('vendas').select('*').eq('numero', 19915).maybeSingle()
if (!v) { console.log('venda 19915 não encontrada'); process.exit(0) }
console.log('=== VENDA #19915 ===')
console.log(JSON.stringify({ id: v.id, numero: v.numero, total: v.total, status: v.status, caixa_id: v.caixa_id, pessoa_id: v.pessoa_id,
  created_at: sp(v.created_at), forma_pagamento_id: v.forma_pagamento_id, desconto: v.desconto, observacoes: v.observacoes }, null, 1))

const mostrar = async (vendaId, titulo) => {
  const { data: it } = await s.from('itens_venda').select('produto_id, quantidade, preco_unitario, total_item').eq('venda_id', vendaId)
  const { data: pv } = await s.from('pagamentos_venda').select('valor, taxa, status, formas_pagamento(nome, tipo), created_at').eq('venda_id', vendaId)
  const { data: l } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, data_pagamento, historico_pagamentos').eq('venda_id', vendaId)
  console.log(`\n${titulo}`)
  for (const i of it ?? []) {
    const { data: pr } = await s.from('produtos').select('nome').eq('id', i.produto_id).maybeSingle()
    console.log(`  item ${i.quantidade} x ${brl(i.preco_unitario)} = ${brl(i.total_item)} | ${pr?.nome ?? i.produto_id}`)
  }
  console.log('  pagamentos:', JSON.stringify((pv ?? []).map((p) => `${p.formas_pagamento?.nome} ${brl(p.valor)} ${p.status} ${sp(p.created_at)}`)))
  console.log('  lançamentos:', JSON.stringify((l ?? []).map((x) => `${x.tipo} ${x.status} ${brl(x.valor)} pago ${x.valor_pago ?? 0} ${x.forma_pagamento ?? '-'} ${x.descricao} hist=${JSON.stringify(x.historico_pagamentos ?? [])} ${x.id}`)))
}
await mostrar(v.id, '=== ITENS E PAGAMENTOS DA #19915 ===')

// cliente
if (v.pessoa_id) {
  const { data: pes } = await s.from('pessoas').select('id, nome, telefone, cpf_cnpj').eq('id', v.pessoa_id).maybeSingle()
  console.log('\ncliente:', JSON.stringify(pes))
  const { data: vs } = await s.from('vendas').select('id, numero, total, status, created_at, caixa_id').eq('pessoa_id', v.pessoa_id)
    .gte('created_at', '2026-12-16T00:00:00-03:00').order('created_at')
  console.log('\n=== vendas desse cliente desde 16/12 ===', (vs ?? []).length)
  for (const x of vs ?? []) console.log(`  #${x.numero} | R$ ${brl(x.total)} | ${x.status} | ${sp(x.created_at)} | caixa ${String(x.caixa_id ?? '').slice(0, 8)}`)
  for (const x of vs ?? []) if (x.id !== v.id) await mostrar(x.id, `=== ITENS DA #${x.numero} ===`)
}

// caixa da venda
const { data: c } = await s.from('caixas').select('*').eq('id', v.caixa_id).maybeSingle()
console.log('\n=== CAIXA ===', JSON.stringify({ id: c?.id, loja: c?.loja_id, status: c?.status, aberto: sp(c?.aberto_em), fechado: c?.fechado_em ? sp(c.fechado_em) : null, abertura: c?.valor_abertura, fechamento: c?.valor_fechamento }))
if (c) {
  const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: c.id })
  console.log('esperado da gaveta: R$', brl(rpc))
  const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', c.id).order('created_at')
  console.log('movimentos do caixa:', (movs ?? []).length)
  for (const m of movs ?? []) {
    if (Number(m.valor) !== 77 && !String(m.motivo ?? '').toUpperCase().includes('FRONTAL')) continue
    console.log(`  ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${m.lancamento_id ?? '-'}`)
  }
}

// comprovantes de 77 hoje
console.log('\n=== COMPROVANTES de R$ 77,00 desde 16/12 ===')
const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em, telegram_chat_id, data_pix')
  .eq('valor', 77).gte('recebido_em', '2026-12-16T00:00:00-03:00').order('recebido_em')
for (const x of comps ?? []) console.log(`  ${sp(x.recebido_em)} | chat ${x.telegram_chat_id} | R$ ${brl(x.valor)} | ${x.pagador} → ${x.destinatario} | ${x.cliente_sistema ?? '-'} | ${x.status} | data_pix ${x.data_pix}`)
