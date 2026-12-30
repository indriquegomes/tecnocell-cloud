// RETIRAR A TABELA DE PREÇO "TRICELL" (30/12/2026) — ordem do dono.
//
// A tabela TRICELL foi criada em 02/12/2026 como "ATACADO1 × 1,025 — prazo de 30
// dias". Ela está ligada a 4 clientes (TRICELL CURSO LOJA, TRICELL MR - MR CELL,
// TRICELL ITAIPAVA, TRICELL 16 DE MARÇO), 3 orçamentos em rascunho e 8.172 preços.
//
// Ordem do serviço (a mesma que a tela Tabelas de Preço usa, mais a realocação):
//   1. backup de tudo que será tocado (tabela, preços, clientes, orçamentos);
//   2. os 4 clientes vão para ATACADO1 — a tabela de onde a TRICELL foi derivada;
//   3. os 3 orçamentos em rascunho perdem o vínculo (o vínculo apontaria para uma
//      tabela que deixa de existir);
//   4. apaga os 8.172 preços e a tabela.
//
// Sem realocar os clientes, eles cairiam no preço padrão (varejo) no PDV, porque
// lib/pdv-calculos.ts (tabelaDoCliente) devolve vazio quando a tabela do cliente
// não está na lista das ativas.
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/retirar-tabela-tricell-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const NOME = 'TRICELL'
const DESTINO = 'ATACADO1'

const fetchAll = async (q) => {
  let from = 0, out = []
  for (;;) {
    const { data, error } = await q().range(from, from + 999)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out = out.concat(data)
    if (data.length < 1000) break
    from += 1000
  }
  return out
}

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome, descricao, ativa, data_inicio, data_fim, usa_preco_custo')
if (eTab) throw new Error(eTab.message)
const alvo = (tabs ?? []).find((t) => t.nome === NOME)
const destino = (tabs ?? []).find((t) => t.nome === DESTINO)
if (!alvo) { console.log(`Tabela ${NOME} não existe mais — nada a fazer.`); process.exit(0) }
if (!destino) { console.error(`Tabela ${DESTINO} não encontrada — parando.`); process.exit(1) }

const itens = await fetchAll(() => s.from('itens_tabela_preco').select('id, tabela_id, produto_id, preco, quantidade_minima').eq('tabela_id', alvo.id).order('id'))
const clientes = await fetchAll(() => s.from('pessoas').select('id, nome, tabela_preco_id').eq('tabela_preco_id', alvo.id).order('id'))
const orcamentos = await fetchAll(() => s.from('pedidos').select('id, numero, tipo, status, total, tabela_preco_id').eq('tabela_preco_id', alvo.id).order('id'))

console.log(`Tabela ${NOME} (${alvo.id}) — "${alvo.descricao ?? ''}"`)
console.log(`  preços: ${itens.length}`)
console.log(`  clientes: ${clientes.length} -> vão para ${DESTINO}`)
for (const c of clientes) console.log(`     ${c.nome}`)
console.log(`  orçamentos vinculados: ${orcamentos.length}`)
for (const o of orcamentos) console.log(`     #${o.numero} ${o.tipo} ${o.status} R$ ${Number(o.total).toFixed(2)}`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-retirar-tabela-tricell-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: `Retirar do sistema a tabela de preço ${NOME}; clientes dela vão para ${DESTINO}`,
  tabela: alvo,
  clientesAntes: clientes,
  clientesDepois: { tabela_preco_id: destino.id, nome: DESTINO },
  orcamentosAntes: orcamentos,
  itens,
  DESFAZER: `1) inserir de volta a linha de tabelas_preco do campo "tabela" e as linhas de itens_tabela_preco de "itens"; 2) devolver pessoas.tabela_preco_id dos clientes de "clientesAntes"; 3) devolver pedidos.tabela_preco_id dos orçamentos de "orcamentosAntes".`,
}, null, 0))

// 1) clientes para ATACADO1
for (const c of clientes) {
  const { error } = await s.from('pessoas').update({ tabela_preco_id: destino.id }).eq('id', c.id)
  if (error) { console.error('erro ao mover cliente', c.nome, error.message); process.exit(1) }
}
console.log(`clientes movidos para ${DESTINO}: ${clientes.length}`)

// 2) orçamentos sem vínculo
for (const o of orcamentos) {
  const { error } = await s.from('pedidos').update({ tabela_preco_id: null }).eq('id', o.id)
  if (error) { console.error('erro ao soltar orçamento', o.numero, error.message); process.exit(1) }
}
console.log(`orçamentos desvinculados: ${orcamentos.length}`)

// 3) apaga os preços, em lotes
let apagados = 0
for (let i = 0; i < itens.length; i += 500) {
  const ids = itens.slice(i, i + 500).map((x) => x.id)
  const { error } = await s.from('itens_tabela_preco').delete().in('id', ids)
  if (error) { console.error('erro ao apagar preços', i, error.message); process.exit(1) }
  apagados += ids.length
}
console.log(`preços apagados: ${apagados}`)

// 4) apaga a tabela
const { error: eDel } = await s.from('tabelas_preco').delete().eq('id', alvo.id)
if (eDel) { console.error('erro ao apagar a tabela', eDel.message); process.exit(1) }
console.log(`tabela ${NOME} apagada | backup + DESFAZER: ${arquivo}`)

const { data: sobrou } = await s.from('tabelas_preco').select('nome').order('nome')
console.log('tabelas de preço agora:', (sobrou ?? []).map((t) => t.nome).join(', '))
const { count } = await s.from('pessoas').select('id', { count: 'exact', head: true }).eq('tabela_preco_id', alvo.id)
console.log('clientes ainda apontando para a tabela apagada:', count)
