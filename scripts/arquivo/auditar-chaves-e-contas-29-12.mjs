// AUDITORIA (SÓ LEITURA) DAS CHAVES, CONTAS E CONFIGURAÇÕES COMPARTILHADAS ENTRE AS DUAS
// LOJAS — pedido do dono em 29/12/2026: "comparar se todas as chaves e contas estão iguais
// nas 2 lojas e demais lugares que são compartilhados no app, faz o trabalho completo sem
// furos".
//
// Roda: node --import ./test/alias.mjs scripts/arquivo/auditar-chaves-e-contas-29-12.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const norm = (v) => String(v ?? '').replace(/\D/g, '').toLowerCase()
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const problemas = []
const nota = (msg) => { problemas.push(msg); console.log('  ⚠ ' + msg) }

async function all(tabela, colunas, ordem = 'id') {
  const out = []
  for (let f = 0; ; f += 1000) {
    const { data, error } = await s.from(tabela).select(colunas).order(ordem).range(f, f + 999)
    if (error) throw new Error(`${tabela}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

// ── 1. LOJAS ────────────────────────────────────────────────────────────────
const lojas = await all('lojas', '*', 'nome')
console.log('== LOJAS ==')
for (const l of lojas) console.log(`  ${l.nome} | razão ${l.razao_social} | fantasia ${l.nome_fantasia} | CNPJ ${l.cnpj} | ativa ${l.ativa} | depósito padrão ${l.deposito_padrao_id ?? '—'}`)
for (const l of lojas) {
  if (!l.cnpj) nota(`loja ${l.nome} sem CNPJ`)
  if (!l.razao_social) nota(`loja ${l.nome} sem razão social`)
  if (!l.deposito_padrao_id) nota(`loja ${l.nome} sem depósito padrão`)
}
const cnpjsLojas = lojas.map((l) => norm(l.cnpj)).filter(Boolean)

// ── 2. CONTAS ───────────────────────────────────────────────────────────────
const contas = await all('contas', 'id, nome, tipo, ativa, loja_id, chave_pix, titular, banco')
console.log('\n== CONTAS ==')
for (const c of contas) console.log(`  ${c.ativa ? 'ATIVA ' : 'inativa'} | ${c.nome} (${c.tipo}) | loja ${c.loja_id ? c.loja_id.slice(0, 8) : '—'} | chave ${c.chave_pix ?? '—'} | titular ${c.titular ?? '—'} | banco ${c.banco ?? '—'}`)
const porChave = new Map()
for (const c of contas) {
  if (!c.chave_pix) continue
  const k = norm(c.chave_pix)
  const lista = porChave.get(k) ?? []
  lista.push(c)
  porChave.set(k, lista)
  if (!c.titular) nota(`conta ${c.nome} tem chave PIX sem titular`)
}
for (const [k, lista] of porChave) {
  if (lista.length > 1) {
    const titulares = [...new Set(lista.map((c) => (c.titular ?? '').trim().toLowerCase()))]
    nota(`chave ${k} repetida em ${lista.length} contas: ${lista.map((c) => c.nome).join(' + ')}${titulares.length > 1 ? ' (titulares diferentes!)' : ''}`)
  }
}
for (const l of lojas) {
  const daLoja = contas.filter((c) => c.loja_id === l.id && c.ativa && c.chave_pix)
  if (daLoja.length === 0) nota(`loja ${l.nome} não tem conta ativa com chave PIX`)
  if (daLoja.length > 1) nota(`loja ${l.nome} tem ${daLoja.length} contas ativas com chave: ${daLoja.map((c) => c.nome).join(', ')}`)
  // banco = 1 conta de PIX/depósito; conta de CARTÃO (maquininha) também é tipo 'banco' e é
  // normal ter a dela. Só acusa se não houver exatamente UMA com chave PIX ou se faltar banco.
  const bancos = contas.filter((c) => c.loja_id === l.id && c.ativa && c.tipo === 'banco')
  if (bancos.length === 0) nota(`loja ${l.nome} sem conta de banco ativa`)
  if (bancos.length > 2) nota(`loja ${l.nome} tem ${bancos.length} contas de banco ativas: ${bancos.map((c) => c.nome).join(', ')}`)
}

// ── 3. FORNECEDORES E CHAVES DE PESSOA ──────────────────────────────────────
const pessoas = await all('pessoas', 'id, nome, nome_fantasia, tipo, cpf_cnpj, chave_pix, ativo', 'nome')
const chaves = await all('pessoa_chaves_pix', 'id, pessoa_id, chave, favorecido, banco, ativo', 'id')
const pessoaPorId = new Map(pessoas.map((p) => [p.id, p]))
const fornecedores = pessoas.filter((p) => ['fornecedor', 'ambos'].includes(p.tipo))
console.log('\n== FORNECEDORES com chave/CNPJ ==')
for (const p of fornecedores) {
  const ks = chaves.filter((k) => k.pessoa_id === p.id && k.ativo)
  if (!p.chave_pix && ks.length === 0 && !p.cpf_cnpj) continue
  console.log(`  ${p.ativo ? 'ATIVO  ' : 'inativo'} | ${p.nome} | CNPJ/CPF ${p.cpf_cnpj ?? '—'} | chave na ficha ${p.chave_pix ?? '—'} | chaves ativas: ${ks.map((k) => `${k.chave} (${k.favorecido ?? '—'} · ${k.banco ?? '—'})`).join(' ; ') || '—'}`)
}
// chave de fornecedor ATIVO dentro de conta da loja (porteira do app)
const chavesDeFornecedorAtivas = new Set()
for (const p of fornecedores.filter((x) => x.ativo !== false)) {
  if (p.chave_pix) chavesDeFornecedorAtivas.add(norm(p.chave_pix))
}
for (const k of chaves) {
  if (!k.ativo) continue
  const p = pessoaPorId.get(k.pessoa_id)
  if (p && ['fornecedor', 'ambos'].includes(p.tipo) && p.ativo !== false) chavesDeFornecedorAtivas.add(norm(k.chave))
}
for (const c of contas) {
  if (!c.chave_pix) continue
  const k = norm(c.chave_pix)
  if (chavesDeFornecedorAtivas.has(k) && !cnpjsLojas.includes(k)) {
    nota(`conta "${c.nome}" usa a chave ${c.chave_pix}, que é de FORNECEDOR ativo`)
  }
  if (chavesDeFornecedorAtivas.has(k) && cnpjsLojas.includes(k)) {
    // CNPJ da própria loja também em ficha de fornecedor: vira abatimento errado
    const donos = fornecedores.filter((p) => norm(p.chave_pix) === k || norm(p.cpf_cnpj) === k || chaves.some((x) => x.ativo && x.pessoa_id === p.id && norm(x.chave) === k))
    if (donos.length) nota(`chave ${c.chave_pix} (CNPJ de loja) também está na ficha de fornecedor: ${donos.map((d) => d.nome).join(', ')}`)
  }
}
// mesma chave em dois fornecedores ativos
const porChaveForn = new Map()
for (const k of chaves) {
  if (!k.ativo) continue
  if (!norm(k.chave)) continue   // chave em branco (só favorecido/banco) não é chave repetida
  const p = pessoaPorId.get(k.pessoa_id)
  if (!p || !['fornecedor', 'ambos'].includes(p.tipo) || p.ativo === false) continue
  const kk = norm(k.chave)
  const l = porChaveForn.get(kk) ?? []
  l.push(p.nome)
  porChaveForn.set(kk, l)
}
for (const [k, nomes] of porChaveForn) if (new Set(nomes).size > 1) nota(`chave ${k} em mais de um fornecedor ativo: ${[...new Set(nomes)].join(', ')}`)

// ── 4. CONFIGURAÇÕES COMPARTILHADAS ────────────────────────────────────────
const cfg = await all('configuracoes', 'chave, valor', 'chave')
console.log('\n== CONFIGURAÇÕES por loja (pix_do_dia / fechamento_mes / outras) ==')
for (const c of cfg) {
  if (/^(pix_do_dia|fechamento_mes|pdv)/.test(c.chave)) console.log(`  ${c.chave} → ${JSON.stringify(c.valor).slice(0, 220)}`)
}
for (const l of lojas) {
  const p = cfg.find((c) => c.chave === `pix_do_dia:${l.id}`)
  if (!p) { console.log(`  (${l.nome} sem PIX do dia escolhido — o bot usa a chave da conta da loja)`); continue }
  const v = p.valor ?? {}
  const chave = norm(v.chave)
  if (chave && cnpjsLojas.includes(chave)) nota(`PIX do dia de ${l.nome} aponta para o CNPJ de uma LOJA (${v.chave}) — o cliente pagaria para a própria loja; conferir`)
}
// pdv compartilhado
const pdvCfg = cfg.find((c) => c.chave === 'pdv')
if (pdvCfg) console.log('  pdv (compartilhado pelas duas lojas):', JSON.stringify(pdvCfg.valor))

// ── 5. FORMAS DE PAGAMENTO x CONTA ─────────────────────────────────────────
const formas = await all('formas_pagamento', '*', 'id')
console.log('\n== FORMAS DE PAGAMENTO ==')
for (const f of formas) {
  const cols = Object.keys(f)
  const conta = cols.includes('conta_id') ? f.conta_id : (cols.includes('conta') ? f.conta : null)
  console.log(`  ${f.nome} | tipo ${f.tipo} | ativa ${f.ativa} | conta ${conta ?? '—'}`)
}

// ── 6. DEPÓSITOS ───────────────────────────────────────────────────────────
const depositos = await all('depositos', '*', 'id')
console.log('\n== DEPÓSITOS ==')
for (const d of depositos) console.log(`  ${d.nome} | loja ${d.loja_id ? d.loja_id.slice(0, 8) : '—'} | ${JSON.stringify(d).slice(0, 160)}`)
for (const l of lojas) {
  const count = depositos.filter((d) => d.loja_id === l.id).length
  console.log(`  ${l.nome}: ${count} depósito(s)`)
  if (count === 0) nota(`loja ${l.nome} sem depósito`)
}

// ── 7. CAIXAS ABERTOS ──────────────────────────────────────────────────────
const { data: abertos } = await s.from('caixas').select('id, loja_id, status, aberto_em').eq('status', 'aberto')
console.log('\n== CAIXAS ABERTOS ==')
for (const c of abertos ?? []) console.log(`  loja ${c.loja_id.slice(0, 8)} | aberto ${c.aberto_em} | ${c.id}`)
for (const l of lojas) if (!(abertos ?? []).some((c) => c.loja_id === l.id)) console.log(`  ${l.nome}: sem caixa aberto`)

// ── 8. GRUPOS DO TELEGRAM (PIX) ────────────────────────────────────────────
const periodos = await all('pix_periodos', 'telegram_chat_id, aberto_por, aberto_em', 'aberto_em')
const grupos = [...new Set(periodos.map((p) => p.telegram_chat_id))]
console.log('\n== GRUPOS DO TELEGRAM (pix_periodos) ==')
for (const g of grupos) {
  const ps = periodos.filter((p) => p.telegram_chat_id === g)
  const { count } = await s.from('comprovantes_pix').select('*', { count: 'exact', head: true }).eq('telegram_chat_id', g)
  console.log(`  grupo ${g} | ${ps.length} período(s) | ${count ?? 0} comprovante(s) | últimos aberto_por: ${[...new Set(ps.slice(-5).map((p) => p.aberto_por))].join(', ')}`)
}

// ── 9. RESUMO ──────────────────────────────────────────────────────────────
console.log('\n== PROBLEMAS ENCONTRADOS: ' + problemas.length + ' ==')
for (const p of problemas) console.log('  - ' + p)
