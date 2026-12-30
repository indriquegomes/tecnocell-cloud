// ESCADA DE PREÇO — lote da tabela 2 (30/12/2026).
//
// Conserta o único degrau que dá para corrigir SEM PALPITE: a peça em que
//   custo < tabela 1 < varejo < tabela 2   (ou tabela 2 < tabela 1)
// ou seja, o preço de ATACADO 2 ficou acima do preço de balcão. O valor novo é
// o ponto médio entre a tabela 1 e o varejo, arredondado ao centavo — sai da
// própria peça, não é número inventado. Nada mais é tocado: custo, tabela 1 e
// varejo ficam como estão, então o preço que o cliente comum paga não muda.
//
// Fica de fora (vai para a lista do dono decidir):
//   · varejo <= custo            (o preço de vitrine não cobre o custo)
//   · tabela 1 <= custo          (o atacado 1 está no custo)
//   · tabela 1 >= varejo         (a tabela 1 também está acima da vitrine)
//   · custo zero                 (sem custo não há régua)
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no JSON.
// Uso: node scripts/arquivo/corrigir-escada-tabela2-30-12.mjs [--aplicar]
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
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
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
const paraODono = { varejoNoCusto: [], tabela1NoCusto: [], tabela1AcimaDoVarejo: [], semCusto: [] }
for (const p of pend) {
  const c = n(p.custo), a1 = n(p.atacado1), a2 = n(p.atacado2), va = n(p.varejo)
  const reg = { produto_id: p.produto_id, nome: p.nome, custo: c, atacado1: a1, atacado2: a2, varejo: va, estoque: n(p.estoque) }
  if (c <= 0) { paraODono.semCusto.push(reg); continue }
  if (va > 0 && va <= c) { paraODono.varejoNoCusto.push(reg); continue }
  if (a1 > 0 && a1 <= c) { paraODono.tabela1NoCusto.push(reg); continue }
  if (a1 <= 0 || va <= 0) { paraODono.tabela1AcimaDoVarejo.push(reg); continue }
  if (a1 >= va) { paraODono.tabela1AcimaDoVarejo.push(reg); continue }
  // só o degrau da tabela 2 está fora (acima do varejo ou abaixo da tabela 1)
  const quebrado = (a2 > 0 && va < a2 && (a2 - va) / a2 > 0.02) || (a2 > 0 && a2 < a1) || a2 <= 0
  if (!quebrado) { paraODono.tabela1AcimaDoVarejo.push(reg); continue }
  const novo = Math.round(((a1 + va) / 2) * 100) / 100
  if (!(novo > a1 && novo < va)) { paraODono.tabela1AcimaDoVarejo.push(reg); continue }
  lote.push({ ...reg, novoA2: novo })
}

console.log(`Pendentes: ${pend.length}`)
console.log(`Lote da tabela 2 (ponto médio entre tabela 1 e varejo): ${lote.length} peças`)
console.log(`Deixadas para o dono: ${Object.values(paraODono).reduce((t, a) => t + a.length, 0)}`)
for (const [k, arr] of Object.entries(paraODono)) console.log(`  ${k}: ${arr.length}`)
for (const x of lote.slice(0, 8)) {
  console.log(`  ex: ${x.nome.slice(0, 44)} | custo ${brl(x.custo)} | A1 ${brl(x.atacado1)} | A2 ${brl(x.atacado2)} -> ${brl(x.novoA2)} | varejo ${brl(x.varejo)}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

// backup antes de gravar
const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-escada-tabela2-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Lote da tabela 2: tabela 2 = ponto médio entre tabela 1 e varejo (escada de preço, 30/12/2026)',
  total: lote.length,
  antes: lote.map((x) => ({ produto_id: x.produto_id, nome: x.nome, atacado2_antes: x.atacado2, atacado2_depois: x.novoA2 })),
  paraODono,
  DESFAZER: 'repor itens_tabela_preco.preco = atacado2_antes de cada produto em "antes" (tabela ATACADO2, quantidade_minima 1)',
}, null, 1))

// grava em lotes de 300 (upsert pela chave natural, mesmo uuid5 determinístico do app)
let gravados = 0
for (let i = 0; i < lote.length; i += 300) {
  const chunk = lote.slice(i, i + 300).map((x) => ({
    id: uuid5(`tecnocell:itemtabela:${T.ATACADO2}:${x.produto_id}`),
    tabela_id: T.ATACADO2,
    produto_id: x.produto_id,
    preco: x.novoA2,
    quantidade_minima: 1,
  }))
  const { error } = await s.from('itens_tabela_preco').upsert(chunk, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
  if (error) { console.error('erro no lote', i, error.message); process.exit(1) }
  gravados += chunk.length
  process.stdout.write(`\r gravados ${gravados}/${lote.length}`)
}
console.log(`\nGRAVADOS ${gravados} | backup + DESFAZER: ${arquivo}`)

const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes agora:', count)
