// APAGA DO CATÁLOGO AS PEÇAS QUE NUNCA VENDERAM E NÃO TÊM ESTOQUE (30/12/2026).
// Ordem do dono: "os itens que nunca foi vendido e que não tem no estoque não tem o
// porquê de existir agora".
//
// Entra no lote: produto ATIVO, fora serviço, que nunca teve item de venda, com
// estoque zero nas duas lojas, e SEM encomenda em aberto ou aprovada (encomenda viva
// de cliente é coisa real — o produto fica).
//
// O que sai junto (o resto o próprio banco apaga por chave estrangeira em cascata):
//   · itens_tabela_preco (em cascata);
//   · estoque (em cascata) — as linhas de quantidade zero;
//   · movimentacoes_estoque (apagadas à mão: não tem chave estrangeira);
//   · encomendas arquivadas/canceladas desses produtos têm o produto_id zerado
//     (a encomenda continua com o nome do item);
//   · itens_nota_entrada, itens_pedido, itens_consignado e itens_os caem para nulo
//     por chave estrangeira (ON DELETE SET NULL).
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/apagar-produtos-sem-estoque-sem-venda-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')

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

const produtos = await fetchAll(() => s.from('produtos').select('id, codigo, nome, categoria, preco, preco_custo').order('id'))
const estoque = {}
for (const e of await fetchAll(() => s.from('estoque').select('produto_id, quantidade, deposito_id').order('produto_id'), 500)) {
  estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + Number(e.quantidade ?? 0)
}
const vendidos = new Set((await fetchAll(() => s.from('itens_venda').select('produto_id').order('produto_id'))).map((x) => x.produto_id))
const encomendas = await fetchAll(() => s.from('encomendas').select('id, produto_id, item_nome, status, pessoa_nome, created_at, valor_venda').order('id').not('produto_id', 'is', null))
const encomendaViva = new Set(encomendas.filter((e) => ['aberta', 'aprovada'].includes(String(e.status))).map((e) => e.produto_id))

const candidatos = produtos.filter((p) => !vendidos.has(p.id) && Math.abs(estoque[p.id] ?? 0) < 0.0001)
const travados = candidatos.filter((p) => encomendaViva.has(p.id))
const apagar = candidatos.filter((p) => !encomendaViva.has(p.id))
const idsApagar = new Set(apagar.map((p) => p.id))

const movimentos = await fetchAll(() => s.from('movimentacoes_estoque').select('id, produto_id, operacao, quantidade, created_at').order('id'))
const movsApagar = movimentos.filter((m) => idsApagar.has(m.produto_id))
const encomendasSoltar = encomendas.filter((e) => idsApagar.has(e.produto_id))

console.log(`Para apagar (nunca vendeu, estoque zero, sem encomenda viva): ${apagar.length}`)
console.log(`Ficam por ter encomenda aberta ou aprovada: ${travados.length}`)
for (const t of travados) console.log(`   fica: ${t.codigo ?? '-'} ${t.nome}`)
console.log(`Movimentações de estoque que saem junto: ${movsApagar.length}`)
console.log(`Encomendas arquivadas/canceladas que perdem o vínculo com o produto: ${encomendasSoltar.length}`)
for (const e of encomendasSoltar.slice(0, 5)) console.log(`   ${e.status} ${e.item_nome} (${e.pessoa_nome ?? '-'})`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-apagar-produtos-sem-estoque-sem-venda-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Apagar do catálogo os produtos ativos que nunca venderam e estão com estoque zero',
  total: apagar.length,
  produtos: apagar.map((p) => ({ id: p.id, codigo: p.codigo, nome: p.nome, categoria: p.categoria, preco: p.preco, preco_custo: p.preco_custo })),
  ficamPorEncomendaViva: travados.map((p) => ({ id: p.id, codigo: p.codigo, nome: p.nome })),
  movimentacoes: movsApagar,
  encomendasQuePerdemVinculo: encomendasSoltar.map((e) => ({ id: e.id, produto_id: e.produto_id, item_nome: e.item_nome, status: e.status })),
  DESFAZER: 'inserir de volta os produtos de "produtos" (id, codigo, nome, categoria, preco, preco_custo) e as movimentações de "movimentacoes"; os preços de tabela e as linhas de estoque desses produtos foram apagados no mesmo dia pelo script apagar-precos-dos-zerados-30-12 (a tabela CUSTO continua no backup dele)',
}, null, 0))

// solta as encomendas arquivadas/canceladas
for (const e of encomendasSoltar) {
  const { error } = await s.from('encomendas').update({ produto_id: null }).eq('id', e.id)
  if (error) { console.error('erro ao soltar encomenda', e.item_nome, error.message); process.exit(1) }
}
console.log(`encomendas soltas: ${encomendasSoltar.length}`)

// apaga os movimentos de estoque (não tem FK)
let movApagados = 0
for (let i = 0; i < movsApagar.length; i += 200) {
  const ids = movsApagar.slice(i, i + 200).map((m) => m.id)
  const { error } = await s.from('movimentacoes_estoque').delete().in('id', ids)
  if (error) { console.error('erro ao apagar movimento', i, error.message); process.exit(1) }
  movApagados += ids.length
}
console.log(`movimentações apagadas: ${movApagados}`)

// apaga os produtos (preços e estoque caem por cascata)
let apagados = 0
for (let i = 0; i < apagar.length; i += 200) {
  const ids = apagar.slice(i, i + 200).map((p) => p.id)
  const { error } = await s.from('produtos').delete().in('id', ids)
  if (error) { console.error('erro ao apagar produtos', i, error.message); process.exit(1) }
  apagados += ids.length
  if (apagados % 1000 < 200) process.stdout.write(`\r produtos apagados ${apagados}/${apagar.length}`)
}
console.log(`\nprodutos apagados: ${apagados} | backup + DESFAZER: ${arquivo}`)

const { count: sobram } = await s.from('produtos').select('id', { count: 'exact', head: true }).eq('ativo', true)
console.log('produtos ativos agora:', sobram)
const { count: pend } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', pend)
