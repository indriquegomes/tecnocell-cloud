// ESCADA DE PREÇO — sobe a TABELA 1 (ATACADO1) em 2,5% só nas peças de
// TELAS, FRONTAIS, BATERIAS e CONECTORES (30/12/2026, ordem do dono).
//
// Alcance (o dono pediu assim):
//   · categoria FRONTAL, BATERIA, TOUCH ou LCD, ou nome com CONECTOR;
//   · produto ativo e que não é serviço;
//   · MENOS as 20 peças mais caras do grupo (pela tabela 1) — ficam com o preço
//     de hoje, fora do aumento.
// A tabela 1 é o preço de atacado; é a tabela que a TRICELL voltou a usar depois
// que a tabela própria dela foi retirada.
//
// A tabela 2 e o varejo NÃO sobem no lote inteiro: só nas peças em que o aumento
// da tabela 1 passaria da tabela 2 (senão a escada quebra e a peça volta para a
// lista de preços fora da escada). Nessas, tabela 2 e varejo sobem os mesmos 2,5%
// e a escada fecha de novo — conferido com a regra de lib/escada-preco.ts, item
// por item, antes de gravar.
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/subir-tabela1-2-5-telas-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { problemasDaEscada } from 'file:///C:/Users/usuario/tecnocell-cloud/lib/escada-preco.ts'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',')
const FATOR = 1.025
const TOP_FORA = 20
const CATS = ['FRONTAL', 'BATERIA', 'TOUCH', 'LCD']

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}
const r2 = (v) => Math.round(v * 100) / 100
const n = (v) => Number(v ?? 0) || null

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

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome')
if (eTab) throw new Error(eTab.message)
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const produtos = await fetchAll(() => s.from('produtos').select('id, nome, categoria, ativo, servico').order('id'))
const escada = {}
for (const e of await fetchAll(() => s.from('v_produto_precos_escada').select('produto_id, custo, atacado1, atacado2, varejo').order('produto_id'))) escada[e.produto_id] = e

const noGrupo = (p) => {
  const cat = String(p.categoria ?? '').toUpperCase()
  const nome = String(p.nome ?? '').toUpperCase()
  return CATS.includes(cat) || nome.includes('CONECTOR')
}
const grupo = produtos.filter((p) => p.ativo && !p.servico && noGrupo(p) && n(escada[p.id]?.atacado1))
// as 20 mais caras do grupo pela tabela 1 ficam de fora do aumento
const top20 = [...grupo].sort((a, b) => n(escada[b.id].atacado1) - n(escada[a.id].atacado1)).slice(0, TOP_FORA)
const foraTop = new Set(top20.map((p) => p.id))

const lote = []
const fica = { naoFecha: [], naoMuda: [] }
for (const p of grupo) {
  if (foraTop.has(p.id)) continue
  const e = escada[p.id]
  const base = { produto_id: p.id, nome: p.nome, categoria: p.categoria, custo: n(e.custo), atacado1: n(e.atacado1), atacado2: n(e.atacado2), varejo: n(e.varejo) }
  const a1 = r2(base.atacado1 * FATOR)
  if (!(a1 > base.atacado1)) { fica.naoMuda.push(base); continue }
  // só a tabela 1 muda, se a escada continuar em ordem
  if (problemasDaEscada({ ...base, atacado1: a1 }).length === 0) {
    lote.push({ ...base, novoAtacado1: a1, novoAtacado2: base.atacado2, novoVarejo: base.varejo, sobeMais: false })
    continue
  }
  // senão, tabela 2 e varejo sobem os mesmos 2,5% para a escada fechar
  const a2 = base.atacado2 ? r2(base.atacado2 * FATOR) : null
  const va = base.varejo ? r2(base.varejo * FATOR) : null
  const tentativa = { ...base, atacado1: a1, atacado2: a2, varejo: va }
  if (problemasDaEscada(tentativa).length === 0) {
    lote.push({ ...base, novoAtacado1: a1, novoAtacado2: a2, novoVarejo: va, sobeMais: true })
  } else {
    fica.naoFecha.push({ ...tentativa, problemas: problemasDaEscada(tentativa).map((x) => x.chave) })
  }
}

