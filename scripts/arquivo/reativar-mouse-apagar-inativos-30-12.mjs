// REATIVA O MOUSE XTRIKE WH E APAGA OS INATIVOS QUE NUNCA FORAM USADOS (30/12/2026).
//
// Ordem do dono: "GAMER XTRIKE ME GM-314 WH sim pode ativar e confere se o valor de
// venda está correto, e os itens inativo ou que nunca foi usado pode apagar do app
// por completo".
//
// 1) MOUSE COM FIO GAMER XTRIKE ME GM-314 WH volta a ficar ativo. A linha da tabela
//    CUSTO (que faltava) é criada com o custo do cadastro, para o custo ficar no
//    histórico igual às outras peças.
// 2) Produto INATIVO e SEM NENHUMA VENDA (nunca foi usado) é apagado por completo:
//    sai de itens_tabela_preco, de estoque e de produtos. Só entra quem tem
//    estoque zero, nenhuma movimentação de estoque, nenhuma encomenda, nenhuma troca
//    e nenhuma venda — senão o histórico quebraria.
//    Produto inativo COM venda fica: a venda aponta para ele (é o histórico real).
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/reativar-mouse-apagar-inativos-30-12.mjs [--aplicar]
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

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}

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
const contar = async (tabela, produtoId) => {
  const { count } = await s.from(tabela).select('id', { count: 'exact', head: true }).eq('produto_id', produtoId)
  return count ?? 0
}

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome')
if (eTab) throw new Error(eTab.message)
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const produtos = await fetchAll(() => s.from('produtos').select('id, codigo, nome, ativo, servico, preco, preco_custo, categoria').order('id'))
const estoque = {}
for (const e of await fetchAll(() => s.from('estoque').select('produto_id, quantidade, deposito_id').order('produto_id'), 500)) {
  estoque[e.produto_id] = { soma: (estoque[e.produto_id]?.soma ?? 0) + Number(e.quantidade ?? 0), linhas: [...(estoque[e.produto_id]?.linhas ?? []), e] }
}

// 1) o mouse para reativar
const mouse = produtos.find((p) => String(p.nome).toUpperCase().includes('XTRIKE') && String(p.nome).toUpperCase().includes('WH'))
if (!mouse) { console.error('não achei o mouse XTRIKE WH'); process.exit(1) }

// 2) os inativos que nunca foram usados
const inativos = produtos.filter((p) => !p.ativo)
const apagar = []
const ficam = []
for (const p of inativos) {
  const vendas = await contar('itens_venda', p.id)
  const movs = await contar('movimentacoes_estoque', p.id)
  const encomendas = await contar('encomendas', p.id)
  const trocas = await contar('trocas', p.id)
  const soma = estoque[p.id]?.soma ?? 0
  const reg = { id: p.id, codigo: p.codigo, nome: p.nome, vendas, movs, encomendas, trocas, estoque: soma }
  if (vendas === 0 && movs === 0 && encomendas === 0 && trocas === 0 && Math.abs(soma) < 0.0001) apagar.push(reg)
  else ficam.push(reg)
}

console.log(`Reativar: ${mouse.codigo ?? '-'} ${mouse.nome} (custo ${mouse.preco_custo}, preço ${mouse.preco})`)
console.log(`Inativos: ${inativos.length} | apagar por completo (nunca usados): ${apagar.length} | ficam (tem venda/movimento): ${ficam.length}`)
for (const a of apagar) console.log(`   apaga: ${a.codigo ?? '-'} ${a.nome}`)
for (const f of ficam) console.log(`   fica:  ${f.codigo ?? '-'} ${f.nome.slice(0, 44)} (vendas ${f.vendas}, movimentos ${f.movs}, estoque ${f.estoque})`)

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-reativar-mouse-apagar-inativos-${agora.replace(/[:.]/g, '-')}.json`
const detalhe = {}
for (const a of apagar) {
  detalhe[a.id] = {
    produto: (await s.from('produtos').select('*').eq('id', a.id).maybeSingle()).data,
    itens_tabela_preco: (await s.from('itens_tabela_preco').select('*').eq('produto_id', a.id)).data ?? [],
    estoque: (await s.from('estoque').select('*').eq('produto_id', a.id)).data ?? [],
  }
}
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Reativar o MOUSE COM FIO GAMER XTRIKE ME GM-314 WH e apagar por completo os produtos inativos que nunca foram usados',
  reativado: mouse,
  apagados: apagar,
  ficam: ficam,
  detalheApagados: detalhe,
  DESFAZER: 'inserir de volta, na ordem: itens_tabela_preco, estoque e produtos de "detalheApagados"',
}, null, 1))

// reativa o mouse
let erro = (await s.from('produtos').update({ ativo: true, updated_at: agora }).eq('id', mouse.id)).error
if (erro) { console.error('erro ao reativar', erro.message); process.exit(1) }
console.log(`mouse reativado: ${mouse.nome}`)

// linha do CUSTO (se faltar)
if (mouse.preco_custo != null && T.CUSTO) {
  const tem = await s.from('itens_tabela_preco').select('id').eq('produto_id', mouse.id).eq('tabela_id', T.CUSTO).eq('quantidade_minima', 1).maybeSingle()
  if (!tem.data) {
    erro = (await s.from('itens_tabela_preco').insert({
      id: uuid5(`tecnocell:itemtabela:${T.CUSTO}:${mouse.id}`),
      tabela_id: T.CUSTO,
      produto_id: mouse.id,
      preco: mouse.preco_custo,
      quantidade_minima: 1,
    })).error
    if (erro) { console.error('erro ao criar a linha do custo', erro.message); process.exit(1) }
    console.log(`linha da tabela CUSTO criada para o mouse: ${mouse.preco_custo}`)
  }
}

// apaga os inativos nunca usados
for (const a of apagar) {
  for (const tabela of ['itens_tabela_preco', 'estoque', 'movimentacoes_estoque']) {
    const { error } = await s.from(tabela).delete().eq('produto_id', a.id)
    if (error) { console.error('erro ao apagar', tabela, a.nome, error.message); process.exit(1) }
  }
  const { error } = await s.from('produtos').delete().eq('id', a.id)
  if (error) { console.error('erro ao apagar o produto', a.nome, error.message); process.exit(1) }
}
console.log(`produtos apagados por completo: ${apagar.length} | backup + DESFAZER: ${arquivo}`)

const { count: restam } = await s.from('produtos').select('id', { count: 'exact', head: true }).eq('ativo', false)
console.log('produtos inativos que sobraram:', restam)
const { count: pend } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', pend)
