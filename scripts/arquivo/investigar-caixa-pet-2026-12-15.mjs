// SÓ LÊ. Onde estão os R$ 92,00 (EVANIR) e os R$ 60,00 (JHONATAN OLIVEIRA) no caixa
// aberto de Petrópolis, e o que o painel de PIX sem comprovante está acusando.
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
const CAIXA = '79c0c226-331d-45f6-a9ac-d4f9af1ce3a3'
const PET = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
const CHAT_PET = -5388974048

console.log('=== movimentos do caixa com valor 92, 60 ou 152 ===')
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
for (const m of movs ?? []) {
  if ([92, 60, 152].includes(Number(m.valor))) console.log(JSON.stringify({ id: m.id, tipo: m.tipo, forma: m.forma_pagamento, valor: m.valor, motivo: m.motivo, origem: m.origem, lanc: m.lancamento_id, quando: sp(m.created_at) }))
}
console.log('todos os movimentos do caixa:', (movs ?? []).length)
const porTipo = {}
for (const m of movs ?? []) porTipo[`${m.tipo}·${m.forma_pagamento}`] = (porTipo[`${m.tipo}·${m.forma_pagamento}`] ?? 0) + Number(m.valor)
console.log('por tipo/forma:', JSON.stringify(Object.fromEntries(Object.entries(porTipo).map(([k, v]) => [k, Number(v).toFixed(2)]))))

console.log('\n=== lançamentos de hoje com EVANIR / JHONATAN (Petrópolis) ===')
const { data: pes } = await s.from('pessoas').select('id, nome, telefone').or('nome.ilike.%EVANIR%,nome.ilike.%JHONATAN%').limit(20)
for (const p of pes ?? []) {
  console.log(` - ${p.nome} (${p.id}) tel ${p.telefone ?? '-'}`)
  const { data: ls } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, created_at, loja_id, historico_pagamentos')
    .eq('pessoa_id', p.id).gte('created_at', '2026-12-14T00:00:00-03:00').order('created_at')
  for (const l of ls ?? []) console.log(`     ${sp(l.created_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? 0} | ${l.forma_pagamento ?? '-'} | ${l.descricao} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.id}`)
}

console.log('\n=== vendas de hoje em Petrópolis cujo PIX é 92 ou 60, ou total 92/60/152 ===')
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, pessoa_id, created_at, caixa_id').eq('loja_id', PET).gte('created_at', '2026-12-15T00:00:00-03:00')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, taxa, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
for (const p of pags) {
  const v = (vendas ?? []).find((x) => x.id === p.venda_id)
  const val = Number(p.valor ?? 0)
  if ([92, 60, 152].includes(val) || [92, 60, 152].includes(Number(v?.total ?? 0))) {
    console.log(` #${v?.numero} | total R$ ${brl(v?.total)} | ${p.formas_pagamento?.nome} R$ ${brl(val)} | ${sp(v?.created_at)} | caixa ${String(v?.caixa_id).slice(0, 8)} | cliente ${v?.pessoa_id ?? '-'} | ${v?.id}`)
  }
}

console.log('\n=== PIX do caixa x comprovantes do grupo Petrópolis (hoje) ===')
const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em')
  .eq('telegram_chat_id', CHAT_PET).gte('recebido_em', '2026-12-15T08:01:38-03:00').order('recebido_em')
let totComp = 0
for (const c of comps ?? []) { if (c.status !== 'apagado' && c.status !== 'furo') totComp += Number(c.valor ?? 0) }
console.log('comprovantes no grupo:', (comps ?? []).length, '| soma (sem apagados): R$', brl(totComp))
for (const c of comps ?? []) console.log(`  ${sp(c.recebido_em)} | R$ ${brl(c.valor)} | ${c.pagador} → ${c.destinatario} | ${c.cliente_sistema ?? '-'} | ${c.status}`)
