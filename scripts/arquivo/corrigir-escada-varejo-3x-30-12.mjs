// ESCADA DE PREÇO — lote do VAREJO pela regra do dono (30/12/2026):
// varejo = 3 × custo, arredondado (para cima no ,90; valor que já cai redondo em
// ,00 ou ,90 fica como está).
//
// Só entra a peça em que:
//   · a regra resolve a escada inteira (custo < tabela 1 < tabela 2 < varejo novo), e
//   · o varejo novo é MAIOR que o varejo de hoje (nunca desce preço de vitrine).
// As outras ficam para o dono: tabela 1 no custo, ou custo tão alto que 3× ainda
// fica abaixo da tabela 2.
//
// Grava o varejo na tabela VAREJO e também em produtos.preco (é o mesmo preço: o
// cadastro guarda o varejo e o PDV usa ele quando não há tabela escolhida).
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/corrigir-escada-varejo-3x-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',')

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}

// 3 × custo, arredondado: ,00 e ,90 exatos ficam; o resto sobe para o próximo ,90
const preco3x = (custo) => {
  const v = Math.round(custo * 3 * 100) / 100
  const cent = Math.round((v - Math.floor(v)) * 100)
  if (cent === 0 || cent === 90) return v
  const base = Math.floor(v)
  const alvo = base + 0.9 < v - 0.001 ? base + 1.9 : base + 0.9
  return Math.round(alvo * 100) / 100
}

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

const { data: tabs } = await s.from('tabelas_preco').select('id, nome')
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const pend = await fetchAll(() => s.from('v_escada_pendente').select('produto_id, nome, custo, atacado1, atacado2, varejo, estoque').order('produto_id'))
const n = (v) => Number(v ?? 0)

const lote = []
const fica = { tabela1NoCusto: [], tresVezesNaoAlcancaATabela2: [], varejoJaAcima: [] }
for (const p of pend) {
  const c = n(p.custo), a1 = n(p.atacado1), a2 = n(p.atacado2), va = n(p.varejo)
  const reg = { produto_id: p.produto_id, nome: p.nome, custo: c, atacado1: a1, atacado2: a2, varejo: va, estoque: n(p.estoque) }
  if (c <= 0) { fica.tresVezesNaoAlcancaATabela2.push(reg); continue }
  if (a1 > 0 && a1 <= c) { fica.tabela1NoCusto.push(reg); continue }
  if (a1 <= 0) { fica.tresVezesNaoAlcancaATabela2.push(reg); continue }
  const novo = preco3x(c)
  if (!(novo > a2 && a2 >= a1 && a1 > c)) { fica.tresVezesNaoAlcancaATabela2.push(reg); continue }
  if (!(novo > va)) { fica.varejoJaAcima.push(reg); continue }
  lote.push({ ...reg, novoVarejo: novo })
}

console.log(`Pendentes: ${pend.length}`)
console.log(`Lote do varejo (3x custo arredondado, sobe e resolve a escada): ${lote.length}`)
for (const [k, arr] of Object.entries(fica)) console.log(`  fica para o dono -> ${k}: ${arr.length}`)
for (const x of lote.slice(0, 10)) {
  console.log(`  ex: ${x.nome.slice(0, 44).padEnd(44)} | custo ${brl(x.custo)} | A1 ${brl(x.atacado1)} | A2 ${brl(x.atacado2)} | varejo ${brl(x.varejo)} -> ${brl(x.novoVarejo)}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-escada-varejo-3x-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Escada de preço: varejo = 3 × custo arredondado (para cima no ,90)',
  total: lote.length,
  antes: lote.map((x) => ({ produto_id: x.produto_id, nome: x.nome, varejo_antes: x.varejo, varejo_depois: x.novoVarejo })),
  ficaParaODono: fica,
  DESFAZER: 'repor itens_tabela_preco.preco (VAREJO, quantidade_minima 1) e produtos.preco com o varejo_antes de cada produto em "antes"',
}, null, 1))

// 1) tabela VAREJO
let gravados = 0
for (let i = 0; i < lote.length; i += 300) {
  const chunk = lote.slice(i, i + 300).map((x) => ({
    id: uuid5(`tecnocell:itemtabela:${T.VAREJO}:${x.produto_id}`),
    tabela_id: T.VAREJO,
    produto_id: x.produto_id,
    preco: x.novoVarejo,
    quantidade_minima: 1,
  }))
  const { error } = await s.from('itens_tabela_preco').upsert(chunk, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
  if (error) { console.error('erro no lote VAREJO', i, error.message); process.exit(1) }
  gravados += chunk.length
}
console.log(`tabela VAREJO: ${gravados} gravados`)

// 2) produtos.preco (espelho do varejo)
let prods = 0
for (const x of lote) {
  const { error } = await s.from('produtos').update({ preco: x.novoVarejo, updated_at: agora }).eq('id', x.produto_id)
  if (error) { console.error('erro em produtos.preco', x.produto_id, error.message); process.exit(1) }
  prods++
  if (prods % 200 === 0) process.stdout.write(`\r produtos.preco ${prods}/${lote.length}`)
}
console.log(`\nprodutos.preco: ${prods} gravados | backup + DESFAZER: ${arquivo}`)

const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes agora:', count)
