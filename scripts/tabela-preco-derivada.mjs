// Deriva uma tabela de preço de outra (ex.: ATACADO1 × 1.04 = TRICELL).
// Nada é gravado sem --aplicar. Sem a flag, só mostra a conferência.
//
// Uso:
//   node scripts/tabela-preco-derivada.mjs --origem=ATACADO1 --destino=TRICELL --mult=1.04
//   node scripts/tabela-preco-derivada.mjs --origem=ATACADO1 --destino=TRICELL --mult=1.04 --aplicar
//   node scripts/tabela-preco-derivada.mjs --origem=ATACADO1 --destino=TRICELL --mult=1.04 --aplicar --atribuir="TRICELL "
//   node scripts/tabela-preco-derivada.mjs --destino=TRICELL --desfazer
//
// O que --aplicar faz:
//   1. cria a tabela `destino` (ativa, vigente hoje);
//   2. copia TODAS as linhas da `origem` com preço × mult, arredondado no centavo;
//   3. grava backup em docs/registros-banco/ (id da tabela + contagem) para desfazer.
// --atribuir=<trecho do nome> aponta para a tabela nova todo cliente cujo nome casar
// (mostra a lista antes e depois). --desfazer apaga as linhas e a tabela do backup.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--'))
  .map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true] }))
const ORIGEM = args.origem ? String(args.origem) : null
const DESTINO = args.destino ? String(args.destino) : null
const MULT = Number(args.mult ?? 0)
const APLICAR = args.aplicar === true
const ATRIBUIR = args.atribuir ? String(args.atribuir) : null
const DESFAZER = args.desfazer === true

if (!DESTINO || (!DESFAZER && (!ORIGEM || !(MULT > 0)))) {
  console.error('uso: --origem=ATACADO1 --destino=TRICELL --mult=1.04 [--aplicar] [--atribuir="TRICELL "]  |  --destino=TRICELL --desfazer')
  process.exit(1)
}

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const PAGINA = 1000
async function tudo(fazer) {
  const out = []
  for (let from = 0; ; from += PAGINA) {
    const { data, error } = await fazer(from, from + PAGINA - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out.push(...data)
    if (data.length < PAGINA) break
  }
  return out
}
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const centavo = (n) => Math.round(n * 100) / 100
const hojeSP = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)

const tabelas = await tudo((a, b) => s.from('tabelas_preco').select('id, nome, ativa, data_inicio').order('id').range(a, b))
const porNome = (n) => tabelas.find((t) => t.nome?.trim().toLowerCase() === String(n).trim().toLowerCase())
const tabDestino = porNome(DESTINO)

// ---------- desfazer ----------
if (DESFAZER) {
  const arq = fs.existsSync('docs/registros-banco') ? fs.readdirSync('docs/registros-banco').filter((f) => f.startsWith(`tabela-${DESTINO.replace(/\W+/g, '-').toLowerCase()}-`)) : []
  if (!tabDestino) { console.log(`tabela "${DESTINO}" não existe — nada a desfazer`); process.exit(0) }
  const ligados = await tudo((a, b) => s.from('pessoas').select('id, nome').eq('tabela_preco_id', tabDestino.id).order('id').range(a, b))
  if (ligados.length) {
    console.error(`RECUSADO: ${ligados.length} cliente(s) ainda usam a tabela "${DESTINO}":`)
    for (const p of ligados) console.error('  ', p.nome)
    console.error('Tire eles dessa tabela na tela de Clientes antes de desfazer.')
    process.exit(1)
  }
  const itens = await s.from('itens_tabela_preco').select('id', { count: 'exact', head: true }).eq('tabela_id', tabDestino.id)
  await s.from('itens_tabela_preco').delete().eq('tabela_id', tabDestino.id)
  await s.from('tabelas_preco').delete().eq('id', tabDestino.id)
  console.log(`DESFEITO: tabela "${DESTINO}" apagada com ${itens.count ?? 0} linha(s). backups antigos: ${arq.join(', ') || 'nenhum'}`)
  process.exit(0)
}

