// ESCADA DE PREÇO — abre o degrau zerado nas peças de TELAS, FRONTAIS, BATERIAS e
// CONECTORES que estão em ESTOQUE (30/12/2026, ordem do dono).
//
// São as peças em que a tabela 1, a tabela 2 e o varejo estão no mesmo valor desde a
// importação do SIGE (a régua não acusa degrau igual, só degrau invertido, por isso
// elas nunca apareceram na lista de preços fora da escada).
//
// Regra do dono, a mesma que já foi usada nas outras peças:
//   · tabela 1 NÃO muda;
//   · varejo = 3 × custo, arredondado para cima no ,90;
//   · tabela 2 = ponto médio entre a tabela 1 e o varejo novo;
//   · quando 3 × custo ainda fica abaixo da tabela 1 (custo muito baixo), o varejo
//     vira tabela 1 + 40 por cento, arredondado no ,90 — a mesma regra do custo
//     mais 40 por cento, só que aplicada sobre a tabela 1;
//   · nada desce: varejo e tabela 2 só sobem.
//
// Conferido peça por peça com lib/escada-preco.ts antes de gravar.
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --import ./test/alias.mjs --env-file=.env.local scripts/arquivo/corrigir-degrau-zerado-estoque-30-12.mjs [--aplicar]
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
const CATS = ['FRONTAL', 'BATERIA', 'TOUCH', 'LCD']

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}
const r2 = (v) => Math.round(v * 100) / 100
const n = (v) => Number(v ?? 0) || null
const eq = (a, b) => a > 0 && b > 0 && Math.abs(a - b) < 0.005
// arredonda para cima no ,90 (valor que já cai em ,00 ou ,90 fica)
const r90 = (v) => {
  const x = r2(v)
  const cent = Math.round((x - Math.floor(x)) * 100)
  if (cent === 0 || cent === 90) return x
  const base = Math.floor(x)
  return r2(base + 0.9 < x - 0.001 ? base + 1.9 : base + 0.9)
}

const fetchAll = async (q) => {
  let from = 0, out = []
  for (;;) {
    const { data, error } = await q().range(from, from + 499)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out = out.concat(data)
    if (data.length < 500) break
    from += 500
  }
  return out
}

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome')
if (eTab) throw new Error(eTab.message)
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const produtos = await fetchAll(() => s.from('produtos').select('id, nome, categoria, ativo, servico, codigo').order('id'))
const escada = {}
for (const e of await fetchAll(() => s.from('v_produto_precos_escada').select('produto_id, custo, atacado1, atacado2, varejo').order('produto_id'))) escada[e.produto_id] = e
const estoque = {}
for (const e of await fetchAll(() => s.from('estoque').select('produto_id, quantidade').order('produto_id'))) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + Number(e.quantidade ?? 0)

const lote = []
const fica = []
for (const p of produtos) {
  if (!p.ativo || p.servico) continue
  const cat = String(p.categoria ?? '').toUpperCase()
  if (!(CATS.includes(cat) || String(p.nome ?? '').toUpperCase().includes('CONECTOR'))) continue
  const qtd = estoque[p.id] ?? 0
  if (qtd <= 0) continue
  const e = escada[p.id]
  if (!e) continue
  const custo = n(e.custo), a1 = n(e.atacado1), a2 = n(e.atacado2), va = n(e.varejo)
  if (!eq(a1, a2) && !eq(a2, va)) continue
  const base = { produto_id: p.id, codigo: p.codigo ?? '', nome: p.nome, categoria: p.categoria, estoque: qtd, custo, atacado1: a1, atacado2: a2, varejo: va }
  if (!custo || custo <= 0.01) { fica.push({ ...base, motivo: 'custo zerado' }); continue }
  let varejoNovo = r90(custo * 3)
  let regra = 'varejo = 3 x custo'
  if (!(varejoNovo > a1 * 1.05)) { varejoNovo = r90(a1 * 1.4); regra = 'varejo = tabela 1 + 40%' }
  const a2novo = Math.max(a2, r2((a1 + varejoNovo) / 2))
  const degraus = { custo, atacado1: a1, atacado2: a2novo, varejo: varejoNovo }
  const problemas = problemasDaEscada(degraus)
  if (problemas.length || !(varejoNovo > va + 0.001) || !(a2novo > a1)) {
    fica.push({ ...base, motivo: problemas.map((x) => x.chave).join(',') || 'não sobe', degraus })
    continue
  }
  lote.push({ ...base, novoAtacado2: a2novo, novoVarejo: varejoNovo, regra })
}
lote.sort((a, b) => b.novoVarejo - a.novoVarejo)

