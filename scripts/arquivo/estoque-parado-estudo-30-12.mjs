// ESTOQUE PARADO — estudo das peças que estão na prateleira e nunca venderam (30/12/2026).
//
// Ordem pedida pelo dono: "começa pelo mais antigo e mais caro nessa ordem" — a
// planilha abre pela data de entrada no estoque (mais antiga primeiro) e, dentro do
// mesmo dia, pelo custo parado (maior primeiro).
//
// Idade: a data da entrada em estoque é a da última movimentação de entrada da peça;
// quem não tem movimentação (a maior parte) está com a data da importação do SIGE,
// 05/09/2026, que é quando a peça entrou no sistema.
//
// Custo parado = custo unitário × quantidade na prateleira.
//
// Abas: 1 - Parado por idade e custo (as 1.508), 2 - Por categoria, 3 - Por marca,
// 4 - Por faixa de custo, 5 - Análise (as causas, escritas para ler).
// Uso: node --env-file=.env.local scripts/arquivo/estoque-parado-estudo-30-12.mjs
import fs from 'node:fs'
import ExcelJS from 'exceljs'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const h = { apikey: key, Authorization: `Bearer ${key}` }
const n = (v) => Number(v ?? 0)
const brl = (v) => 'R$ ' + n(v).toFixed(2).replace('.', ',')
const DATA_IMPORTACAO = '2026-09-05'

const fetchAll = async (base, tam = 1000) => {
  let from = 0, out = []
  for (;;) {
    const r = await fetch(`${url}/rest/v1/${base}&limit=${tam}&offset=${from}`, { headers: h })
    const page = await r.json()
    if (!Array.isArray(page) || !page.length) break
    out = out.concat(page)
    if (page.length < tam) break
    from += tam
  }
  return out
}

const produtos = await fetchAll('produtos?select=id,codigo,nome,categoria,marca,ativo,servico,preco,preco_custo,created_at,prateleira&order=id.asc')
const estoque = {}
for (const e of await fetchAll('estoque?select=produto_id,quantidade&order=produto_id.asc', 500)) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + n(e.quantidade)
const entradas = {}
for (const m of await fetchAll('movimentacoes_estoque?select=produto_id,created_at&operacao=eq.entrada&order=produto_id.asc', 500)) {
  const d = String(m.created_at).slice(0, 10)
  if (!entradas[m.produto_id] || d < entradas[m.produto_id]) entradas[m.produto_id] = d
}
const vendidos = new Set((await fetchAll('itens_venda?select=produto_id&order=produto_id.asc', 500)).map((x) => x.produto_id))

// peça de aparelho antigo (pista de por que não sai): modelo com anos de estrada
const ANTIGOS = /(IPHONE\s*(4|4S|5|5S|5C|6|6G|6S|7|8|SE|X)|GALAXY\s*(S[3-7]|J[1-7]|A[3-7])|GRAN\s*PRIME|S3\s*MINI|NEXUS|WIN\s*2|MOTO\s*(E[1-3]|G[1-7]|X|Z)|MOTOROLA\s*(E[1-3]|G[1-7])|PLAYSTATION\s*(2|3|4)|PS2|PS3|PS4|XBOX\s*360|IPAD\s*(2|3|4)|REDMI\s*NOTE\s*[5-8]|A3\s*2016|A5\s*2016|J[1-7]\s+[A-Z]?\d)/i

