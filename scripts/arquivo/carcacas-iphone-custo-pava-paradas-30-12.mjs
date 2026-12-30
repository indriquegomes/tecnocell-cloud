// CARCAÇAS DE IPHONE — custo pela lógica matemática, mexendo SÓ no que está parado
// há mais de 3 meses (30/12/2026).
//
// Ordem do dono: "as que vende normal não teria que mudar o valor, somente as que está
// parada por muito tempo, tipo a mais de 3 meses".
//
// Regra:
//   · peça que vendeu nos últimos 3 meses fica com o custo de hoje — é a âncora;
//   · peça parada (última venda antes de 30/09/2026, ou que nunca vendeu) é puxada para
//     a fila das gerações: dentro de cada nível (carcaça completa, carcaça/tampa vazia,
//     retirada) o custo tem que subir com a geração do iPhone. O ajuste é o PAVA com as
//     âncoras travadas (peso enorme), que é a curva monótona mais próxima dos custos
//     de hoje em mínimos quadrados.
//
// SÓ LÊ. Não grava nada.
// Uso: node --env-file=.env.local scripts/arquivo/carcacas-iphone-custo-pava-paradas-30-12.mjs
import fs from 'node:fs'
import ExcelJS from 'exceljs'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const h = { apikey: key, Authorization: `Bearer ${key}` }
const n = (v) => Number(v ?? 0)
const brl = (v) => 'R$ ' + n(v).toFixed(2).replace('.', ',')
const HOJE = '2026-12-30'
const CORTE = '2026-09-30' // 3 meses antes: vendeu de 30/09 para cá = vende normal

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

const produtos = await fetchAll('produtos?select=id,codigo,nome,ativo,preco,preco_custo&order=id.asc')
const escada = {}
for (const e of await fetchAll('v_produto_precos_escada?select=produto_id,custo,atacado1,atacado2,varejo&order=produto_id.asc', 500)) escada[e.produto_id] = e
const estoque = {}
for (const e of await fetchAll('estoque?select=produto_id,quantidade&order=produto_id.asc', 500)) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + n(e.quantidade)

// última venda concluída de cada produto
const vendas = await fetchAll('itens_venda?select=produto_id,venda_id&order=produto_id.asc', 500)
const vendasPor = {}
for (const i of vendas) vendasPor[i.produto_id] = [...(vendasPor[i.produto_id] ?? []), i.venda_id]
const idsVenda = [...new Set(vendas.map((i) => i.venda_id))]
const dataVenda = {}
for (let i = 0; i < idsVenda.length; i += 200) {
  for (const v of await fetchAll(`vendas?select=id,data,status&id=in.(${idsVenda.slice(i, i + 200).join(',')})&order=id.asc`, 500)) dataVenda[v.id] = v
}
const ultimaVenda = {}
for (const [produto, lista] of Object.entries(vendasPor)) {
  let maior = null
  for (const vid of lista) {
    const v = dataVenda[vid]
    if (!v || v.status !== 'concluida') continue
    const d = String(v.data).slice(0, 10)
    if (!maior || d > maior) maior = d
  }
  if (maior) ultimaVenda[produto] = maior
}

