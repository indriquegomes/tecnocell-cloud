// ITENS SEM ESTOQUE — apaga os preços das tabelas e deixa só o custo (30/12/2026,
// ordem do dono: "todos os itens zerados apague os valores das tabelas e deixa
// somente os custos no histórico").
//
// Alcance: produto ATIVO, que não é serviço, e com estoque zero nas duas lojas (soma
// de estoque.quantidade <= 0).
//
// O que sai: as linhas de itens_tabela_preco das tabelas de venda — ATACADO1,
// ATACADO2 e VAREJO (quantidade_minima 1).
// O que fica: a linha da tabela CUSTO (o histórico do custo) e o cadastro do produto
// (produtos.preco, produtos.preco_custo) — o preço de cadastro não é tocado.
//
// Produto sem estoque não vende: o PDV barra a venda por falta de estoque, então o
// preço de venda na tabela não serve para nada enquanto a peça estiver zerada.
//
// Backup guarda TODAS as linhas lidas (inclusive as que ficam) com o preço de antes.
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/apagar-precos-dos-zerados-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const TABELAS_QUE_SAEM = ['ATACADO1', 'ATACADO2', 'VAREJO']

const fetchAll = async (q, tam = 1000) => {
  let from = 0, out = []
  for (;;) {
    const { data, error } = await q().range(from, from + tam - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out = out.concat(data)
    if (data.length < tam) break
    from += tam
  }
  return out
}

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome')
if (eTab) throw new Error(eTab.message)
const nomeTab = Object.fromEntries((tabs ?? []).map((t) => [t.id, t.nome]))
const idsSaem = new Set((tabs ?? []).filter((t) => TABELAS_QUE_SAEM.includes(t.nome)).map((t) => t.id))

const produtos = await fetchAll(() => s.from('produtos').select('id, codigo, nome, ativo, servico, preco, preco_custo').order('id'))
const estoque = {}
for (const e of await fetchAll(() => s.from('estoque').select('produto_id, quantidade').order('produto_id'), 500)) {
  estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + Number(e.quantidade ?? 0)
}
const zerados = produtos.filter((p) => p.ativo && !p.servico && (estoque[p.id] ?? 0) <= 0)
const idsZerados = new Set(zerados.map((p) => p.id))

const linhas = await fetchAll(() => s.from('itens_tabela_preco').select('id, tabela_id, produto_id, preco, quantidade_minima').order('id'))
const dosZerados = linhas.filter((l) => idsZerados.has(l.produto_id))
const saem = dosZerados.filter((l) => idsSaem.has(l.tabela_id))
const ficam = dosZerados.filter((l) => !idsSaem.has(l.tabela_id))

const porTab = {}
for (const l of saem) { const k = nomeTab[l.tabela_id] ?? l.tabela_id; porTab[k] = (porTab[k] ?? 0) + 1 }
console.log(`Produtos ativos fora serviço: ${produtos.filter((p) => p.ativo && !p.servico).length}`)
console.log(`Com estoque zero nas duas lojas: ${zerados.length}`)
console.log(`Linhas de preço desses produtos que SAEM: ${saem.length} -> ${JSON.stringify(porTab)}`)
console.log(`Linhas que FICAM (tabela CUSTO): ${ficam.length}`)
const amostra = zerados.slice(0, 6)
console.log('\namostra dos produtos:')
for (const p of amostra) {
  const dele = saem.filter((l) => l.produto_id === p.id).map((l) => `${nomeTab[l.tabela_id]}=${l.preco}`).join(' ')
  const fica = ficam.filter((l) => l.produto_id === p.id).map((l) => `${nomeTab[l.tabela_id]}=${l.preco}`).join(' ')
  console.log(`   ${p.codigo ?? ''} ${p.nome.slice(0, 46).padEnd(46)} sai: ${dele || '-'} | fica: ${fica || '-'}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-apagar-precos-dos-zerados-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Apagar os preços das tabelas (ATACADO1, ATACADO2 e VAREJO) dos itens com estoque zero e deixar só a tabela CUSTO',
  produtosZerados: zerados.length,
  linhasApagadas: saem.length,
  linhasQueFicam: ficam.length,
  tabelas: tabs,
  saem: saem.map((l) => ({ id: l.id, tabela_id: l.tabela_id, tabela: nomeTab[l.tabela_id] ?? null, produto_id: l.produto_id, preco: l.preco, quantidade_minima: l.quantidade_minima })),
  ficam: ficam.map((l) => ({ id: l.id, tabela_id: l.tabela_id, tabela: nomeTab[l.tabela_id] ?? null, produto_id: l.produto_id, preco: l.preco, quantidade_minima: l.quantidade_minima })),
  produtos: zerados.map((p) => ({ id: p.id, codigo: p.codigo, nome: p.nome, preco: p.preco, preco_custo: p.preco_custo })),
  DESFAZER: 'inserir de volta as linhas de "saem" em itens_tabela_preco (id, tabela_id, produto_id, preco, quantidade_minima)',
}, null, 0))

let apagadas = 0
for (let i = 0; i < saem.length; i += 400) {
  const ids = saem.slice(i, i + 400).map((l) => l.id)
  const { error } = await s.from('itens_tabela_preco').delete().in('id', ids)
  if (error) { console.error('erro ao apagar', i, error.message); process.exit(1) }
  apagadas += ids.length
  if (apagadas % 4000 < 400) process.stdout.write(`\r apagadas ${apagadas}/${saem.length}`)
}
console.log(`\nlinhas apagadas: ${apagadas} | backup + DESFAZER: ${arquivo}`)

const { count: restam } = await s.from('itens_tabela_preco').select('id', { count: 'exact', head: true }).in('tabela_id', [...idsSaem])
console.log('linhas que sobraram nas tabelas de venda:', restam)
const { count: custo } = await s.from('itens_tabela_preco').select('id', { count: 'exact', head: true }).eq('tabela_id', (tabs ?? []).find((t) => t.nome === 'CUSTO').id)
console.log('linhas na tabela CUSTO:', custo)
const { count: pend } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', pend)
