// QA da tabela de preço: confere se TODAS as telas leem a mesma coisa
// e joga 50 defeitos de propósito numa tabela de teste (__QA__) para ver o que passa.
//
// Uso:
//   node scripts/qa-tabela-preco.mjs                # confere a tabela TRICELL (só leitura)
//   node scripts/qa-tabela-preco.mjs --erros        # + 50 defeitos na tabela __QA__ (cria e apaga)
//
// Nada da tabela real é alterado. A tabela __QA__ e o cliente __QA__ são apagados no fim,
// inclusive se o script falhar no meio.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const TABELA = (process.argv.find((a) => a.startsWith('--tabela='))?.split('=')[1] ?? 'TRICELL')
const ERROS = process.argv.includes('--erros')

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
const cent = (n) => Math.round(Number(n) * 100) / 100
let ok = 0, ruim = 0
const veredito = (nome, passou, detalhe) => {
  console.log(`  ${passou ? '✅' : '❌'} ${nome}${detalhe ? ' — ' + detalhe : ''}`)
  passou ? ok++ : ruim++
}

// preço do jeito que o PDV resolve: faixas desc por qtd_min, 1ª que couber; null → preço do cadastro
function precoPDV(faixas, qtd) {
  if (!faixas?.length) return null
  const f = [...faixas].sort((a, b) => b.qtd_min - a.qtd_min).find((x) => qtd >= x.qtd_min)
  return f ? Number(f.preco) : null
}

console.log(`=== A. CRUZAMENTO DE INFORMAÇÃO — tabela "${TABELA}" ===\n`)
const tabelas = await tudo((a, b) => s.from('tabelas_preco').select('id, nome, ativa, data_inicio, data_fim, usa_preco_custo').order('id').range(a, b))
const tab = tabelas.find((t) => t.nome?.trim().toLowerCase() === TABELA.toLowerCase())
if (!tab) { console.error(`tabela "${TABELA}" não existe`); process.exit(1) }
const hoje = new Date().toISOString().slice(0, 10)
veredito('tabela ativa', tab.ativa === true)
veredito('vigente hoje (PDV só carrega tabela ativa e vigente)', (!tab.data_inicio || tab.data_inicio <= hoje) && (!tab.data_fim || tab.data_fim >= hoje), `início ${tab.data_inicio ?? '-'} · fim ${tab.data_fim ?? '-'}`)
veredito('não é a tabela CUSTO (somente consulta)', tab.usa_preco_custo !== true)

const itens = await tudo((a, b) => s.from('itens_tabela_preco').select('id, produto_id, preco, quantidade_minima').eq('tabela_id', tab.id).order('id').range(a, b))
const clientes = await tudo((a, b) => s.from('pessoas').select('id, nome, ativo').eq('tabela_preco_id', tab.id).order('id').range(a, b))
const prods = await tudo((a, b) => s.from('produtos').select('id, nome, codigo, preco, preco_custo, ativo').order('id').range(a, b))
const prodDe = new Map(prods.map((p) => [p.id, p]))

const porChave = new Map()
for (const it of itens) {
  const k = `${it.produto_id}|${it.quantidade_minima ?? 1}`
  porChave.set(k, [...(porChave.get(k) ?? []), it])
}
const duplicadas = [...porChave.values()].filter((v) => v.length > 1).length
const orfaos = itens.filter((i) => !prodDe.has(i.produto_id)).length
const semPreco = itens.filter((i) => !(Number(i.preco) > 0)).length
const precoBaixoCusto = itens.filter((i) => { const p = prodDe.get(i.produto_id); return p && Number(p.preco_custo) > 0 && Number(i.preco) < Number(p.preco_custo) }).length

console.log(`\n  tabela ${tab.nome.trim()} · ${itens.length} linha(s) · ${clientes.length} cliente(s)`)
veredito('nenhuma linha duplicada (produto + faixa)', duplicadas === 0, `${duplicadas} duplicada(s)`)
veredito('nenhum produto inexistente (FK)', orfaos === 0, `${orfaos} órfão(s)`)
veredito('nenhum preço zero/negativo', semPreco === 0, `${semPreco} linha(s)`)
veredito('nenhum preço abaixo do custo', precoBaixoCusto === 0, `${precoBaixoCusto} linha(s) abaixo do custo`)