const GERACOES = [
  ['5', 'IPHONE 5'], ['5S', 'IPHONE 5S'], ['6', 'IPHONE 6'], ['6S', 'IPHONE 6S'], ['6S PLUS', 'IPHONE 6S PLUS'],
  ['7', 'IPHONE 7'], ['7 PLUS', 'IPHONE 7 PLUS'], ['8', 'IPHONE 8'], ['8 PLUS', 'IPHONE 8 PLUS'],
  ['SE 2020', 'IPHONE SE'], ['X', 'IPHONE X'], ['XR', 'IPHONE XR'], ['XS', 'IPHONE XS'],
  ['11', 'IPHONE 11'], ['11 PRO', 'IPHONE 11 PRO'], ['11 PRO MAX', 'IPHONE 11 PRO MAX'],
  ['12', 'IPHONE 12'], ['12 PRO', 'IPHONE 12 PRO'], ['12 PRO MAX', 'IPHONE 12 PRO MAX'],
  ['13', 'IPHONE 13'], ['13 PRO', 'IPHONE 13 PRO'], ['13 PRO MAX', 'IPHONE 13 PRO MAX'],
  ['14', 'IPHONE 14'], ['14 PRO', 'IPHONE 14 PRO'], ['14 PRO MAX', 'IPHONE 14 PRO MAX'],
  ['15', 'IPHONE 15'], ['15 PRO', 'IPHONE 15 PRO'], ['15 PRO MAX', 'IPHONE 15 PRO MAX'],
  ['16', 'IPHONE 16'], ['16 PRO', 'IPHONE 16 PRO'], ['16 PRO MAX', 'IPHONE 16 PRO MAX'],
  ['17', 'IPHONE 17'], ['17 PRO', 'IPHONE 17 PRO'], ['17 PRO MAX', 'IPHONE 17 PRO MAX'],
  ['18', 'IPHONE 18'], ['18 PRO', 'IPHONE 18 PRO'], ['18 PRO MAX', 'IPHONE 18 PRO MAX'],
]
const acharGeracao = (nome) => {
  const t = String(nome).toUpperCase().replace(/\b6G\b/g, '6').replace(/\b5G\b/g, '5').replace(/\s+/g, ' ')
  for (let i = GERACOES.length - 1; i >= 0; i--) {
    const [rot, pat] = GERACOES[i]
    const re = new RegExp('\\b' + pat.replace(/ /g, '\\s*') + '\\b')
    if (!re.test(t)) continue
    if (!/PRO MAX|PRO|PLUS/.test(rot) && /(PRO MAX|PRO|PLUS)/.test(t.replace('IPHONE', ''))) continue
    return { rot, idx: i }
  }
  return { rot: '?', idx: -1 }
}
const nivelDe = (nome) => {
  const t = String(nome).toUpperCase()
  if (/RETIRAD/.test(t)) return 'retirada'
  if (/TAMPA/.test(t)) return 'carcaça/tampa (vazia)'
  return 'carcaça completa'
}

const carcacas = []
for (const p of produtos) {
  if (!p.ativo || !/CARCA[CÇ]A/i.test(p.nome) || !/IPHONE/i.test(p.nome)) continue
  const g = acharGeracao(p.nome)
  const e = escada[p.id] ?? {}
  const ult = ultimaVenda[p.id] ?? null
  carcacas.push({
    id: p.id, codigo: p.codigo ?? '-', nome: p.nome, geracao: g.rot, ordem: g.idx, nivel: nivelDe(p.nome),
    custo: n(p.preco_custo), varejo: n(e.varejo ?? p.preco), atacado1: n(e.atacado1), atacado2: n(e.atacado2),
    estoque: estoque[p.id] ?? 0, ultimaVenda: ult,
    vendeNormal: !!ult && ult >= CORTE,
  })
}

// PAVA com âncora travada: quem vende normal tem peso gigante e não sai do lugar
const PESO_ANCORA = 1e9
const pava = (itens) => {
  const blocos = itens.map((x, i) => ({ ini: i, fim: i, soma: x.valor * x.peso, peso: x.peso }))
  const media = (b) => b.soma / b.peso
  for (;;) {
    let juntou = false
    for (let i = 0; i < blocos.length - 1; i++) {
      if (media(blocos[i]) > media(blocos[i + 1]) + 1e-9) {
        blocos[i] = { ini: blocos[i].ini, fim: blocos[i + 1].fim, soma: blocos[i].soma + blocos[i + 1].soma, peso: blocos[i].peso + blocos[i + 1].peso }
        blocos.splice(i + 1, 1)
        juntou = true
        break
      }
    }
    if (!juntou) break
  }
  const saida = []
  for (const b of blocos) for (let i = b.ini; i <= b.fim; i++) saida[i] = media(b)
  return saida
}