// ---------- origem ----------
const tabOrigem = porNome(ORIGEM)
if (!tabOrigem) { console.error(`tabela de origem "${ORIGEM}" não existe`); process.exit(1) }
if (tabDestino && !args.atualizar) { console.error(`tabela "${DESTINO}" JÁ EXISTE (${tabDestino.id}). Use outro nome ou --atualizar (recalcula as linhas existentes).`); process.exit(1) }

const linhas = await tudo((a, b) => s.from('itens_tabela_preco')
  .select('produto_id, preco, quantidade_minima').eq('tabela_id', tabOrigem.id).order('id').range(a, b))
const base = new Map()
for (const l of linhas) {
  const q = Number(l.quantidade_minima ?? 1)
  const atual = base.get(l.produto_id)
  if (!atual || q < atual.q) base.set(l.produto_id, { q, preco: Number(l.preco ?? 0) })
}
const produtos = await tudo((a, b) => s.from('produtos').select('id, nome, codigo, preco, preco_custo, ativo, categoria').order('id').range(a, b))
const prodDe = new Map(produtos.map((p) => [p.id, p]))
// Linha com preço 0 fica FORA da tabela nova de propósito: o PDV usa o preço da tabela
// direto (`precoTabela ?? preco`), então 0 viraria venda de graça. Sem a linha, o produto
// cai no preço padrão do cadastro.
const zerados = [...base].filter(([, v]) => !(v.preco > 0)).length
const novos = [...base].filter(([, v]) => v.preco > 0)
  .map(([produto_id, v]) => ({ produto_id, quantidade_minima: 1, preco: centavo(v.preco * MULT), original: v.preco }))
const somaOrig = novos.reduce((a, n) => a + n.original, 0)
const somaNovo = novos.reduce((a, n) => a + n.preco, 0)

console.log(`ORIGEM: ${tabOrigem.nome.trim()} (${tabOrigem.id}) · ${novos.length} produto(s)`)
console.log(`DESTINO: ${DESTINO} · multiplicador ${MULT} · vigência ${hojeSP()}`)
console.log(`soma dos preços: ${brl(somaOrig)} → ${brl(somaNovo)} (${(((somaNovo / (somaOrig || 1)) - 1) * 100).toFixed(2)}%)`)
const semPreco = novos.filter((n) => !(n.preco > 0))
console.log(`linhas com preço 0 na origem (NÃO entram — cairiam no preço do cadastro): ${zerados}`)
const naoAtivos = novos.filter((n) => prodDe.get(n.produto_id)?.ativo === false).length
console.log(`produtos inativos na origem (entram igual): ${naoAtivos}`)
const foraDaOrigem = produtos.filter((p) => p.ativo && !base.has(p.id))
console.log(`produtos ATIVOS sem linha na origem (venderiam pelo preço padrão = varejo): ${foraDaOrigem.length}`)
for (const p of foraDaOrigem.slice(0, 10)) console.log(`   · ${String(p.codigo ?? '-').padEnd(10)} ${String(p.nome).slice(0, 46)} padrão ${brl(p.preco)}`)

