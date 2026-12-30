// QUEIMA DE ESTOQUE — carcaças que NÃO são de iPhone, paradas e com estoque
// (30/12/2026, ordem do dono: "todas que está parada por muito tempo coloca como
// queima de estoque a valor de custo em todas as tabelas", aplicada no bloco das 16
// carcaças).
//
// Em cada peça: ATACADO1, ATACADO2 e VAREJO passam a valer o CUSTO, e o preço do
// cadastro acompanha o varejo. Preço igual ao custo fura a escada de propósito, então
// cada peça ganha a explicação de "queima de estoque" em precos_explicacoes com os
// preços do momento — é isso que mantém a lista de preços fora da escada zerada.
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/queima-carcacas-nao-iphone-30-12.mjs [--aplicar]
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
const MOTIVO = 'queima_estoque'
const OBS = 'Carcaça encalhada: preço de queima igual ao custo (ordem do dono, 30/12/2026)'

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}

const fetchAll = async (q, tam = 500) => {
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
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const produtos = await fetchAll(() => s.from('produtos').select('id, codigo, nome, ativo, servico, preco, preco_custo').order('id'))
const estoque = {}
for (const e of await fetchAll(() => s.from('estoque').select('produto_id, quantidade').order('produto_id'))) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + Number(e.quantidade ?? 0)
const vendidos = new Set((await fetchAll(() => s.from('itens_venda').select('produto_id').order('produto_id'))).map((x) => x.produto_id))
const itens = await fetchAll(() => s.from('itens_tabela_preco').select('id, tabela_id, produto_id, preco, quantidade_minima').order('id'))

const alvos = produtos.filter((p) => p.ativo && !p.servico && /CARCA[CÇ]A/i.test(p.nome) && !/IPHONE/i.test(p.nome) && !vendidos.has(p.id) && (estoque[p.id] ?? 0) > 0)
console.log(`Carcaças que não são de iPhone, paradas, com estoque e sem venda: ${alvos.length}`)

const lote = []
for (const p of alvos) {
  const custo = Number(p.preco_custo)
  const linhas = itens.filter((i) => i.produto_id === p.id && i.quantidade_minima === 1)
  lote.push({
    id: p.id, codigo: p.codigo, nome: p.nome, custo, precoAntes: Number(p.preco),
    antes: linhas.map((l) => ({ id: l.id, tabela: Object.entries(T).find(([, v]) => v === l.tabela_id)?.[0] ?? l.tabela_id, preco: Number(l.preco) })),
  })
}
for (const x of lote) {
  console.log(`   ${String(x.codigo ?? '-').padEnd(6)} ${x.nome.slice(0, 50).padEnd(50)} custo ${brl(x.custo)} | hoje ${x.antes.map((a) => `${a.tabela} ${brl(a.preco)}`).join(' ')} -> todas em ${brl(x.custo)}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-queima-carcacas-nao-iphone-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Queima de estoque a valor de custo nas carcaças que não são de iPhone, paradas e com estoque',
  lote,
  DESFAZER: 'repor itens_tabela_preco.preco e produtos.preco de "antes" e apagar as explicações criadas agora',
}, null, 1))

for (const x of lote) {
  if (!(x.custo > 0)) { console.log(`pulando ${x.nome}: custo ${brl(x.custo)}`); continue }
  for (const tabela of ['ATACADO1', 'ATACADO2', 'VAREJO']) {
    const ex = x.antes.find((a) => a.tabela === tabela)
    if (ex) {
      const { error } = await s.from('itens_tabela_preco').update({ preco: x.custo }).eq('id', ex.id)
      if (error) { console.error('erro na tabela', tabela, x.nome, error.message); process.exit(1) }
    } else {
      const { error } = await s.from('itens_tabela_preco').insert({
        id: uuid5(`tecnocell:itemtabela:${T[tabela]}:${x.id}`), tabela_id: T[tabela], produto_id: x.id, preco: x.custo, quantidade_minima: 1,
      })
      if (error) { console.error('erro ao criar', tabela, x.nome, error.message); process.exit(1) }
    }
  }
  const { error: e2 } = await s.from('produtos').update({ preco: x.custo, updated_at: agora }).eq('id', x.id)
  if (e2) { console.error('erro no cadastro', x.nome, e2.message); process.exit(1) }
  const { error: e3 } = await s.from('precos_explicacoes').insert({
    produto_id: x.id, motivo: MOTIVO, obs: OBS,
    custo: x.custo, atacado1: x.custo, atacado2: x.custo, varejo: x.custo,
    criado_por_nome: 'Indrique Gomes França',
  })
  if (e3) { console.error('erro na explicação', x.nome, e3.message); process.exit(1) }
}
console.log(`\npeças com preço de queima gravado: ${lote.length} | backup + DESFAZER: ${arquivo}`)
const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', count)