console.log(`Peças do grupo com estoque e degrau zerado: ${lote.length + fica.length}`)
console.log(`Entram na correção: ${lote.length} | ficam para o dono: ${fica.length}`)
for (const f of fica) console.log(`   fica: ${f.nome} — ${f.motivo}`)
const somaAntes = lote.reduce((s, x) => s + x.varejo, 0)
const somaDepois = lote.reduce((s, x) => s + x.novoVarejo, 0)
console.log(`\nVarejo somado dessas peças: ${brl(somaAntes)} -> ${brl(somaDepois)}`)
console.log('\n  cod    produto                                          estoque   custo   tabela 1   tabela 2          varejo')
for (const x of lote) {
  console.log(`  ${x.codigo.padEnd(6)} ${x.nome.slice(0, 46).padEnd(46)} ${String(x.estoque).padStart(3)} ${x.custo.toFixed(2).padStart(9)} ${x.atacado1.toFixed(2).padStart(10)} ${x.atacado2.toFixed(2).padStart(7)} -> ${x.novoAtacado2.toFixed(2).padStart(9)} ${x.varejo.toFixed(2).padStart(7)} -> ${x.novoVarejo.toFixed(2).padStart(9)}  ${x.regra}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-degrau-zerado-estoque-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Abrir o degrau zerado nas peças de telas, frontais, baterias e conectores que estão em estoque: varejo = 3 x custo (ou tabela 1 + 40% quando o custo é baixo) e tabela 2 = ponto médio entre a tabela 1 e o varejo. Tabela 1 não muda.',
  total: lote.length,
  antes: lote.map((x) => ({
    produto_id: x.produto_id, codigo: x.codigo, nome: x.nome, custo: x.custo, estoque: x.estoque, regra: x.regra,
    atacado1: x.atacado1, atacado2_antes: x.atacado2, atacado2_depois: x.novoAtacado2,
    varejo_antes: x.varejo, varejo_depois: x.novoVarejo,
  })),
  ficaParaODono: fica,
  DESFAZER: 'repor itens_tabela_preco.preco das tabelas ATACADO2 e VAREJO (quantidade_minima 1) e produtos.preco com os campos *_antes de cada produto em "antes"',
}, null, 1))

for (const [tabelaNome, campo] of [['ATACADO2', 'novoAtacado2'], ['VAREJO', 'novoVarejo']]) {
  const linhas = lote.map((x) => ({
    id: uuid5(`tecnocell:itemtabela:${T[tabelaNome]}:${x.produto_id}`),
    tabela_id: T[tabelaNome],
    produto_id: x.produto_id,
    preco: x[campo],
    quantidade_minima: 1,
  }))
  for (let i = 0; i < linhas.length; i += 300) {
    const { error } = await s.from('itens_tabela_preco').upsert(linhas.slice(i, i + 300), { onConflict: 'tabela_id,produto_id,quantidade_minima' })
    if (error) { console.error('erro no lote', tabelaNome, i, error.message); process.exit(1) }
  }
  console.log(`tabela ${tabelaNome}: ${linhas.length} gravados`)
}
for (const x of lote) {
  const { error } = await s.from('produtos').update({ preco: x.novoVarejo, updated_at: agora }).eq('id', x.produto_id)
  if (error) { console.error('erro em produtos.preco', x.produto_id, error.message); process.exit(1) }
}
console.log(`produtos.preco: ${lote.length} gravados | backup + DESFAZER: ${arquivo}`)
const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', count)