// amostra: os que ele mais comprou (por valor vendido ao TRICELL desde set/2026)
const ALVO = ['6418ce724f6ff776a03f0ac4idpessoa', '63d91da559a9c8297472898b', '63d91dab59a9c82974728ac3', '6418ce84556dfab2e1cfe1c9']
const vendas = await tudo((a, b) => s.from('vendas').select('id').in('pessoa_id', ALVO).eq('status', 'concluida').gte('created_at', '2026-09-01').order('id').range(a, b))
const conta = new Map()
for (const v of vendas) conta.set(v.id, true)
const itensVendidos = []
for (let i = 0; i < vendas.length; i += 200) {
  const { data } = await s.from('itens_venda').select('venda_id, produto_id, quantidade, preco_unitario').in('venda_id', vendas.slice(i, i + 200).map((v) => v.id))
  itensVendidos.push(...(data ?? []))
}
const qtdProd = new Map()
for (const it of itensVendidos) if (conta.has(it.venda_id)) qtdProd.set(it.produto_id, (qtdProd.get(it.produto_id) ?? 0) + Number(it.quantidade ?? 0))
const amostra = novos.filter((n) => qtdProd.has(n.produto_id)).sort((a, b) => (qtdProd.get(b.produto_id) ?? 0) - (qtdProd.get(a.produto_id) ?? 0)).slice(0, 12)
console.log(`\nAMOSTRA (produtos que ele mais levou desde set/2026):`)
console.log('  qtd  produto                                      hoje        novo      custo   margem hoje → nova')
for (const n of amostra) {
  const p = prodDe.get(n.produto_id)
  const c = Number(p?.preco_custo ?? 0)
  const mAntes = n.original > 0 ? ((n.original - c) / n.original) * 100 : 0
  const mDepois = n.preco > 0 ? ((n.preco - c) / n.preco) * 100 : 0
  console.log(`  ${String(qtdProd.get(n.produto_id)).padStart(3)}x ${String(p?.nome ?? '-').slice(0, 44).padEnd(44)} ${brl(n.original).padStart(9)} ${brl(n.preco).padStart(10)} ${brl(c).padStart(8)}   ${mAntes.toFixed(1).padStart(5)}% → ${mDepois.toFixed(1)}%`)
}
const fatPorMes = 15155 // compra média do TRICELL (set–nov/2026)
console.log(`\nefeito no bolso dele: compra ~${brl(fatPorMes)}/mês → +${brl(fatPorMes * (somaNovo / (somaOrig || 1) - 1))}/mês`)

if (!APLICAR) {
  console.log('\n>>> CONFERÊNCIA APENAS. Nada foi gravado. Para gravar, rode igual com --aplicar')
  process.exit(0)
}

// ---------- aplica ----------
if (!fs.existsSync('docs/registros-banco')) fs.mkdirSync('docs/registros-banco', { recursive: true })
const idDestino = tabDestino?.id ?? crypto.randomUUID()
if (!tabDestino) {
  const { error } = await s.from('tabelas_preco').insert({
    id: idDestino,
    nome: DESTINO,
    descricao: `Derivada de ${tabOrigem.nome.trim()} × ${MULT} — prazo de 45 dias`,
    ativa: true,
    data_inicio: hojeSP(),
  })
  if (error) { console.error('erro ao criar tabela:', error.message); process.exit(1) }
}

const existentes = await tudo((a, b) => s.from('itens_tabela_preco')
  .select('id, produto_id').eq('tabela_id', idDestino).eq('quantidade_minima', 1).order('id').range(a, b))