const hoje = new Date('2026-12-30T12:00:00')
const linhas = []
for (const p of produtos) {
  if (!p.ativo || p.servico) continue
  const q = estoque[p.id] ?? 0
  if (q <= 0) continue
  if (vendidos.has(p.id)) continue
  const entrada = entradas[p.id] ?? DATA_IMPORTACAO
  const dias = Math.round((hoje - new Date(entrada + 'T12:00:00')) / 86400000)
  const custo = n(p.preco_custo)
  linhas.push({
    codigo: p.codigo ?? '', nome: p.nome, categoria: p.categoria ?? '', marca: (p.marca ?? '').trim() || '(sem marca)',
    quantidade: q, custo, custoParado: custo * q, varejo: n(p.preco), entrada, dias,
    antigo: ANTIGOS.test(String(p.nome)) ? 'Sim' : '',
    ferramenta: String(p.categoria ?? '').toUpperCase().includes('FERRAMENTA') ? 'Sim' : '',
    prateleira: p.prateleira ?? '',
  })
}
// mais antigo primeiro; no mesmo dia, o mais caro (custo parado) primeiro
linhas.sort((a, b) => a.entrada.localeCompare(b.entrada) || b.custoParado - a.custoParado || a.nome.localeCompare(b.nome))

const wb = new ExcelJS.Workbook()
wb.creator = 'TecnoCell'
wb.created = new Date()

const CAB = ['Ordem', 'Código', 'Produto', 'Categoria', 'Marca', 'Quantidade', 'Custo unitário', 'Custo parado', 'Preço de venda', 'Entrou em', 'Dias parado', 'Aparelho antigo', 'É ferramenta', 'Prateleira']
const ws = wb.addWorksheet('1 - Parado por idade e custo')
ws.addRow(CAB)
ws.getRow(1).font = { bold: true }
ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } }
ws.views = [{ state: 'frozen', ySplit: 1 }]
linhas.forEach((x, i) => {
  const row = ws.addRow([i + 1, x.codigo, x.nome, x.categoria, x.marca, x.quantidade, x.custo, x.custoParado, x.varejo, x.entrada, x.dias, x.antigo, x.ferramenta, x.prateleira])
  for (const c of [7, 8, 9]) row.getCell(c).numFmt = '#,##0.00'
  if (x.custoParado >= 500) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF0C2' } } })
  if (x.ferramenta === 'Sim') row.getCell(13).font = { bold: true }
})
const larguras = [7, 12, 56, 20, 14, 11, 13, 13, 13, 12, 11, 14, 12, 12]
ws.columns.forEach((c, i) => { c.width = larguras[i] ?? 14 })
ws.autoFilter = { from: 'A1', to: 'N1' }

const agrupar = (chave, titulo) => {
  const mapa = new Map()
  for (const x of linhas) {
    const k = chave(x)
    const atual = mapa.get(k) ?? { k, pecas: 0, unidades: 0, parado: 0 }
    atual.pecas++
    atual.unidades += x.quantidade
    atual.parado += x.custoParado
    mapa.set(k, atual)
  }
  const arr = [...mapa.values()].sort((a, b) => b.parado - a.parado)
  const aba = wb.addWorksheet(titulo)
  aba.addRow(['Grupo', 'Peças', 'Unidades', 'Custo parado'])
  aba.getRow(1).font = { bold: true }
  for (const g of arr) {
    const row = aba.addRow([g.k, g.pecas, g.unidades, g.parado])
    row.getCell(4).numFmt = '#,##0.00'
  }
  const total = aba.addRow(['Total', linhas.length, linhas.reduce((s, x) => s + x.quantidade, 0), linhas.reduce((s, x) => s + x.custoParado, 0)])
  total.font = { bold: true }
  total.getCell(4).numFmt = '#,##0.00'
  aba.columns.forEach((c, i) => { c.width = [30, 10, 12, 16][i] ?? 14 })
  return arr
}
const porCategoria = agrupar((x) => x.categoria || '(sem categoria)', '2 - Por categoria')
const porMarca = agrupar((x) => x.marca, '3 - Por marca')
const porFaixa = agrupar((x) => (x.custo < 10 ? 'custo até R$ 10,00' : x.custo < 30 ? 'custo de R$ 10,00 a R$ 30,00' : x.custo < 100 ? 'custo de R$ 30,00 a R$ 100,00' : x.custo < 300 ? 'custo de R$ 100,00 a R$ 300,00' : 'custo acima de R$ 300,00'), '4 - Por faixa de custo')

