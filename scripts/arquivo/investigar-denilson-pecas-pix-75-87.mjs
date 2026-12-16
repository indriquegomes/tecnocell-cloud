// SÓ LÊ. DENILSON PEÇAS: PIX de R$ 75,00 pago e R$ 87,00 baixado no sistema.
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

const { data: pes } = await s.from('pessoas').select('id, nome, nome_fantasia, cpf_cnpj, tipo, telefone, ativo').or('nome.ilike.%DENILSON%,nome_fantasia.ilike.%DENILSON%').limit(15)
console.log('=== CADASTROS ===')
for (const p of pes ?? []) console.log(JSON.stringify(p))

for (const p of pes ?? []) {
  console.log(`\n=== ${p.nome} (${p.id}) — linhas mexidas desde 14/12 ===`)
  const { data: ls } = await s.from('lancamentos').select('id, tipo, status, valor, valor_pago, forma_pagamento, descricao, data_pagamento, data_vencimento, updated_at, loja_id, conta_id, historico_pagamentos, pessoa_nome')
    .eq('pessoa_id', p.id).gte('updated_at', '2026-12-14T00:00:00-03:00').order('updated_at')
  for (const l of ls ?? []) {
    console.log(` ${sp(l.updated_at)} | ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pago ${l.valor_pago ?? 0} | ${l.forma_pagamento ?? '-'} | venc ${String(l.data_vencimento ?? '').slice(0, 10)} | pag ${sp(l.data_pagamento)} | loja ${String(l.loja_id ?? '').slice(0, 8)} | ${l.descricao} | hist ${JSON.stringify(l.historico_pagamentos ?? [])} | ${l.id}`)
  }
  const { data: mV } = await s.from('movimentos_caixa').select('*').eq('lancamento_id' in {} ? 'id' : 'lancamento_id', p.id).limit(1)
  void mV
}

// movimentos de caixa de R$ 75 e R$ 87 desde 14/12
console.log('\n=== MOVIMENTOS DE CAIXA com 75,00 ou 87,00 (desde 14/12) ===')
const { data: movs } = await s.from('movimentos_caixa').select('*').gte('created_at', '2026-12-14T00:00:00-03:00').order('created_at')
for (const m of movs ?? []) {
  const v = Number(m.valor)
  if (v !== 75 && v !== 87) continue
  let nome = ''
  if (m.lancamento_id) {
    const { data: l } = await s.from('lancamentos').select('pessoa_nome, descricao').eq('id', m.lancamento_id).maybeSingle()
    nome = ` | ${l?.pessoa_nome ?? ''} ${l?.descricao ?? ''}`
  }
  console.log(` ${sp(m.created_at)} | caixa ${String(m.caixa_id).slice(0, 8)} | ${m.tipo} | ${m.forma_pagamento} | R$ ${brl(v)} | ${m.motivo}${nome} | lanc ${m.lancamento_id ?? '-'} | ${m.id}`)
}

// comprovantes de 75 e 87 desde 14/12
console.log('\n=== COMPROVANTES com 75,00 ou 87,00 (desde 14/12) ===')
const { data: comps } = await s.from('comprovantes_pix').select('valor, pagador, destinatario, cliente_sistema, status, recebido_em, telegram_chat_id, data_pix')
  .in('valor', [75, 87]).gte('recebido_em', '2026-12-14T00:00:00-03:00').order('recebido_em')
for (const c of comps ?? []) console.log(` ${sp(c.recebido_em)} | chat ${c.telegram_chat_id} | R$ ${brl(c.valor)} | ${c.pagador} → ${c.destinatario} | ${c.cliente_sistema ?? '-'} | ${c.status} | data_pix ${c.data_pix}`)
