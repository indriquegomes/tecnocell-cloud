// READ-ONLY: auditoria de UM cliente — todas as fichas com nome parecido, todas as
// vendas, devoluções, fiado e crédito. Serve pra responder "esse cliente não tinha
// mais venda que isso?".
//
// Uso: node scripts/auditar-cliente.mjs "JOSE ROBERTO TEIXEIRA"
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const TERMO = (process.argv[2] ?? '').trim()
if (!TERMO) { console.error('uso: node scripts/auditar-cliente.mjs "NOME"'); process.exit(1) }

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const PAG = 1000
async function tudo(fazer) {
  const out = []
  for (let from = 0; from < 300000; from += PAG) {
    const { data, error } = await fazer(from, from + PAG - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out.push(...data)
    if (data.length < PAG) break
  }
  return out
}
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (iso) => {
  const t = String(iso)
  return t.endsWith('T00:00:00+00:00') ? `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`
    : new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}
const mes = (iso) => {
  const t = String(iso)
  return t.endsWith('T00:00:00+00:00') ? t.slice(0, 7)
    : new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).split('/').reverse().join('-')
}
const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
const palavras = semAcento(TERMO).split(/\s+/).filter((w) => w.length >= 3)

// .in() com muitos ids numa URL só devolve "Bad Request" no PostgREST: vai em lotes.
async function porLotes(ids, fazer) {
  const out = []
  for (let i = 0; i < ids.length; i += 100) out.push(...await tudo((a, b) => fazer(ids.slice(i, i + 100), a, b)))
  return out
}

console.log('='.repeat(90))
console.log(`AUDITORIA: "${TERMO.toUpperCase()}"  (palavras: ${palavras.join(' | ')})`)

// 1. todas as fichas candidatas (nome contém TODAS as palavras, em qualquer ordem)
const todos = await tudo((a, b) => s.from('pessoas').select('id, nome, nome_norm, ativo, tipo, cpf_cnpj, nao_vender, nao_vender_motivo, bloqueado_venda?, observacoes').order('id').range(a, b)).catch(() =>
  tudo((a, b) => s.from('pessoas').select('id, nome, nome_norm, ativo, tipo, cpf_cnpj, nao_vender, nao_vender_motivo, observacoes').order('id').range(a, b)))
const fichas = todos.filter((p) => palavras.every((w) => semAcento(p.nome_norm ?? p.nome).includes(w)))
console.log(`\nFICHAS com o nome: ${fichas.length}`)
for (const p of fichas) {
  console.log(`  ${p.nome}  (${p.id})${p.ativo ? '' : ' · INATIVO'} · ${p.tipo}${p.cpf_cnpj ? ' · doc ' + p.cpf_cnpj : ''}${p.bloqueado_venda ? ' · BLOQUEADO' : ''}${p.nao_vender ? ' · aviso: ' + (p.nao_vender_motivo ?? '') : ''}`)
}

// fichas PARECIDAS (2 das palavras, ou o sobrenome) — podem ser a mesma pessoa
// cadastrada com nome diferente: é aqui que "sumia" venda de cliente.
if (palavras.length >= 2) {
  const parecidas = todos.filter((p) => {
    if (fichas.some((f) => f.id === p.id)) return false
    const alvo = semAcento(p.nome_norm ?? p.nome)
    const bate = palavras.filter((w) => alvo.includes(w)).length
    return bate >= 2 || alvo.includes(palavras[palavras.length - 1])
  })
  if (parecidas.length) {
    console.log(`\n⚠️ ${parecidas.length} ficha(s) PARECIDA(S) (mesmo sobrenome ou 2 nomes iguais) — conferir se é a mesma pessoa:`)
    for (const p of parecidas.slice(0, 12)) {
      console.log(`  ${p.nome}  (${p.id})${p.ativo ? '' : ' · INATIVO'}${p.cpf_cnpj ? ' · doc ' + p.cpf_cnpj : ''}`)
    }
  }
}

const ids = fichas.map((p) => p.id)
const nome = new Map(fichas.map((p) => [p.id, p.nome]))