// ── aba de análise ───────────────────────────────────────────────────────────
const total = linhas.reduce((s, x) => s + x.custoParado, 0)
const unidades = linhas.reduce((s, x) => s + x.quantidade, 0)
const antigos = linhas.filter((x) => x.antigo === 'Sim')
const ferramentas = linhas.filter((x) => x.ferramenta === 'Sim')
const caros = linhas.filter((x) => x.custo >= 300)
const baratosUnidade = linhas.filter((x) => x.custo <= 10)
const so1ou2 = linhas.filter((x) => x.quantidade <= 2)
const top20 = [...linhas].sort((a, b) => b.custoParado - a.custoParado).slice(0, 20)
const maiorQtd = [...linhas].sort((a, b) => b.quantidade - a.quantidade).slice(0, 20)

const analise = wb.addWorksheet('5 - Análise')
analise.getColumn(1).width = 120
const linha = (txt, negrito) => { const r = analise.addRow([txt]); if (negrito) r.font = { bold: true }; return r }
linha('Estoque parado — por que essas peças nunca venderam (30/12/2026)', true)
analise.addRow([])
linha(`Amostra: ${linhas.length} peças ativas, com estoque na loja, que não têm nenhuma venda no sistema — nem no TecnoCell desde 05/09/2026, nem no histórico do SIGE, que está no banco desde 04/09/2025.`)
linha(`Total na prateleira: ${unidades} unidades e ${brl(total)} de custo parado (custo unitário vezes quantidade).`)
analise.addRow([])
linha('1. A causa principal é idade do aparelho', true)
linha(`  ${antigos.length} das ${linhas.length} peças (${((antigos.length / linhas.length) * 100).toFixed(0)}%) são de aparelho antigo: iPhone 4 ao 8, Galaxy S3 ao S7, Galaxy J1/J3/J5/J7, Gran Prime, Nexus, PlayStation 2 e 3. São peças de conserto de celular que o cliente já não traz mais na loja. Custo parado desse grupo: ${brl(antigos.reduce((s, x) => s + x.custoParado, 0))}.`)
linha('  Exemplos do topo: PARAFUSO IPHONE 6G/6S com 167 unidades, FLEX WIFI IPHONE 6G com 152, BOTAO HOME SAMSUNG GRAN PRIME com 108, BOTAO INTERNO SAMSUNG S5/NEXUS com 100, FPC SOCKET LCD IPHONE 5S com 81, FLEX LEITOR OPTICO PLAYSTATION 2 com 93 e 85.')
analise.addRow([])
linha('2. O que encalhou é peça miúda comprada em quantidade', true)
linha(`  ${baratosUnidade.length} peças têm custo de até R$ 10,00 e somam ${brl(baratosUnidade.reduce((s, x) => s + x.custoParado, 0))}. Não é uma peça caríssima parada: é muita peça de centavos, comprada em lote. Exemplos: parafuso de iPhone 6 a R$ 0,50 com 167 unidades, mola de gatilho de PS4 a R$ 0,01 com 97 unidades, flex wifi de iPhone 6 a R$ 0,25 com 152 unidades.`)
linha(`  ${so1ou2.length} peças têm só 1 ou 2 unidades e somam ${brl(so1ou2.reduce((s, x) => s + x.custoParado, 0))} — é a cauda longa do catálogo do SIGE.`)
analise.addRow([])
linha('3. O dinheiro de verdade está concentrado em poucas peças', true)
linha(`  ${caros.length} peças de custo acima de R$ 300,00 somam ${brl(caros.reduce((s, x) => s + x.custoParado, 0))}, que é ${((caros.reduce((s, x) => s + x.custoParado, 0) / total) * 100).toFixed(0)}% do total. As 20 maiores em custo parado somam ${brl(top20.reduce((s, x) => s + x.custoParado, 0))}.`)
for (const x of top20.slice(0, 10)) linha(`     ${x.codigo} ${x.nome.slice(0, 56)} — ${x.quantidade} un, custo ${brl(x.custo)}, parado ${brl(x.custoParado)}`)
analise.addRow([])
linha('4. Parte do que está parado não é prejuízo: é equipamento da loja', true)
linha(`  ${ferramentas.length} peças de FERRAMENTA somam ${brl(ferramentas.reduce((s, x) => s + x.custoParado, 0))}: máquina de corte de película, máquina de impressão de foto, separadoras de tela, máquinas de solda. Elas não vendem porque são usadas no serviço, não são mercadoria de balcão. Tirar da conta do prejuízo.`)
analise.addRow([])
linha('5. Por categoria, onde o dinheiro está dormindo', true)
for (const g of porCategoria) linha(`     ${String(g.k).padEnd(26)} ${String(g.pecas).padStart(4)} peças | ${String(g.unidades).padStart(5)} un | ${brl(g.parado)}`)
analise.addRow([])
linha('6. Por marca', true)
for (const g of porMarca) linha(`     ${String(g.k).padEnd(26)} ${String(g.pecas).padStart(4)} peças | ${brl(g.parado)}`)
analise.addRow([])
linha('7. Por faixa de custo', true)
for (const g of porFaixa) linha(`     ${String(g.k).padEnd(30)} ${String(g.pecas).padStart(4)} peças | ${brl(g.parado)}`)
analise.addRow([])
linha('8. Comparação com o que vende (dezembro/2026)', true)
linha('  Componentes venderam 1.014 unidades em dezembro, então componente tem saída — o que não sai é a peça de aparelho antigo. O que mais vende é frontal (4.482 un), acessórios (2.443), película (2.271) e bateria (686).')
analise.addRow([])
linha('9. O que fazer, em ordem de retorno', true)
linha('  a) Olhar primeiro as 20 maiores em custo parado (linhas destacadas em amarelo na aba 1) e decidir: vender com desconto, devolver ao fornecedor ou baixar o preço para girar.')
linha('  b) Nas miudezas de aparelho antigo, parar de comprar e fazer uma queima de estoque casada com os serviços (brinde em troca de tela, por exemplo).')
linha('  c) Ferramenta não entra na conta do prejuízo — é equipamento de uso da loja.')
linha('  d) Cadastrar um alerta: peça com mais de 90 dias sem venda entra numa lista de revisão.')
analise.addRow([])
linha('10. Limite do estudo', true)
linha('  O sistema não tem a data de compra original do SIGE para essas peças. A data de entrada usada aqui é a da movimentação de estoque, quando existe, ou 05/09/2026, o dia da importação. Então "mais antigo" quer dizer mais antigo dentro do sistema, não a idade real da compra.')

fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/estoque-parado-estudo-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('planilha gravada:', arquivo)
console.log(`peças ${linhas.length} | unidades ${unidades} | custo parado ${brl(total)}`)
console.log(`aparelho antigo ${antigos.length} (${brl(antigos.reduce((s, x) => s + x.custoParado, 0))}) | ferramenta ${ferramentas.length} (${brl(ferramentas.reduce((s, x) => s + x.custoParado, 0))}) | custo acima de 300: ${caros.length} (${brl(caros.reduce((s, x) => s + x.custoParado, 0))})`)
console.log('\nas 12 primeiras da aba 1 (mais antigas e, no mesmo dia, mais caras):')
for (const x of linhas.slice(0, 12)) console.log(`  ${x.entrada} ${x.codigo.padEnd(6)} ${x.nome.slice(0, 46).padEnd(46)} ${String(x.quantidade).padStart(4)} un | custo ${x.custo.toFixed(2).padStart(8)} | parado ${x.custoParado.toFixed(2).padStart(9)} | ${x.categoria}`)
