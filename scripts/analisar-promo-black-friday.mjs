// RESSACA DE BLACK FRIDAY — conferência SÓ LEITURA da lista de preços do dono
// contra o cadastro de produtos.
//
// Para cada linha da lista: acha o produto (por código; sem código, por busca de
// palavras no nome), e mostra preço atual, custo, preço novo, margem e estoque.
// NÃO grava nada. Serve para decidir ANTES de mexer em preço.
//
// Uso: node scripts/analisar-promo-black-friday.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

// [codigo|null, nome, preco_novo]
const LISTA = [
  ['10837', "CABO A'GOLD TIPO C IPHONE/LIGHTNING 30W CB102", 8.5],
  [null, 'CABO AUXILIAR P2 X P2 LEHMOX LEY-16', 3.0],
  ['12450', 'CABO DE AUDIO E VIDEO KAPBOM KAP-AV-35', 3.5],
  ['12101', 'CABO HDMI KAPBOM VGA X VGA KAP-DMI-VGA 3M', 8.5],
  ['12439', 'CABO USB INOVA IPHONE/LIGHTNING SAQUINHO 3.1A 1 METRO MD-13478', 2.0],
  ['12551', 'CABO USB INOVA TIPO C 1M HBT-8802', 4.0],
  ['12552', 'CABO USB INOVA TIPO C CX COLORIDA CBO-6092', 5.0],
  ['12438', 'CABO USB INOVA TIPO C SAQUINHO 3.1A 1 METRO MD-13477', 2.0],
  ['12463', 'CABO USB INOVA V8 CBO-6157', 2.2],
  ['12109', 'CABO USB TURBO CARTELADO IPHONE/LIGHTNING 25W', 2.5],
  ['12103', 'CABO USB TURBO CARTELADO TIPO C 25W', 2.0],
  ['12452', 'CAIXA DE SOM/RADIO KAPBOM KA-8910 E', 100.0],
  ['12460', 'CAIXA DE SOM/RADIO KAPBOM KA-8002 C', 20.0],
  ['11376', 'CAMERA INTELIGENTE COM VISOR INOVA MD-12772', 100.0],
  ['12464', 'CARREGADOR COMPLETO TIPO C BASIKE IPHONE/LIGHTNING 27W MD-CAR271A', 17.0],
  ['12462', 'CARREGADOR COMPLETO USB KAPBOM IPHONE/LIGHTNING 5.1A KA-5605-5G', 7.5],
  ['02089', 'CARREGADOR COMPLETO USB TIPO C 20W CAR-2176D', 13.0],
  ['10884', 'CARREGADOR VEICULAR INOVA IPHONE/LIGHTNING 3.4A CAR-3221A', 7.5],
  ['10883', 'CARREGADOR VEICULAR INOVA TIPO C 3.4A CAR-3216C', 7.0],
  ['12440', 'COPO TERMICO 600ML WU-492', 28.0],
  ['03393', 'FONE BLUETOOTH BASIKE TWS BA-FON6694', 39.0],
  ['12435', 'FONE COM FIO INOVA IPHONE/LIGHTNING LE-FON008 (SAQUINHO)', 6.5],
  ['12436', 'FONE COM FIO INOVA TIPO C LE-FON009 (SAQUINHO)', 6.5],
  ['10622', 'FONE COM FIO P2 INOVA SAQUINHO FON-10066/MD-10066 (COM BORRACHINHA)', 2.0],
  ['12461', 'FONE COM FIO P2 KAPBOM SAQUINHO KA-716 (SEM BORRACHINHA)', 3.0],
  ['12107', 'FONE COM FIO P2 KAPBOM SAQUINHO KA-733B (COM BORRACHINHA)', 2.0],
  ['03535', 'FONE SEM FIO BLUETOOTH HEADPHONE KAPBOM KA-960', 30.0],
  ['12451', 'FONE SEM FIO BLUETOOTH HEADPHONE KAPBOM KA-980 GATINHO', 25.0],
  ['12445', 'FONE SEM FIO BLUETOOTH HEADPHONE KAPBOM KA-P9 B', 36.0],
  ['12446', 'FONE SEM FIO BLUETOOTH KAPBOM KA-916 B', 20.0],
  ['11356', 'FONE SEM FIO INOVA MD-11109/FON-11109', 30.0],
  ['11152', 'FONTE ADAPTADOR INOVA AC/DC 3.1A 9V MD-12214/IT-BLUE LE-9000 (VERSÃO FINA)', 6.5],
  ['12447', 'FONTE USB INOVA 2USB CAR-12724', 7.0],
  ['12433', 'GARRAFA TERMICA 800ML LE-WU022', 20.0],
  ['12455', 'KIT TECLADO E MOUSE COM FIO KAPBOM KA-5880', 44.0],
  ['12456', 'KIT TECLADO E MOUSE COM FIO KAPBOM KA-670', 38.0],
  [null, 'LUMINARIA/BASTÃO DE LUZ INOVA MD-13409', 20.0],
  ['744807028252', 'MICROFONE LAPELA SEM FIO BASIKE IPHONE/LIGHTNING BA-MIC00002', 55.0],
  ['12302', 'MOUSE COM FIO LEHMOX LEY-28', 10.0],
  [null, 'MOUSE SEM FIO KAPBOM KA-602', 16.0],
  ['12459', 'POWERBANK BASIKE 20000MAH B-079B', 65.0],
  ['11367', 'RADIO/CAIXA DE SOM COM RELOGIO INOVA RAD-12569', 20.0],
  ['06483', 'RELOGIO SMART WATCH BASIKE S10 ULTRA+', 59.0],
  ['12454', 'REPETIDOR WIFI KAPBOM KA-X338 G', 40.0],
  [null, "TAG RASTREADORA A'GOLD TCD-06A (SOMENTE IOS)", 55.0],
  ['11898', "TAG RASTREADORA A'GOLD TCD-06F (SOMENTE ANDROID)", 55.0],
  ['12355', 'TECLADO COM FIO KAPBOM KA-691', 30.0],
  ['12532', 'TRIPE DE MESA', 21.0],
  ['07615', 'TV BOX MXQ PRO 5G 4K', 90.0],
]