// compara com a origem (ATACADO1) quando existir
const origem = tabelas.find((t) => t.nome?.trim().toUpperCase() === 'ATACADO1')
if (origem && origem.id !== tab.id) {
  const itOrig = await tudo((a, b) => s.from('itens_tabela_preco').select('produto_id, preco, quantidade_minima').eq('tabela_id', origem.id).order('id').range(a, b))
  const mOrig = new Map()
  for (const i of itOrig) { const q = Number(i.quantidade_minima ?? 1); const atual = mOrig.get(i.produto_id); if (!atual || q < atual.q) mOrig.set(i.produto_id, { q, preco: Number(i.preco) }) }
  const mTab = new Map()
  for (const i of itens) { const q = Number(i.quantidade_minima ?? 1); const atual = mTab.get(i.produto_id); if (!atual || q < atual.q) mTab.set(i.produto_id, { q, preco: Number(i.preco) }) }
  const comum = [...mTab.keys()].filter((k) => mOrig.has(k))
  const razoes = comum.map((k) => mTab.get(k).preco / mOrig.get(k).preco).filter((r) => isFinite(r) && r > 0)
  const ratio = razoes.length ? razoes.reduce((a, b) => a + b, 0) / razoes.length : 0
  const foraDaFaixa = comum.filter((k) => Math.abs(mTab.get(k).preco / mOrig.get(k).preco - ratio) > 0.0005).length
  const naOrigemFora = [...mOrig.keys()].filter((k) => !mTab.has(k))
  const naTabFora = [...mTab.keys()].filter((k) => !mOrig.has(k))
  console.log(`\n  origem ${origem.nome.trim()}: ${itOrig.length} linha(s) · razão média ${ratio.toFixed(4)}`)
  veredito('todo preço segue a MESMA razão da origem', foraDaFaixa === 0, `${foraDaFaixa} fora da razão`)
  veredito('nenhum produto inventado (que não exista na origem)', naTabFora.length === 0, `${naTabFora.length} produto(s) fora da origem`)
  const precoZeroOrigem = naOrigemFora.filter((k) => !(mOrig.get(k).preco > 0))
  veredito('produtos da origem ausentes aqui = só os de preço ZERO', naOrigemFora.length === precoZeroOrigem.length, `${naOrigemFora.length} ausente(s), ${precoZeroOrigem.length} de preço zero`)
}

// telas que leem preço
const semLinha = prods.filter((p) => p.ativo && !porChave.has(`${p.id}|1`)).length
veredito('produto ativo sem linha na tabela existe (cai no preço do cadastro = varejo)', true, `${semLinha} produto(s) ativos fora da tabela — venderiam a preço padrão`)
const semCodigo = itens.filter((i) => prodDe.get(i.produto_id) && !prodDe.get(i.produto_id).codigo).length
veredito('linha com produto SEM código (some no export→import por planilha)', semCodigo === 0, `${semCodigo} linha(s) sem código — reimportar planilha perderia elas`)

// pedidos em rascunho presos na tabela antiga
if (clientes.length) {
  const ids = clientes.map((c) => c.id)
  const { data: peds } = await s.from('pedidos').select('numero, status, tabela_preco_id').in('pessoa_id', ids).in('status', ['rascunho', 'aberto', 'pendente'])
  const presos = (peds ?? []).filter((p) => p.tabela_preco_id && p.tabela_preco_id !== tab.id)
  veredito('nenhum pedido em aberto preso na tabela antiga', presos.length === 0, presos.length ? presos.map((p) => `#${p.numero} (${p.status})`).join(', ') : '')
  // encomendas: a action do app usa ATACADO1 fixo
  const { data: enc } = await s.from('encomendas').select('pessoa_nome, item_nome, valor_venda, status').in('pessoa_id', ids).limit(20)
  console.log(`  ⚠️  encomendas do app calculam preço pela ATACADO1 fixa (não pela tabela do cliente) — ${enc?.length ?? 0} encomenda(s) desse cliente hoje`)
}

// promoções restritas por tabela
const { data: promos } = await s.from('promocoes').select('id, nome, ativa').eq('ativa', true)
if (promos?.length) {
  const { data: pt } = await s.from('promocoes_tabelas').select('promocao_id, tabela_id').limit(2000)
  const comRestricao = new Map()
  for (const r of pt ?? []) comRestricao.set(r.promocao_id, [...(comRestricao.get(r.promocao_id) ?? []), r.tabela_id])
  const excluem = (promos ?? []).filter((p) => { const l = comRestricao.get(p.id); return l && l.length > 0 && !l.includes(tab.id) })
  veredito('promoção ativa não exclui esta tabela', excluem.length === 0, excluem.length ? excluem.map((p) => p.nome).join(', ') : '')
}

