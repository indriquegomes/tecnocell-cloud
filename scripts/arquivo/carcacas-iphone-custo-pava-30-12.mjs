// CARCAÇAS DE IPHONE — custo pela LÓGICA MATEMÁTICA (30/12/2026).
// Ordem do dono: "puxe todas ao seu devido valor de lógica matemática".
//
// O que é a lógica matemática aqui: dentro de cada nível (carcaça completa,
// carcaça/tampa vazia, retirada), o custo tem que subir com a geração do iPhone — a
// peça mais nova nunca pode custar menos que a mais velha. O jeito de achar a escada
// que muda o MENOS possível o cadastro de hoje é o PAVA (pool adjacent violators):
// percorre a fila das gerações e, toda vez que um valor cai, junta os vizinhos e
// troca o grupo pela média. É a curva monótona mais próxima dos custos atuais, no
// sentido dos mínimos quadrados.
//
// SÓ LÊ. Não grava nada. Gera a planilha e a lista no console, e confere se o custo
// novo continua abaixo da tabela 1 (senão a escada de preço quebra).
// Uso: node --env-file=.env.local scripts/arquivo/carcacas-iphone-custo-pava-30-12.mjs
import fs from 'node:fs'
import ExcelJS from 'exceljs'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const h = { apikey: key, Authorization: `Bearer ${key}` }
const n = (v) => Number(v ?? 0)
const brl = (v) => 'R$ ' + n(v).toFixed(2).replace('.', ',')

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
const vendas = {}
for (const i of await fetchAll('itens_venda?select=produto_id,quantidade&order=produto_id.asc', 500)) vendas[i.produto_id] = (vendas[i.produto_id] ?? 0) + n(i.quantidade)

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
  carcacas.push({
    id: p.id, codigo: p.codigo ?? '-', nome: p.nome, geracao: g.rot, ordem: g.idx, nivel: nivelDe(p.nome),
    custo: n(p.preco_custo), varejo: n(e.varejo ?? p.preco), atacado1: n(e.atacado1), atacado2: n(e.atacado2),
    estoque: estoque[p.id] ?? 0, vendas: vendas[p.id] ?? 0,
  })
}

// PAVA: média dos vizinhos quando a fila cai (peso = 1 por peça)
const pava = (valores) => {
  const blocos = []
  for (let i = 0; i < valores.length; i++) blocos.push({ ini: i, fim: i, soma: valores[i], n: 1 })
  const media = (b) => b.soma / b.n
  for (;;) {
    let juntou = false
    for (let i = 0; i < blocos.length - 1; i++) {
      if (media(blocos[i]) > media(blocos[i + 1]) + 1e-9) {
        blocos[i] = { ini: blocos[i].ini, fim: blocos[i + 1].fim, soma: blocos[i].soma + blocos[i + 1].soma, n: blocos[i].n + blocos[i + 1].n }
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

const niveis = [...new Set(carcacas.map((c) => c.nivel))]
for (const nivel of niveis) {
  const fila = carcacas.filter((c) => c.nivel === nivel && c.ordem >= 0).sort((a, b) => a.ordem - b.ordem || a.custo - b.custo)
  const valores = pava(fila.map((c) => c.custo))
  fila.forEach((c, i) => {
    // custo regularizado: média do bloco em que a peça caiu, arredondado no centavo
    // e nunca abaixo do custo de uma peça de geração anterior
    c.sugerido = Math.round(valores[i] * 100) / 100
  })
  for (let i = 1; i < fila.length; i++) {
    if (fila[i].sugerido < fila[i - 1].sugerido) fila[i].sugerido = fila[i - 1].sugerido
  }
  // o custo novo tem que caber na escada de preço: abaixo da tabela 1
  for (const c of fila) {
    if (c.atacado1 > 0 && c.sugerido >= c.atacado1) c.aviso = `custo novo ${brl(c.sugerido)} passaria da tabela 1 ${brl(c.atacado1)}`
  }
}
for (const c of carcacas) if (c.sugerido == null) c.aviso = (c.aviso ? c.aviso + ' | ' : '') + 'geração não reconhecida'

console.log('Custo pela lógica matemática (PAVA) — a fila das gerações só sobe:')
for (const nivel of niveis) {
  console.log(`\n== ${nivel}`)
  const fila = carcacas.filter((c) => c.nivel === nivel && c.ordem >= 0).sort((a, b) => a.ordem - b.ordem)
  for (const c of fila) {
    const muda = Math.abs((c.sugerido ?? c.custo) - c.custo) > 0.005
    console.log(`  ${c.geracao.padEnd(10)} ${String(c.codigo).padEnd(7)} ${c.nome.slice(0, 44).padEnd(44)} custo ${brl(c.custo).padStart(11)} -> ${c.sugerido == null ? ' ? ' : brl(c.sugerido).padStart(11)} ${muda ? 'MUDA' : '    '} ${c.vendas > 0 ? `| vendeu ${c.vendas} |` : ''} T1 ${brl(c.atacado1)} varejo ${brl(c.varejo)}${c.aviso ? ' | ' + c.aviso : ''}`)
  }
}
const mudam = carcacas.filter((c) => c.sugerido != null && Math.abs(c.sugerido - c.custo) > 0.005)
const avisos = carcacas.filter((c) => c.aviso)
console.log(`\nMudam de custo: ${mudam.length} de ${carcacas.length} | com aviso: ${avisos.length}`)

const wb = new ExcelJS.Workbook()
const ws = wb.addWorksheet('Custo pela logica')
ws.addRow(['Nível', 'Geração', 'Código', 'Produto', 'Estoque', 'Vendas', 'Custo atual', 'Custo pela lógica', 'Muda?', 'Tabela 1', 'Tabela 2', 'Varejo', 'Aviso'])
ws.getRow(1).font = { bold: true }
ws.views = [{ state: 'frozen', ySplit: 1 }]
for (const c of carcacas.sort((a, b) => a.nivel.localeCompare(b.nivel) || a.ordem - b.ordem)) {
  const row = ws.addRow([c.nivel, c.geracao, c.codigo, c.nome, c.estoque, c.vendas, c.custo, c.sugerido ?? '', c.sugerido != null && Math.abs(c.sugerido - c.custo) > 0.005 ? 'Sim' : '', c.atacado1, c.atacado2, c.varejo, c.aviso ?? ''])
  for (const k of [7, 8, 10, 11, 12]) row.getCell(k).numFmt = '#,##0.00'
  if (c.sugerido != null && Math.abs(c.sugerido - c.custo) > 0.005) row.eachCell((x) => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF6D6' } } })
}
;[18, 11, 9, 58, 9, 8, 12, 14, 8, 11, 11, 11, 46].forEach((w, i) => { ws.getColumn(i + 1).width = w })
ws.autoFilter = { from: 'A1', to: 'M1' }
fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/carcacas-iphone-custo-logica-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('planilha:', arquivo)
