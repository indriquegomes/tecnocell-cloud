// SÓ LÊ. Caixa de Teresópolis de 15/12: situação e os itens que o dono apontou.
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
const TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'

const { data: caixas } = await s.from('caixas').select('*').eq('loja_id', TERE).order('aberto_em', { ascending: false }).limit(3)
console.log('=== CAIXAS TERESÓPOLIS ===')
for (const c of caixas ?? []) console.log(JSON.stringify({ id: c.id, status: c.status, aberto: sp(c.aberto_em), fechado: sp(c.fechado_em), abertura: c.valor_abertura, fechamento: c.valor_fechamento, obs: c.obs_fechamento }))
const aberto = (caixas ?? []).find((c) => c.status === 'aberto')
if (!aberto) { console.log('nenhum caixa aberto em Teresópolis'); process.exit(0) }
const CAIXA = aberto.id
const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\ncaixa aberto:', CAIXA, '| esperado da gaveta R$', brl(rpc))

// movimentos do caixa
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).order('created_at')
const porTF = {}
for (const m of movs ?? []) { const k = `${m.tipo}·${m.forma_pagamento}`; porTF[k] = (porTF[k] ?? 0) + Number(m.valor) }
console.log('movimentos por tipo/forma:', JSON.stringify(Object.fromEntries(Object.entries(porTF).map(([k, v]) => [k, Number(v).toFixed(2)]))))

// vendas: PIX, dinheiro
const { data: vendas } = await s.from('vendas').select('id, numero, total, status, created_at, pessoa_id').eq('caixa_id', CAIXA).eq('status', 'concluida')
const ids = (vendas ?? []).map((v) => v.id)
const pags = []
for (let i = 0; i < ids.length; i += 100) {
  const { data } = await s.from('pagamentos_venda').select('venda_id, valor, taxa, status, formas_pagamento(nome, tipo)').in('venda_id', ids.slice(i, i + 100))
  pags.push(...(data ?? []))
}
const porTipo = {}
for (const p of pags) { if (p.status !== 'pago') continue; const t = p.formas_pagamento?.tipo ?? '?'; porTipo[t] = (porTipo[t] ?? 0) + Number(p.valor ?? 0) }
console.log('vendas do caixa:', (vendas ?? []).length, '| por tipo:', JSON.stringify(Object.fromEntries(Object.entries(porTipo).map(([k, v]) => [k, Number(v).toFixed(2)]))))

// 1) JONATHAN MATHEUS VICTORIA DA ROCHA 13:09 (62,00 e 50,63)
console.log('\n=== JONATHAN MATHEUS VICTORIA DA ROCHA — baixas de 15/12 ===')
const { data: pes } = await s.from('pessoas').select('id, nome, telefone').ilike('nome', '%JONATHAN MATHEUS%')
for (const p of pes ?? []) {
  console.log(' cadastro', p.nome, p.id)
  const { data: ls } = await s.from('lancamentos').select('*').eq('pessoa_id', p.id).gte('updated_at', '2026-12-15T00:00:00-03:00').order('updated_at')
  for (const l of ls ?? []) console.log(`   ${sp(l.updated_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? 0} | ${l.forma_pagamento ?? '-'} | ${l.descricao} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.id}`)
}

// 2) MICHEL GARCIA 18:13 (122,00 e 18,00)
console.log('\n=== MICHEL GARCIA — movimentos de 15/12 ===')
const { data: movMic } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).ilike('motivo', '%MICHEL GARCIA%').order('created_at')
for (const m of movMic ?? []) console.log(` ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${m.lancamento_id} | ${m.id}`)
for (const m of movMic ?? []) {
  if (!m.lancamento_id) continue
  const { data: l } = await s.from('lancamentos').select('id, valor, valor_pago, status, forma_pagamento, descricao, pessoa_nome, data_pagamento, historico_pagamentos').eq('id', m.lancamento_id).maybeSingle()
  console.log('   lançamento:', JSON.stringify({ valor: l?.valor, valor_pago: l?.valor_pago, status: l?.status, forma: l?.forma_pagamento, desc: l?.descricao, pessoa: l?.pessoa_nome, pag: sp(l?.data_pagamento) }))
}

// 3) ALVARO COELHO (IMBIU) 08:35
console.log('\n=== ALVARO COELHO / IMBIU ===')
const { data: movAlv } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA).ilike('motivo', '%ALVARO%').order('created_at')
for (const m of movAlv ?? []) console.log(` ${sp(m.created_at)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo} | lanc ${m.lancamento_id} | ${m.id}`)

// 4) comprovantes do grupo Teresópolis hoje
const CHAT_TERE = -5518480222
const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em')
  .eq('telegram_chat_id', CHAT_TERE).gte('recebido_em', aberto.aberto_em).order('recebido_em')
console.log('\ncomprovantes no grupo Teresópolis:', (comps ?? []).length)
console.log('soma (com apagados): R$', brl((comps ?? []).reduce((t, x) => t + (Number(x.valor) || 0), 0)))
console.log('soma (só extraido): R$', brl((comps ?? []).filter((x) => x.status !== 'apagado').reduce((t, x) => t + (Number(x.valor) || 0), 0)))
for (const c of comps ?? []) console.log(`  ${sp(c.recebido_em)} | R$ ${brl(c.valor)} | ${c.pagador} → ${c.destinatario} | ${c.cliente_sistema ?? '-'} | ${c.status}`)