const sobemMais = lote.filter((x) => x.sobeMais)
console.log(`Grupo telas/frontais/baterias/conectores (ativos, com preço na tabela 1): ${grupo.length}`)
console.log(`Fora do aumento (as ${TOP_FORA} mais caras): ${top20.length}`)
console.log(`Entram no aumento da tabela 1: ${lote.length}`)
console.log(`  dessas, tabela 2 e varejo também sobem 2,5% (senão a escada quebra): ${sobemMais.length}`)
console.log(`Ficam para o dono: não fecha a escada ${fica.naoFecha.length} | não muda ${fica.naoMuda.length}`)
console.log('\nAs 20 que ficam de fora:')
for (const p of top20) console.log(`   ${p.nome.slice(0, 44).padEnd(44)} tabela 1 ${brl(escada[p.id].atacado1)}`)
console.log('\nExemplos do aumento:')
for (const x of lote.slice(0, 10)) {
  console.log(`   ${x.nome.slice(0, 40).padEnd(40)} A1 ${brl(x.atacado1)} -> ${brl(x.novoAtacado1)}${x.sobeMais ? ` | A2 ${brl(x.atacado2)} -> ${brl(x.novoAtacado2)} | varejo ${brl(x.varejo)} -> ${brl(x.novoVarejo)}` : ''}`)
}
for (const x of sobemMais.slice(0, 6)) {
  console.log(`   (sobe mais) ${x.nome.slice(0, 34).padEnd(34)} A1 ${brl(x.atacado1)} -> ${brl(x.novoAtacado1)} | A2 ${brl(x.atacado2)} -> ${brl(x.novoAtacado2)} | varejo ${brl(x.varejo)} -> ${brl(x.novoVarejo)}`)
}
const somaAntes = lote.reduce((a, x) => a + x.atacado1, 0)
const somaDepois = lote.reduce((a, x) => a + x.novoAtacado1, 0)
console.log(`\nSoma das tabelas 1 do lote: ${brl(somaAntes)} -> ${brl(somaDepois)}`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-tabela1-mais-2-5-telas-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Subir a tabela 1 (ATACADO1) em 2,5% nas peças de telas, frontais, baterias e conectores, menos as 20 mais caras; onde a escada quebrava, tabela 2 e varejo sobem os mesmos 2,5%',
  total: lote.length,
  antes: lote.map((x) => ({
    produto_id: x.produto_id, nome: x.nome, categoria: x.categoria,
    atacado1_antes: x.atacado1, atacado1_depois: x.novoAtacado1,
    atacado2_antes: x.atacado2, atacado2_depois: x.novoAtacado2,
    varejo_antes: x.varejo, varejo_depois: x.novoVarejo,
    subiuTabela2EVarejo: x.sobeMais,
  })),
  foraDoAumento: top20.map((p) => ({ produto_id: p.id, nome: p.nome, atacado1: n(escada[p.id].atacado1) })),
  ficaParaODono: fica,
  DESFAZER: 'repor itens_tabela_preco.preco das tabelas ATACADO1, ATACADO2 e VAREJO (quantidade_minima 1) e produtos.preco com os valores *_antes de cada produto em "antes"',
}, null, 1))

const grava = async (tabelaNome, campo, quantidade) => {
  const linhas = lote.filter((x) => x[campo] !== null && x[campo] !== undefined).map((x) => ({
    id: uuid5(`tecnocell:itemtabela:${T[tabelaNome]}:${x.produto_id}`),
    tabela_id: T[tabelaNome],
    produto_id: x.produto_id,
    preco: x[campo],
    quantidade_minima: 1,
  }))
  for (let i = 0; i < linhas.length; i += 300) {
    const chunk = linhas.slice(i, i + 300)
    const { error } = await s.from('itens_tabela_preco').upsert(chunk, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
    if (error) { console.error('erro no lote', tabelaNome, i, error.message); process.exit(1) }
  }
  console.log(`tabela ${tabelaNome}: ${linhas.length} gravados`)
}

await grava('ATACADO1', 'novoAtacado1')
await grava('ATACADO2', 'novoAtacado2')
await grava('VAREJO', 'novoVarejo')

let prods = 0
for (const x of lote.filter((y) => y.sobeMais && y.novoVarejo !== y.varejo)) {
  const { error } = await s.from('produtos').update({ preco: x.novoVarejo, updated_at: agora }).eq('id', x.produto_id)
  if (error) { console.error('erro em produtos.preco', x.produto_id, error.message); process.exit(1) }
  prods++
}
console.log(`produtos.preco (espelho do varejo): ${prods} gravados | backup + DESFAZER: ${arquivo}`)

const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', count)
