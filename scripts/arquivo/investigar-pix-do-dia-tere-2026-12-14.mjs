// SÓ LÊ. Antes de fechar o caixa de Teresópolis: contas x chaves PIX, cadastro da H2O
// (STOR ONE) e da FOUR GLASSES, e o que o bloco "PIX do dia" vai abater.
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

const { data: contas } = await s.from('contas').select('id, nome, tipo, ativa, chave_pix, titular, loja_id').order('nome')
console.log('=== CONTAS ===')
for (const c of contas ?? []) console.log(`${c.ativa ? 'ativa' : 'inativa'} | ${c.tipo} | ${c.nome} | chave: ${c.chave_pix ?? '-'} | titular: ${c.titular ?? '-'} | loja ${String(c.loja_id ?? '').slice(0, 8)}`)

const { data: lojas } = await s.from('lojas').select('id, nome, cnpj')
console.log('\n=== LOJAS ===')
for (const l of lojas ?? []) console.log(`${l.nome} | ${l.cnpj}`)

for (const alvo of ['%STOR%', '%H2O%', '%FOUR GLASSES%']) {
  const { data: p } = await s.from('pessoas').select('id, nome, nome_fantasia, cpf_cnpj, tipo, ativo, chave_pix').ilike('nome', alvo).limit(5)
  console.log(`\ncadastros ${alvo}:`, JSON.stringify(p))
  for (const x of p ?? []) {
    const { data: ch } = await s.from('pessoa_chaves_pix').select('chave, favorecido, ativo').eq('pessoa_id', x.id)
    if ((ch ?? []).length) console.log('  chaves:', JSON.stringify(ch))
    const { data: pend } = await s.from('lancamentos').select('id, valor, descricao, data_vencimento, status')
      .eq('pessoa_id', x.id).eq('tipo', 'pagar').eq('status', 'pendente').order('data_vencimento').limit(6)
    let tot = 0
    for (const l of pend ?? []) { const { data: todas } = await s.from('lancamentos').select('valor').eq('pessoa_id', x.id).eq('tipo', 'pagar').eq('status', 'pendente'); tot = (todas ?? []).reduce((t, y) => t + Number(y.valor ?? 0), 0) }
    console.log('  pendentes (amostra):', (pend ?? []).length ? (pend ?? []).map((l) => `${String(l.data_vencimento ?? '').slice(0, 10)} R$ ${brl(l.valor)}`).join(' | ') : 'nenhuma', '| dívida aberta total R$', brl(tot))
  }
}

// abatimentos de hoje (PIX do cliente) nos fornecedores
const { data: ab } = await s.from('lancamentos').select('id, descricao, valor, pessoa_nome, historico_pagamentos')
  .eq('tipo', 'pagar').gte('updated_at', '2026-12-14T00:00:00-03:00')
for (const l of ab ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  const pixCliente = hist.filter((h) => String(h?.forma ?? '').includes('PIX do cliente') && String(h?.data ?? '').includes('2026-12-14'))
  if (pixCliente.length) console.log(`PIX do cliente abatido hoje: ${l.pessoa_nome} | ${String(l.descricao ?? '').slice(0, 60)} | ${JSON.stringify(pixCliente)}`)
}