// sem acento, maiúsculo → palavras de 3+ letras (mesma ideia de lib/busca-produtos)
const norm = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
const palavras = (t) => [...new Set(norm(t).split(/[^A-Z0-9+]+/).filter((w) => w.length >= 3))]
const br = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const codes = LISTA.filter((l) => l[0]).map((l) => l[0])
const porCodigo = new Map()
for (let i = 0; i < codes.length; i += 200) {
  const { data, error } = await s.from('produtos')
    .select('id, codigo, nome, preco, preco_custo, ativo')
    .in('codigo', codes.slice(i, i + 200))
  if (error) { console.error('ERRO códigos:', error.message); process.exit(1) }
  for (const p of data ?? []) {
    if (!porCodigo.has(p.codigo)) porCodigo.set(p.codigo, [])
    porCodigo.get(p.codigo).push(p)
  }
}

// todos os produtos ativos, para casar quem não tem código
const todos = []
for (let de = 0; ; de += 1000) {
  const { data, error } = await s.from('produtos')
    .select('id, codigo, nome, preco, preco_custo, ativo')
    .eq('ativo', true).order('id').range(de, de + 999)
  if (error) { console.error('ERRO produtos:', error.message); process.exit(1) }
  todos.push(...(data ?? []))
  if ((data ?? []).length < 1000) break
}
const todosNorm = todos.map((p) => ({ p, n: norm(p.nome) }))