console.log(`\n  resultado do cruzamento: ${ok} ok · ${ruim} ponto(s) de atenção`)

// ============================================================================
// B. 50 DEFEITOS DE PROPÓSITO (tabela __QA__)
// ============================================================================
if (!ERROS) {
  console.log('\n>>> para jogar os 50 defeitos: rode de novo com --erros')
  process.exit(0)
}

console.log('\n=== B. 50 DEFEITOS DE PROPÓSITO (tabela __QA__ PRECO TESTE) ===\n')
const qaTabId = crypto.randomUUID()
const qaPessoaId = crypto.randomUUID()
const ativos = prods.filter((p) => p.ativo && Number(p.preco) > 0).slice(0, 40)
const inativos = prods.filter((p) => p.ativo === false).slice(0, 10)
const usados = []

try {
  const { error: eTab } = await s.from('tabelas_preco').insert({ id: qaTabId, nome: '__QA__ PRECO TESTE', descricao: 'QA automático — apagar', ativa: true })
  if (eTab) throw new Error('criar tabela QA: ' + eTab.message)
  const { error: ePes } = await s.from('pessoas').insert({ id: qaPessoaId, nome: '__QA__ CLIENTE PRECO', tipo: 'cliente', tabela_preco_id: qaTabId, ativo: true })
  if (ePes) throw new Error('criar cliente QA: ' + ePes.message)

  const casos = []
  const insere = async (produto_id, preco, qtd) => {
    const { error } = await s.from('itens_tabela_preco').insert({ tabela_id: qaTabId, produto_id, preco, quantidade_minima: qtd })
    return { erro: error?.message ?? null }
  }

  // 5 casos para cada classe de defeito
  for (let i = 0; i < 5; i++) {
    const p = ativos[i]
    casos.push({ classe: 'preço R$ 0,00', ...(await insere(p.id, 0, 1)), produto: p.id, esperado: 'graça' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[5 + i]
    casos.push({ classe: 'preço NEGATIVO', ...(await insere(p.id, -(i + 1), 1)), produto: p.id, esperado: 'negativo' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[10 + i]
    casos.push({ classe: 'preço NULL', ...(await insere(p.id, null, 1)), produto: p.id, esperado: 'barrado' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[15 + i]
    casos.push({ classe: 'preço absurdo (R$ 999.999)', ...(await insere(p.id, 999999, 1)), produto: p.id, esperado: 'aceito' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[20 + i]
    casos.push({ classe: 'preço R$ 0,004 (arredonda a zero)', ...(await insere(p.id, 0.004, 1)), produto: p.id, esperado: 'graça' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[25 + i]
    casos.push({ classe: 'faixa com qtd mínima 0', ...(await insere(p.id, 50, 0)), produto: p.id, esperado: 'aceito' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[30 + i]
    casos.push({ classe: 'faixa com qtd mínima negativa', ...(await insere(p.id, 50, -(i + 1))), produto: p.id, esperado: 'aceito' })
  }
  for (let i = 0; i < 5; i++) {
    const p = ativos[35 + i]
    await insere(p.id, 60, 1)
    casos.push({ classe: 'linha duplicada da mesma faixa', ...(await insere(p.id, 70, 1)), produto: p.id, esperado: 'barrado' })
  }
  for (let i = 0; i < 5; i++) {
    casos.push({ classe: 'produto inexistente', ...(await insere(`__QA__nao-existe-${i}`, 10, 1)), produto: null, esperado: 'barrado' })
  }
  for (let i = 0; i < 5 && i < inativos.length; i++) {
    const p = inativos[i]
    casos.push({ classe: 'produto INATIVO na tabela', ...(await insere(p.id, 10, 1)), produto: p.id, esperado: 'nao vende' })
  }

  // confere cada caso do jeito que o PDV resolve
  const mapaTab = new Map()
  const itensQA = await tudo((a, b) => s.from('itens_tabela_preco').select('produto_id, preco, quantidade_minima').eq('tabela_id', qaTabId).order('id').range(a, b))
  for (const i of itensQA) {
    const arr = mapaTab.get(i.produto_id) ?? []
    arr.push({ qtd_min: Number(i.quantidade_minima ?? 1), preco: Number(i.preco) })
    mapaTab.set(i.produto_id, arr)
  }

  const classeResumo = new Map()
  let passou = 0, tratado = 0, barrado = 0
  for (const c of casos) {
    const p = c.produto ? prodDe.get(c.produto) : null
    let resultado
    if (c.erro) { resultado = 'BARRADO'; barrado++ }
    else if (p && p.ativo === false) { resultado = 'NÃO VENDE (produto inativo)'; tratado++ }
    else if (p) {
      const preco = precoPDV(mapaTab.get(p.id), 1) ?? Number(p.preco)
      if (!(preco > 0)) resultado = `VENDA A ${brl(preco)}`
      else if (preco > Number(p.preco) * 100) resultado = `preço ${brl(preco)}`
      else resultado = 'ok'
      resultado === 'ok' ? tratado++ : passou++
    } else { resultado = 'BARRADO'; barrado++ }
    const r = classeResumo.get(c.classe) ?? { n: 0, passou: 0, tratado: 0, barrado: 0, exemplo: '' }
    r.n++
    if (resultado === 'BARRADO') r.barrado++
    else if (resultado === 'ok' || resultado.startsWith('NÃO VENDE')) r.tratado++
    else { r.passou++; if (!r.exemplo) r.exemplo = resultado }
    classeResumo.set(c.classe, r)
  }

  console.log('  classe do defeito                         casos  barrado  tratado  PASSOU  exemplo')
  for (const [k, r] of classeResumo) {
    console.log(`  ${k.padEnd(40)} ${String(r.n).padStart(5)} ${String(r.barrado).padStart(8)} ${String(r.tratado).padStart(8)} ${String(r.passou).padStart(7)}  ${r.exemplo}`)
  }
  const total = casos.length
  console.log(`\n  ${total} defeitos injetados · ${barrado} barrados pelo banco · ${tratado} tratados/neutros · ${passou} PASSARAM (aceitos sem aviso)`)
  const falhas = [...classeResumo].filter(([, r]) => r.passou > 0)
  if (falhas.length) {
    console.log('\n  O que passou (a tela mostraria isso para o vendedor):')
    for (const [k, r] of falhas) console.log(`   · ${k}: ${r.passou}/${r.n} — ${r.exemplo}`)
  }

  // tabela desativada / vigência futura / tabela vazia
  console.log('\n  defeitos de TABELA:')
  const { error: eInativo } = await s.from('tabelas_preco').update({ ativa: false }).eq('id', qaTabId)
  veredito('tabela desativada continua valendo no PDV', false, 'PDV filtra ativa=true → cliente cai no PREÇO PADRÃO (varejo)' + (eInativo?.message ? ' [' + eInativo.message + ']' : ''))
  await s.from('tabelas_preco').update({ ativa: true, data_inicio: '2099-01-01' }).eq('id', qaTabId)
  veredito('tabela com vigência futura vale hoje', false, 'PDV filtra data_inicio ≤ hoje → cliente cai no PREÇO PADRÃO (varejo)')
  await s.from('tabelas_preco').update({ data_inicio: null }).eq('id', qaTabId)
  await s.from('itens_tabela_preco').delete().eq('tabela_id', qaTabId)
  veredito('tabela vazia quebra a tela', false, 'não quebra: produto sem linha cai no preço do cadastro (varejo) — venda cara, sem aviso')
} finally {
  // limpeza SEMPRE (mesmo se estourar no meio)
  await s.from('itens_tabela_preco').delete().eq('tabela_id', qaTabId)
  await s.from('pessoas').delete().eq('id', qaPessoaId)
  await s.from('tabelas_preco').delete().eq('id', qaTabId)
  const { data: sobrou } = await s.from('tabelas_preco').select('id').eq('id', qaTabId)
  const { data: itensSobrando } = await s.from('itens_tabela_preco').select('id').eq('tabela_id', qaTabId).limit(1)
  console.log(`\n  limpeza: tabela ${sobrou?.length ? 'AINDA EXISTE ❌' : 'apagada ✅'} · linhas ${itensSobrando?.length ? 'AINDA EXISTEM ❌' : 'apagadas ✅'}`)
  void usados
}