// 2. vendas de cada ficha
const vendas = ids.length
  ? await tudo((a, b) => s.from('vendas').select('id, numero, created_at, total, status, origem, uso_interno, pessoa_id, observacoes').in('pessoa_id', ids).order('id').range(a, b))
  : []
console.log(`\nVENDAS no cadastro: ${vendas.length} (concluídas ${vendas.filter((v) => v.status === 'concluida').length})`)

// 3. vendas SEM pessoa_id mas com o nome escrito na observação (venda de balcão avulsa)
const soltas = await tudo((a, b) => s.from('vendas').select('id, numero, created_at, total, status, pessoa_id, observacoes').is('pessoa_id', null).order('id').range(a, b))
const palavraForte = palavras[palavras.length - 1]
const porNomeNaVenda = soltas.filter((v) => semAcento(v.observacoes ?? '').includes(palavraForte))
if (porNomeNaVenda.length) {
  console.log(`\n⚠️ ${porNomeNaVenda.length} venda(s) SEM cliente no cadastro citando "${palavraForte}" na observação:`)
  for (const v of porNomeNaVenda) console.log(`  #${v.numero} ${dia(v.created_at)} ${brl(v.total)} · "${(v.observacoes ?? '').slice(0, 60)}"`)
} else {
  console.log(`\nnenhuma venda avulsa (sem cliente) citando "${palavraForte}" na observação`)
}

// 4. lançamentos (fiado) pelo NOME digitado na nota
const lanc = await tudo((a, b) => s.from('lancamentos').select('id, tipo, status, valor, valor_pago, data_vencimento, pessoa_nome, pessoa_id').or(`pessoa_nome.ilike.%${palavraForte}%`).order('id').range(a, b)).catch(() => [])
const lancFora = lanc.filter((l) => l.pessoa_id && !ids.includes(l.pessoa_id))
if (lancFora.length) {
  console.log(`\n⚠️ lançamento(s) com o nome "${palavraForte}" em OUTRA ficha:`)
  for (const l of lancFora) console.log(`  ${l.tipo} ${l.status} ${brl(l.valor)} · ${l.pessoa_nome} · ficha ${l.pessoa_id}`)
}

// 5. por mês: vendas, devoluções, lucro
const vendaDe = new Map(vendas.map((v) => [v.id, v]))
const ok = vendas.filter((v) => v.status === 'concluida')
const itens = await porLotes(ok.map((v) => v.id), (ids, a, b) =>
  s.from('itens_venda').select('id, venda_id, produto_id, quantidade, custo_unitario').in('venda_id', ids).order('id').range(a, b))
const prods = await tudo((a, b) => s.from('produtos').select('id, preco_custo').order('id').range(a, b))
const custoAtual = new Map(prods.map((p) => [p.id, Number(p.preco_custo ?? 0)]))
const custoVenda = new Map()
for (const it of itens) {
  const c = Number(it.custo_unitario ?? custoAtual.get(it.produto_id) ?? 0) * Number(it.quantidade ?? 0)
  custoVenda.set(it.venda_id, (custoVenda.get(it.venda_id) ?? 0) + c)
}
const devs = await porLotes(ok.map((v) => v.id), (ids, a, b) =>
  s.from('devolucoes').select('id, venda_id, created_at, valor_total, status, tipo_credito').in('venda_id', ids).order('id').range(a, b))
const devAtiva = devs.filter((d) => d.status !== 'cancelada')
const devItens = devAtiva.length
  ? await tudo((a, b) => s.from('itens_devolucao').select('id, devolucao_id, produto_id, quantidade, status_produto').in('devolucao_id', devAtiva.map((d) => d.id)).order('id').range(a, b))
  : []

