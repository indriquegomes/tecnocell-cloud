// ESCADA DE PREÇO — lote da TABELA 1 pela regra do dono (30/12/2026):
//   tabela 1 = custo + 40%
// nas peças em que a tabela 1 estava no custo ou abaixo dele.
//
// Para a escada fechar, o script completa o resto com as regras que o dono já
// aprovou, e SÓ GRAVA se a escada inteira ficar válida (custo < tabela 1 < tabela 2
// < varejo):
//   · varejo  = o de hoje; se hoje for menor que 3 × custo, vai para 3 × custo
//               arredondado para cima no ,90 (nunca desce preço de vitrine)
//   · tabela 2 = a de hoje; se ela ficar abaixo da tabela 1 nova, vai para o ponto
//               médio entre a tabela 1 nova e o varejo
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/corrigir-escada-tabela1-30-12.mjs [--aplicar]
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
const centavos = (v) => Math.round(v * 100) / 100
const preco3x = (custo) => {
  const v = centavos(custo * 3)
  const cent = Math.round((v - Math.floor(v)) * 100)
  if (cent === 0 || cent === 90) return v
  const base = Math.floor(v)
  return centavos(base + 0.9 < v - 0.001 ? base + 1.9 : base + 0.9)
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
const naoDeu = []
for (const p of pend) {
  const c = n(p.custo), a1 = n(p.atacado1), a2 = n(p.atacado2), va = n(p.varejo)
  if (!(c > 0)) { naoDeu.push({ produto_id: p.produto_id, nome: p.nome, motivo: 'sem custo (custo zero)' }); continue }
  if (!(a1 > 0 && a1 <= c)) continue // não é do grupo da tabela 1 no custo

  const a1n = centavos(c * 1.4)                       // regra do dono: custo + 40%
  // varejo: fica o de hoje. Só sobe (para 3 x custo arredondado) se o de hoje não
  // deixa espaço para a tabela 2 entrar entre a tabela 1 e ele.
  let van = va
  if (!(van > a1n)) van = preco3x(c)
  let a2n = a2 > a1n && a2 < van ? a2 : centavos((a1n + van) / 2)
  if (!(a2n > a1n && a2n < van)) {
    // sem espaço: sobe o varejo para 3 x custo e refaz a tabela 2 no meio
    van = preco3x(c)
    a2n = centavos((a1n + van) / 2)
    if (!(a2n > a1n && a2n < van)) a2n = centavos((a1n + van) / 2 + 0.01)
  }

  const ok = c < a1n && a1n < a2n && a2n < van
  if (!ok) { naoDeu.push({ produto_id: p.produto_id, nome: p.nome, motivo: `não fechou: custo ${brl(c)} / A1 ${brl(a1n)} / A2 ${brl(a2n)} / varejo ${brl(van)}` }); continue }
  lote.push({
    produto_id: p.produto_id, nome: p.nome, custo: c,
    a1_antes: a1, a1_depois: a1n,
    a2_antes: a2, a2_depois: a2n,
    varejo_antes: va, varejo_depois: van,
  })
}

console.log(`Pendentes: ${pend.length}`)
console.log(`Lote da tabela 1 (custo + 40%): ${lote.length}`)
console.log(`Não deu para fechar: ${naoDeu.length}`)
for (const x of lote.slice(0, 12)) {
  console.log(`  ex: ${x.nome.slice(0, 42).padEnd(42)} | custo ${brl(x.custo)} | A1 ${brl(x.a1_antes)} -> ${brl(x.a1_depois)} | A2 ${brl(x.a2_antes)} -> ${brl(x.a2_depois)} | varejo ${brl(x.varejo_antes)} -> ${brl(x.varejo_depois)}`)
}
for (const x of naoDeu) console.log(`  não deu: ${x.nome.slice(0, 42)} | ${x.motivo}`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-escada-tabela1-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Escada de preço: tabela 1 = custo + 40% (nas peças com tabela 1 no custo ou abaixo)',
  total: lote.length,
  antes: lote,
  naoDeu,
  DESFAZER: 'repor itens_tabela_preco.preco (ATACADO1/ATACADO2/VAREJO, quantidade_minima 1) e produtos.preco com os valores "_antes" de cada produto em "antes"',
}, null, 1))

// grava as três tabelas só do que mudou
const gravar = async (tabelaId, campoDepois, campoAntes) => {
  const mudam = lote.filter((x) => Math.abs(x[campoDepois] - x[campoAntes]) > 0.001)
  for (let i = 0; i < mudam.length; i += 300) {
    const chunk = mudam.slice(i, i + 300).map((x) => ({
      id: uuid5(`tecnocell:itemtabela:${tabelaId}:${x.produto_id}`),
      tabela_id: tabelaId,
      produto_id: x.produto_id,
      preco: x[campoDepois],
      quantidade_minima: 1,
    }))
    const { error } = await s.from('itens_tabela_preco').upsert(chunk, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
    if (error) { console.error('erro no lote', tabelaId, error.message); process.exit(1) }
  }
  return mudam.length
}
console.log('ATACADO1 gravados:', await gravar(T.ATACADO1, 'a1_depois', 'a1_antes'))
console.log('ATACADO2 gravados:', await gravar(T.ATACADO2, 'a2_depois', 'a2_antes'))
console.log('VAREJO gravados:', await gravar(T.VAREJO, 'varejo_depois', 'varejo_antes'))

let prods = 0
for (const x of lote) {
  if (Math.abs(x.varejo_depois - x.varejo_antes) < 0.001) continue
  const { error } = await s.from('produtos').update({ preco: x.varejo_depois, updated_at: agora }).eq('id', x.produto_id)
  if (error) { console.error('erro em produtos.preco', x.produto_id, error.message); process.exit(1) }
  prods++
}
console.log(`produtos.preco: ${prods} | backup + DESFAZER: ${arquivo}`)

const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes agora:', count)