for (const nivel of [...new Set(carcacas.map((c) => c.nivel))]) {
  const fila = carcacas.filter((c) => c.nivel === nivel && c.ordem >= 0).sort((a, b) => a.ordem - b.ordem || a.custo - b.custo)
  const itens = fila.map((c) => ({ valor: c.custo, peso: c.vendeNormal ? PESO_ANCORA : 1 }))
  const valores = pava(itens)
  fila.forEach((c, i) => { c.novoCusto = c.vendeNormal ? c.custo : Math.round(valores[i] * 100) / 100 })
  // trava também por cima: peça parada nunca fica acima da âncora seguinte
  for (let i = 0; i < fila.length; i++) {
    if (fila[i].vendeNormal) continue
    for (let j = i + 1; j < fila.length; j++) {
      if (fila[j].vendeNormal && fila[i].novoCusto > fila[j].custo) fila[i].novoCusto = fila[j].custo
    }
  }
  for (const c of fila) {
    if (c.novoCusto != null && c.atacado1 > 0 && c.novoCusto >= c.atacado1) c.aviso = `passaria da tabela 1 (${brl(c.atacado1)})`
  }
}
for (const c of carcacas) if (c.novoCusto == null) c.novoCusto = c.custo

console.log(`Corte: quem vendeu de ${CORTE} para cá fica com o custo de hoje. Hoje é ${HOJE}.`)
console.log('Quem vende normal (âncora, não muda):')
for (const c of carcacas.filter((x) => x.vendeNormal)) console.log(`   ${c.geracao.padEnd(9)} ${c.codigo} ${c.nome.slice(0, 44)} custo ${brl(c.custo)} — última venda ${c.ultimaVenda}`)

for (const nivel of [...new Set(carcacas.map((c) => c.nivel))]) {
  console.log(`\n== ${nivel}`)
  const fila = carcacas.filter((c) => c.nivel === nivel && c.ordem >= 0).sort((a, b) => a.ordem - b.ordem || a.custo - b.custo)
  for (const c of fila) {
    const muda = Math.abs(c.novoCusto - c.custo) > 0.005
    console.log(`  ${c.geracao.padEnd(10)} ${String(c.codigo).padEnd(7)} ${c.nome.slice(0, 44).padEnd(44)} ${brl(c.custo).padStart(11)} -> ${brl(c.novoCusto).padStart(11)} ${c.vendeNormal ? 'ANCORA ' : muda ? 'MUDA   ' : '       '} última ${c.ultimaVenda ?? 'nunca'}${c.aviso ? ' | ' + c.aviso : ''}`)
  }
}
const mudam = carcacas.filter((c) => Math.abs(c.novoCusto - c.custo) > 0.005)
console.log(`\nMudam de custo: ${mudam.length} de ${carcacas.length}`)

const wb = new ExcelJS.Workbook()
const ws = wb.addWorksheet('Custo das paradas')
ws.addRow(['Nível', 'Geração', 'Código', 'Produto', 'Estoque', 'Última venda', 'Vende normal?', 'Custo atual', 'Custo novo', 'Muda?', 'Tabela 1', 'Varejo', 'Aviso'])
ws.getRow(1).font = { bold: true }
ws.views = [{ state: 'frozen', ySplit: 1 }]
for (const c of carcacas.sort((a, b) => a.nivel.localeCompare(b.nivel) || a.ordem - b.ordem)) {
  const row = ws.addRow([c.nivel, c.geracao, c.codigo, c.nome, c.estoque, c.ultimaVenda ?? 'nunca', c.vendeNormal ? 'Sim' : 'Não', c.custo, c.novoCusto, Math.abs(c.novoCusto - c.custo) > 0.005 ? 'Sim' : '', c.atacado1, c.varejo, c.aviso ?? ''])
  for (const k of [8, 9, 11, 12]) row.getCell(k).numFmt = '#,##0.00'
  if (Math.abs(c.novoCusto - c.custo) > 0.005) row.eachCell((x) => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF6D6' } } })
}
;[18, 11, 9, 58, 9, 12, 12, 12, 12, 8, 11, 11, 40].forEach((w, i) => { ws.getColumn(i + 1).width = w })
ws.autoFilter = { from: 'A1', to: 'M1' }
fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/carcacas-iphone-custo-paradas-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('planilha:', arquivo)