const jaTem = new Map(existentes.map((i) => [i.produto_id, i.id]))
let inseridos = 0, atualizados = 0
const paraInserir = []
const paraAtualizar = []
for (const n of novos) {
  const idLinha = jaTem.get(n.produto_id)
  if (idLinha) {
    if (args.atualizar) paraAtualizar.push({ tabela_id: idDestino, produto_id: n.produto_id, preco: n.preco, quantidade_minima: 1 })
  } else paraInserir.push({ tabela_id: idDestino, produto_id: n.produto_id, preco: n.preco, quantidade_minima: 1 })
}
// recálculo em lote: upsert usa o índice único (tabela_id, produto_id, quantidade_minima)
for (let i = 0; i < paraAtualizar.length; i += 500) {
  const lote = paraAtualizar.slice(i, i + 500)
  const { error } = await s.from('itens_tabela_preco').upsert(lote, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
  if (error) {
    console.error('upsert falhou, caindo para atualização linha a linha:', error.message)
    for (const l of lote) await s.from('itens_tabela_preco').update({ preco: l.preco }).eq('id', jaTem.get(l.produto_id))
  }
  atualizados += lote.length
}
for (let i = 0; i < paraInserir.length; i += 500) {
  const { error } = await s.from('itens_tabela_preco').insert(paraInserir.slice(i, i + 500))
  if (error) { console.error('erro ao gravar linhas:', error.message); process.exit(1) }
  inseridos += Math.min(500, paraInserir.length - i)
}

const backup = {
  criado_em: new Date().toISOString(),
  origem: { nome: tabOrigem.nome.trim(), id: tabOrigem.id },
  destino: { nome: DESTINO, id: idDestino },
  multiplicador: MULT,
  linhas_origem: novos.length, inseridos, atualizados,
  desfazer: `node scripts/tabela-preco-derivada.mjs --destino=${DESTINO} --desfazer`,
  amostra: amostra.map((n) => ({ produto: prodDe.get(n.produto_id)?.nome ?? n.produto_id, antes: n.original, depois: n.preco })),
}
const arq = `docs/registros-banco/tabela-${DESTINO.replace(/\W+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`
fs.writeFileSync(arq, JSON.stringify(backup, null, 2), 'utf8')
console.log(`\nAPLICADO: tabela "${DESTINO}" (${idDestino}) com ${inseridos} linha(s) nova(s)${atualizados ? ` e ${atualizados} recalculada(s)` : ''}`)
console.log(`backup: ${arq}`)

// confere na fonte
const conf = await s.from('itens_tabela_preco').select('id', { count: 'exact', head: true }).eq('tabela_id', idDestino).eq('quantidade_minima', 1)
console.log(`conferência: ${conf.count ?? 0} linha(s) na tabela nova (origem tinha ${novos.length})`)
if ((conf.count ?? 0) !== novos.length) console.log('⚠️ contagem diferente da origem — conferir antes de usar')

// ---------- atribuir ----------
const ATRIBUIR_IDS = args.ids ? String(args.ids).split(',').map((x) => x.trim()).filter(Boolean) : null
if (ATRIBUIR || ATRIBUIR_IDS) {
  const alvo = ATRIBUIR_IDS
    ? await tudo((a, b) => s.from('pessoas').select('id, nome, tabela_preco_id').in('id', ATRIBUIR_IDS).order('id').range(a, b))
    : await tudo((a, b) => s.from('pessoas').select('id, nome, tabela_preco_id').ilike('nome', `%${ATRIBUIR}%`).order('id').range(a, b))
  if (!alvo.length) { console.log(`nenhum cliente encontrado para atribuir`); process.exit(0) }
  if (ATRIBUIR_IDS && alvo.length !== ATRIBUIR_IDS.length) {
    console.log(`⚠️ esperava ${ATRIBUIR_IDS.length} cadastro(s) e achei ${alvo.length} — confira a lista abaixo`)
  }
  console.log(`\nCLIENTES que vão usar "${DESTINO}":`)
  for (const p of alvo) console.log(`  ${p.nome}  (${p.tabela_preco_id ?? 'sem tabela'} → ${idDestino})`)
  for (const p of alvo) {
    const { error } = await s.from('pessoas').update({ tabela_preco_id: idDestino }).eq('id', p.id)
    if (error) { console.error('erro ao atribuir', p.nome, error.message); process.exit(1) }
  }
  console.log(`atribuído a ${alvo.length} cadastro(s).`)
  const conf2 = await tudo((a, b) => s.from('pessoas').select('id, nome').eq('tabela_preco_id', idDestino).order('id').range(a, b))
  console.log(`conferência: ${conf2.length} cliente(s) apontando para a tabela "${DESTINO}"${conf2.length ? ' — ' + conf2.map((p) => p.nome).join(' · ') : ''}`)
}
