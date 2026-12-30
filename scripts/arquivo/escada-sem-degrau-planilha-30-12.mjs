// Planilha (.xlsx) das peças com DEGRAU ZERADO na escada de preço (30/12/2026):
// as que estão com a tabela 1 igual à tabela 2 e as que estão com a tabela 2 igual
// ao varejo. A régua não acusa degrau igual (só acusa degrau invertido), então
// essas peças nunca apareceram na lista de preços fora da escada e vieram do SIGE
// com o preço copiado para as tabelas.
//
// Ordem: de cima pra baixo pelo valor da tabela 1 (as mais caras primeiro).
// Uso: node --env-file=.env.local scripts/arquivo/escada-sem-degrau-planilha-30-12.mjs
import fs from 'node:fs'
import ExcelJS from 'exceljs'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const h = { apikey: key, Authorization: `Bearer ${key}` }
const n = (v) => Number(v ?? 0)

const fetchAll = async (base) => {
  let from = 0, out = []
  for (;;) {
    const r = await fetch(`${url}/rest/v1/${base}&limit=1000&offset=${from}`, { headers: h })
    const page = await r.json()
    if (!Array.isArray(page) || !page.length) break
    out = out.concat(page)
    if (page.length < 1000) break
    from += 1000
  }
  return out
}

const produtos = await fetchAll('produtos?select=id,nome,categoria,ativo,servico,promocao_top20,codigo&order=id.asc')
const escada = await fetchAll('v_produto_precos_escada?select=produto_id,custo,atacado1,atacado2,varejo&order=produto_id.asc')
const estoque = {}
for (const e of await fetchAll('estoque?select=produto_id,quantidade&order=produto_id.asc')) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + n(e.quantidade)
const esc = Object.fromEntries(escada.map((e) => [e.produto_id, e]))
const eq = (a, b) => a > 0 && b > 0 && Math.abs(a - b) < 0.005

const linhas = []
for (const p of produtos) {
  if (!p.ativo || p.servico) continue
  const e = esc[p.id]
  if (!e) continue
  const custo = n(e.custo), a1 = n(e.atacado1), a2 = n(e.atacado2), v = n(e.varejo)
  const semDegrauAtacado = eq(a1, a2)
  const semDegrauVarejo = eq(a2, v)
  if (!semDegrauAtacado && !semDegrauVarejo) continue
  linhas.push({
    codigo: p.codigo ?? '', nome: p.nome, categoria: p.categoria ?? '', custo, a1, a2, v,
    estoque: estoque[p.id] ?? 0, top20: p.promocao_top20 === true,
    semDegrauAtacado, semDegrauVarejo, tresIguais: semDegrauAtacado && semDegrauVarejo,
    diferenca: a2 - a1,
  })
}
linhas.sort((a, b) => b.a1 - a.a1 || a.nome.localeCompare(b.nome))

const wb = new ExcelJS.Workbook()
wb.creator = 'TecnoCell'
wb.created = new Date()

const CAB = ['Ordem', 'Código', 'Produto', 'Categoria', 'Custo', 'Tabela 1', 'Tabela 2', 'Varejo', 'Tabela 2 menos Tabela 1', 'Estoque', 'TOP 20', 'O que está igual']
const montarAba = (nome, lista) => {
  const ws = wb.addWorksheet(nome)
  ws.addRow(CAB)
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  lista.forEach((x, i) => {
    const igual = x.tresIguais ? 'Os três no mesmo valor' : x.semDegrauAtacado ? 'Tabela 1 = Tabela 2' : 'Tabela 2 = Varejo'
    const row = ws.addRow([i + 1, x.codigo, x.nome, x.categoria, x.custo, x.a1, x.a2, x.v, x.diferenca, x.estoque, x.top20 ? 'Sim' : '', igual])
    for (const c of [5, 6, 7, 8, 9]) row.getCell(c).numFmt = '#,##0.00'
    if (x.estoque > 0) row.getCell(10).font = { bold: true }
    if (x.tresIguais) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF0C2' } } })
  })
  const larguras = [7, 13, 58, 18, 11, 11, 11, 11, 12, 10, 9, 22]
  ws.columns.forEach((c, i) => { c.width = larguras[i] ?? 14 })
  ws.autoFilter = { from: 'A1', to: 'L1' }
}

const CATS_DO_GRUPO = ['FRONTAL', 'BATERIA', 'TOUCH', 'LCD']
const ehDoGrupo = (x) => CATS_DO_GRUPO.includes(String(x.categoria).toUpperCase()) || String(x.nome).toUpperCase().includes('CONECTOR')
const iguaisAtacado = linhas.filter((x) => x.semDegrauAtacado)
const iguaisVarejo = linhas.filter((x) => x.semDegrauVarejo)
const tresIguais = linhas.filter((x) => x.tresIguais)
const doGrupo = linhas.filter(ehDoGrupo)
montarAba('1 - Tabela 1 = Tabela 2', iguaisAtacado)
montarAba('2 - Tabela 2 = Varejo', iguaisVarejo)
montarAba('3 - Telas frontais baterias', doGrupo)
montarAba('Tudo junto', linhas)

const resumo = wb.addWorksheet('Resumo')
resumo.addRow(['Peças com degrau zerado na escada de preço (30/12/2026)'])
resumo.getRow(1).font = { bold: true }
resumo.addRow([])
resumo.addRow(['O que é', 'Peças', 'Com estoque'])
resumo.getRow(3).font = { bold: true }
resumo.addRow(['Tabela 1 igual à tabela 2 (sem degrau de atacado)', iguaisAtacado.length, iguaisAtacado.filter((x) => x.estoque > 0).length])
resumo.addRow(['Tabela 2 igual ao varejo (loja e balcão no mesmo preço)', iguaisVarejo.length, iguaisVarejo.filter((x) => x.estoque > 0).length])
resumo.addRow(['Os três no mesmo valor', tresIguais.length, tresIguais.filter((x) => x.estoque > 0).length])
resumo.addRow(['Só telas, frontais, baterias e conectores (aba 3)', doGrupo.length, doGrupo.filter((x) => x.estoque > 0).length])
resumo.addRow([])
resumo.addRow(['De onde veio', 'Importação do SIGE em setembro/2026: o mesmo preço foi copiado para as três tabelas'])
resumo.addRow(['Por que não apareceu antes', 'A régua da escada acusa tabela 2 ABAIXO da tabela 1; quando os valores são iguais ela não acusa'])
resumo.addRow(['Ordem da planilha', 'De cima pra baixo pelo valor da tabela 1 (as mais caras primeiro)'])
resumo.columns.forEach((c) => { c.width = 62 })
wb.getWorksheet('Resumo').getColumn(2).width = 14

fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/escada-degrau-zerado-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('planilha gravada:', arquivo)
console.log(`tabela 1 = tabela 2: ${iguaisAtacado.length} | tabela 2 = varejo: ${iguaisVarejo.length} | os três iguais: ${tresIguais.length}`)
console.log(`\nsó telas, frontais, baterias e conectores: ${doGrupo.length} (de cima pra baixo pela tabela 1)`)
for (const x of doGrupo) {
  console.log(`  ${String(doGrupo.indexOf(x) + 1).padStart(2)}. ${x.codigo.padEnd(6)} ${x.nome.slice(0, 54).padEnd(54)} ${x.categoria.slice(0, 9).padEnd(9)} custo ${x.custo.toFixed(2).padStart(8)} | T1=T2 ${x.a1.toFixed(2).padStart(8)} | varejo ${x.v.toFixed(2).padStart(8)} | est ${x.estoque}${x.top20 ? ' | TOP20' : ''}`)
}