const porMes = new Map()
for (const v of ok) {
  const k = mes(v.created_at)
  const r = porMes.get(k) ?? { n: 0, fat: 0, custo: 0, dev: 0, devCusto: 0, semItens: 0 }
  r.n++; r.fat += Number(v.total ?? 0); r.custo += custoVenda.get(v.id) ?? 0
  if (!itens.some((i) => i.venda_id === v.id)) r.semItens++
  porMes.set(k, r)
}
const devDe = new Map(devAtiva.map((d) => [d.id, d]))
for (const d of devAtiva) {
  const v = vendaDe.get(d.venda_id)
  const k = mes(d.created_at)
  const r = porMes.get(k) ?? { n: 0, fat: 0, custo: 0, dev: 0, devCusto: 0, semItens: 0 }
  r.dev += Number(d.valor_total ?? 0)
  for (const it of devItens) {
    if (it.devolucao_id !== d.id || it.status_produto !== 'ok') continue
    const cv = itens.find((i) => i.venda_id === v?.id && i.produto_id === it.produto_id)
    r.devCusto += Number(it.quantidade ?? 0) * Number(cv?.custo_unitario ?? custoAtual.get(it.produto_id) ?? 0)
  }
  porMes.set(k, r)
}

const tot = [...porMes.values()].reduce((t, r) => ({ n: t.n + r.n, fat: t.fat + r.fat, custo: t.custo + r.custo, dev: t.dev + r.dev, devCusto: t.devCusto + r.devCusto, semItens: t.semItens + r.semItens }), { n: 0, fat: 0, custo: 0, dev: 0, devCusto: 0, semItens: 0 })
console.log(`\nRESUMO (histórico inteiro):`)
console.log(`  ${tot.n} venda(s) · faturamento ${brl(tot.fat)} · custo ${brl(tot.custo)} · devolvido ${brl(tot.dev)} · peça que voltou ${brl(tot.devCusto)}`)
console.log(`  LUCRO REAL = ${brl(tot.fat - tot.custo - tot.dev + tot.devCusto)}${tot.semItens ? `  ⚠️ ${tot.semItens} venda(s) SEM ITENS lançados (lucro aparece maior que a verdade)` : ''}`)
if (fichas.length > 1) {
  for (const id of ids) {
    const v = ok.filter((x) => x.pessoa_id === id)
    const f = v.reduce((a, x) => a + Number(x.total ?? 0), 0)
    console.log(`  ficha ${nome.get(id)}: ${v.length} venda(s) · ${brl(f)}`)
  }
}

console.log(`\nPOR MÊS:`)
for (const [k, r] of [...porMes].sort()) {
  const lucro = r.fat - r.custo - r.dev + r.devCusto
  console.log(`  ${k} · ${String(r.n).padStart(3)} venda(s) · fat ${brl(r.fat)} · custo ${brl(r.custo)} · dev ${brl(r.dev)} · lucro ${brl(lucro)}${r.semItens ? ` · ⚠️ ${r.semItens} sem itens` : ''}`)
}

console.log(`\nÚLTIMAS 15 VENDAS:`)
for (const v of [...ok].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 15)) {
  const c = custoVenda.get(v.id) ?? 0
  const it = itens.filter((i) => i.venda_id === v.id)
  console.log(`  ${dia(v.created_at)} · #${v.numero} · ${brl(v.total)} − custo ${brl(c)} = ${brl(Number(v.total ?? 0) - c)} · ${it.length ? it.map((i) => `${i.quantidade}x`).join(' ') : '⚠️ SEM ITENS'}${v.origem === 'sige' ? ' · SIGE' : ''}`)
}

console.log(`\nDEVOLUÇÕES (${devAtiva.length}):`)
for (const d of devAtiva) {
  const v = vendaDe.get(d.venda_id)
  console.log(`  ${dia(d.created_at)} · venda #${v?.numero ?? '?'} · ${brl(d.valor_total)} · ${d.tipo_credito ?? '-'} · status ${d.status}`)
}

const pend = await tudo((a, b) => s.from('lancamentos').select('id, tipo, status, valor, valor_pago, data_vencimento').in('pessoa_id', ids).eq('status', 'pendente').order('id').range(a, b))
if (pend.length) {
  console.log(`\nEM ABERTO: ${pend.length} nota(s) · ${brl(pend.reduce((a, l) => a + Number(l.valor ?? 0) - Number(l.valor_pago ?? 0), 0))}`)
  for (const l of pend) console.log(`  ${l.tipo} ${brl(l.valor)} venc ${String(l.data_vencimento).slice(0, 10)}`)
}