// estoque total por produto
const estoque = new Map()
for (let de = 0; ; de += 1000) {
  const { data } = await s.from('estoque').select('produto_id, quantidade').order('produto_id').range(de, de + 999)
  for (const e of data ?? []) estoque.set(e.produto_id, (estoque.get(e.produto_id) ?? 0) + Number(e.quantidade ?? 0))
  if ((data ?? []).length < 1000) break
}

function acha(linha) {
  const [codigo, nome] = linha
  // nome exato (sem acento) vence qualquer busca por palavra
  const exato = todosNorm.filter((x) => x.n === norm(nome))
  if (exato.length === 1) return { p: exato[0].p, como: codigo ? 'código não achado → nome exato' : 'nome exato' }
  if (exato.length > 1) return { varios: exato.map((x) => x.p), como: 'nome exato (duplicado)' }
  if (codigo) {
    const achados = porCodigo.get(codigo) ?? []
    if (achados.length === 1) return { p: achados[0], como: 'código' }
    if (achados.length > 1) return { varios: achados, como: 'código' }
  }
  const ps = palavras(nome)
  const porPalavras = todosNorm
    .map(({ p, n }) => ({ p, score: ps.filter((w) => n.includes(w)).length }))
    .filter((x) => x.score >= Math.max(2, ps.length - 2))
    .sort((a, b) => b.score - a.score)
  if (porPalavras.length === 1) return { p: porPalavras[0].p, como: 'nome' }
  if (porPalavras.length > 1) return { varios: porPalavras.map((x) => x.p), como: 'nome' }
  return { nada: true }
}

const linhas = []
for (const l of LISTA) {
  const r = acha(l)
  if (r.nada) { linhas.push({ lista: l, situacao: 'NÃO ACHADO' }); continue }
  if (r.varios) { linhas.push({ lista: l, situacao: 'AMBÍGUO', varios: r.varios, como: r.como }); continue }
  const p = r.p
  const novo = l[2]
  const custo = Number(p.preco_custo ?? 0)
  const atual = Number(p.preco ?? 0)
  linhas.push({
    lista: l, situacao: p.ativo === false ? 'INATIVO' : 'OK', p, como: r.como, novo, atual, custo,
    margemNovo: novo > 0 ? ((novo - custo) / novo) * 100 : 0,
    margemAtual: atual > 0 ? ((atual - custo) / atual) * 100 : 0,
    varPct: atual > 0 ? ((novo - atual) / atual) * 100 : null,
    qtd: estoque.get(p.id) ?? 0,
  })
}

const l2 = (n, d = 2) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })

// ── preços das TABELAS (ATACADO1/2, VAREJO, TRICELL) — o preço que o cliente vê no PDV
// quando está numa tabela ganha do preço do cadastro. Tabela é FOTOGRAFIA: não segue
// produtos.preco. Sem isso, mexer no cadastro não muda o preço de 1.771 clientes.
const { data: tabs } = await s.from('tabelas_preco').select('id, nome, usa_preco_custo').order('nome')
const idsOk = linhas.filter((x) => x.p).map((x) => x.p.id)
const precoTabela = {}
for (const t of tabs ?? []) {
  if (t.usa_preco_custo) continue
  precoTabela[t.id] = { nome: t.nome, mapa: new Map() }
  for (let i = 0; i < idsOk.length; i += 200) {
    const { data } = await s.from('itens_tabela_preco')
      .select('produto_id, preco').eq('tabela_id', t.id).eq('quantidade_minima', 1)
      .in('produto_id', idsOk.slice(i, i + 200))
    for (const it of data ?? []) precoTabela[t.id].mapa.set(it.produto_id, Number(it.preco))
  }
}
const nomesTabela = Object.keys(precoTabela)
console.log('\n=== preço de CADA tabela x preço novo da promo (PDV cobra o menor na prática) ===\n')
console.log('código'.padEnd(14) + 'produto'.padEnd(46) + 'novo'.padStart(8) + nomesTabela.map((k) => precoTabela[k].nome.slice(0, 9).padStart(10)).join('') + '  menor')
let travaTabela = 0
for (const x of linhas) {
  if (!x.p) continue
  const cols = nomesTabela.map((k) => precoTabela[k].mapa.get(x.p.id))
  const menor = Math.min(...cols.filter((v) => v != null), x.novo)
  const trava = cols.some((v) => v != null && v < x.novo - 0.001)
  if (trava) travaTabela++
  console.log(`${(x.lista[0] ?? '—').padEnd(14)}${x.p.nome.slice(0, 44).padEnd(46)}${l2(x.novo).padStart(8)}${cols.map((v) => (v == null ? '—' : l2(v)).padStart(10)).join('')}  ${l2(menor)}${trava ? '  ⚠ tabela mais barata' : ''}`)
}
console.log(`\nprodutos da lista em que ALGUMA tabela já é mais barata que o preço novo: ${travaTabela} de ${linhas.filter((x) => x.p).length}`)
console.log('(nesses, o cliente de tabela pagaria o preço da tabela — a promo não muda nada pra ele)')

