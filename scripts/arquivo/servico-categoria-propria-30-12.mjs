// SERVIÇO SAI DO GRUPO DE ITENS (30/12/2026) — ordem do dono: os serviços (taxa de
// entrega, aplicação de película, recuperação de perda, entrega expressa) estavam
// cadastrados como ACESSÓRIOS e apareciam misturados com os itens. Vão para a
// categoria própria "SERVIÇO".
//
// 1) cria a categoria SERVIÇO na tabela `categorias` (a mesma que alimenta o select do
//    cadastro de produto, em app/painel/produtos/nova);
// 2) move para ela os produtos com servico = true;
// 3) não toca em preço, custo, estoque nem nas linhas de itens_tabela_preco.
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/servico-categoria-propria-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const NOME_CATEGORIA = 'SERVIÇO'
const DESCRICAO = 'Taxas e serviços: entrega, aplicação de película, recuperação de perda'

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

const { data: cats, error: eCat } = await s.from('categorias').select('id, hierarquia, nome, descricao')
if (eCat) throw new Error(eCat.message)
const jaExiste = (cats ?? []).find((c) => String(c.hierarquia ?? '').toUpperCase() === NOME_CATEGORIA)
const produtos = await fetchAll(() => s.from('produtos').select('id, codigo, nome, categoria, servico, ativo').order('id'))
const servicos = produtos.filter((p) => p.servico === true)
const mudam = servicos.filter((p) => String(p.categoria ?? '') !== NOME_CATEGORIA)

console.log(`Categoria ${NOME_CATEGORIA} já existe: ${jaExiste ? 'sim' : 'não'}`)
console.log(`Produtos marcados como serviço: ${servicos.length}`)
for (const p of servicos) console.log(`   ${p.codigo ?? '-'} | ${p.nome} | categoria hoje: ${JSON.stringify(p.categoria)} | ativo ${p.ativo}`)
console.log(`Que mudam de categoria: ${mudam.length}`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-categoria-servico-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Serviço sai do grupo de itens e vai para a categoria própria SERVIÇO',
  categoriaCriada: jaExiste ?? { hierarquia: NOME_CATEGORIA, nome: NOME_CATEGORIA, descricao: DESCRICAO },
  produtosAntes: servicos.map((p) => ({ id: p.id, codigo: p.codigo, nome: p.nome, categoria: p.categoria, servico: p.servico })),
  DESFAZER: 'devolver produtos.categoria dos produtos de "produtosAntes" para o valor de "categoria" e apagar a linha de categorias com hierarquia SERVIÇO',
}, null, 1))

if (!jaExiste) {
  const { error } = await s.from('categorias').insert({
    id: randomUUID(),
    hierarquia: NOME_CATEGORIA,
    nome: NOME_CATEGORIA,
    descricao: DESCRICAO,
  })
  if (error) { console.error('erro ao criar a categoria', error.message); process.exit(1) }
  console.log(`categoria ${NOME_CATEGORIA} criada`)
} else console.log(`categoria ${NOME_CATEGORIA} já existia`)

for (const p of mudam) {
  const { error } = await s.from('produtos').update({ categoria: NOME_CATEGORIA, updated_at: agora }).eq('id', p.id)
  if (error) { console.error('erro ao mover', p.nome, error.message); process.exit(1) }
}
console.log(`produtos movidos para ${NOME_CATEGORIA}: ${mudam.length} | backup + DESFAZER: ${arquivo}`)

const { data: conf } = await s.from('produtos').select('codigo, nome, categoria, servico').eq('servico', true).order('nome')
for (const p of conf ?? []) console.log(`   agora: ${p.codigo ?? '-'} | ${p.nome} | ${p.categoria}`)
const { data: ce } = await s.from('categorias').select('hierarquia, nome').order('nome')
console.log('categorias:', (ce ?? []).map((c) => c.hierarquia).join(' | '))
