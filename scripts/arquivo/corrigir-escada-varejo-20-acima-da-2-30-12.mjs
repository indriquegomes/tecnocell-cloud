// ESCADA DE PREÇO — lote do VAREJO pela regra do dono (30/12/2026):
// "se o varejo está igual ou menor que a tabela 2, bota 20 reais a mais".
//
// Entra a peça pendente em que o varejo está abaixo da tabela 2 e o varejo novo
// (tabela 2 + R$ 20,00) fecha a escada inteira: custo < tabela 1 < tabela 2 < varejo.
// A tabela 1 e a tabela 2 NÃO são tocadas — o preço que a loja cobra hoje é a
// tabela 1, e ela continua igual.
//
// Grava o varejo na tabela VAREJO e também em produtos.preco (é o mesmo preço: o
// cadastro guarda o varejo e o PDV usa ele quando não há tabela escolhida).
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/corrigir-escada-varejo-20-acima-da-2-30-12.mjs [--aplicar]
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

const ACRESCIMO = 20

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
const cent = (v) => Math.round(n(v) * 100)

const lote = []
const fica = { varejoAcimaDaTabela2: [], varejoNovoNaoSobe: [], escadaContinuaQuebrada: [] }
for (const p of pend) {
  const c = n(p.custo), a1 = n(p.atacado1), a2 = n(p.atacado2), va = n(p.varejo)
  const reg = { produto_id: p.produto_id, nome: p.nome, custo: c, atacado1: a1, atacado2: a2, varejo: va, estoque: n(p.estoque) }
  if (!(va <= a2)) { fica.varejoAcimaDaTabela2.push(reg); continue }
  const novo = Math.round((a2 + ACRESCIMO) * 100) / 100
  if (!(cent(novo) > cent(va))) { fica.varejoNovoNaoSobe.push(reg); continue }
  // a escada tem que fechar inteira: custo < tabela 1 < tabela 2 < varejo novo
  const fecha = c > 0 && a1 > c && a2 >= a1 && novo > a2
  if (!fecha) { fica.escadaContinuaQuebrada.push({ ...reg, varejoNovo: novo }); continue }
  lote.push({ ...reg, novoVarejo: novo })
}

console.log(`Pendentes: ${pend.length}`)
console.log(`Lote do varejo (tabela 2 + ${brl(ACRESCIMO)}): ${lote.length}`)
for (const [k, arr] of Object.entries(fica)) console.log(`  fica para o dono -> ${k}: ${arr.length}`)
for (const x of lote.slice(0, 12)) {
  console.log(`  ex: ${x.nome.slice(0, 44).padEnd(44)} | custo ${brl(x.custo)} | A1 ${brl(x.atacado1)} | A2 ${brl(x.atacado2)} | varejo ${brl(x.varejo)} -> ${brl(x.novoVarejo)}`)
}
const sobe = lote.map((x) => x.novoVarejo / (x.varejo || 1) - 1)
if (lote.length) console.log(`  varejo medio: ${brl(lote.reduce((a, x) => a + x.varejo, 0) / lote.length)} -> ${brl(lote.reduce((a, x) => a + x.novoVarejo, 0) / lote.length)} | aumento medio ${(sobe.reduce((a, b) => a + b, 0) / sobe.length * 100).toFixed(0)}%`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-escada-varejo-20-acima-da-2-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Escada de preço: varejo = tabela 2 + R$ 20,00 (só onde o varejo estava igual ou abaixo da tabela 2)',
  total: lote.length,
  antes: lote.map((x) => ({ produto_id: x.produto_id, nome: x.nome, custo: x.custo, atacado1: x.atacado1, atacado2: x.atacado2, varejo_antes: x.varejo, varejo_depois: x.novoVarejo })),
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
  if (prods % 100 === 0) process.stdout.write(`\r produtos.preco ${prods}/${lote.length}`)
}
console.log(`\nprodutos.preco: ${prods} gravados | backup + DESFAZER: ${arquivo}`)

const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes agora:', count)