console.log('\n=== CONFERÊNCIA — RESSACA BLACK FRIDAY (só leitura) ===\n')
console.log('código'.padEnd(14) + 'produto'.padEnd(52) + 'atual'.padStart(9) + 'novo'.padStart(9) + 'custo'.padStart(9) + 'marg%'.padStart(8) + 'var%'.padStart(9) + 'estoque'.padStart(9))
for (const x of linhas) {
  if (x.situacao !== 'OK') {
    const detalhe = x.varios ? ` (${x.varios.length} candidatos: ${x.varios.slice(0, 3).map((p) => p.nome).join(' | ')})` : ''
    console.log(`${(x.lista[0] ?? '—').padEnd(14)}${x.lista[1].slice(0, 50).padEnd(52)}${'—'.padStart(9)}${l2(x.lista[2]).padStart(9)}${'—'.padStart(9)}${'—'.padStart(8)}${'—'.padStart(9)}${'—'.padStart(9)}  ⚠ ${x.situacao}${detalhe}`)
    continue
  }
  const alerta = x.margemNovo < 0 ? ' ⛔ PREJUÍZO' : x.margemNovo < 15 ? ' ⚠ margem baixa' : x.varPct != null && x.varPct > 0.01 ? ' ↑ AUMENTA' : ''
  console.log(`${(x.lista[0] ?? '—').padEnd(14)}${x.p.nome.slice(0, 50).padEnd(52)}${l2(x.atual).padStart(9)}${l2(x.novo).padStart(9)}${l2(x.custo).padStart(9)}${l2(x.margemNovo, 1).padStart(8)}${(x.varPct == null ? '—' : l2(x.varPct, 1)).padStart(9)}${String(x.qtd).padStart(9)}${alerta}`)
}

const ok = linhas.filter((x) => x.situacao === 'OK')
console.log('\n--- resumo ---')
console.log('linhas na lista: ' + linhas.length)
console.log('casados:         ' + ok.length)
console.log('não achados:     ' + linhas.filter((x) => x.situacao === 'NÃO ACHADO').length)
console.log('ambíguos:        ' + linhas.filter((x) => x.situacao === 'AMBÍGUO').length)
console.log('inativos:        ' + linhas.filter((x) => x.situacao === 'INATIVO').length)
console.log('preço sobe:      ' + ok.filter((x) => x.varPct > 0.01).length + '  (queda de estoque não deveria subir preço)')
console.log('abaixo do custo: ' + ok.filter((x) => x.margemNovo < 0).length)
console.log('margem < 15%:    ' + ok.filter((x) => x.margemNovo >= 0 && x.margemNovo < 15).length)
console.log('sem estoque:     ' + ok.filter((x) => x.qtd <= 0).length)
console.log('sem custo cadastrado: ' + ok.filter((x) => !x.custo).length)
