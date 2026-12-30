// Planilha (.xlsx) das peças que sobraram na escada de preço para o dono decidir.
//
// Ordem = urgência: faixa 1 (vende no custo ou abaixo), faixa 2 (tabela 1 no custo
// ou abaixo), faixa 3 (tabela 1 acima do varejo); dentro de cada faixa, primeiro
// quem tem estoque e depois o tamanho do buraco. Uma aba por faixa + uma aba de
// resumo, para dar para trabalhar sem rolar 900 linhas.
//
// Uso: node --env-file=.env.local scripts/arquivo/escada-preco-planilha-30-12.mjs
import fs from 'node:fs'
import ExcelJS from 'exceljs'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const h = { apikey: key, Authorization: `Bearer ${key}` }
const n = (v) => Number(v ?? 0)

const fetchAll = async (base, select, ordem) => {
  let from = 0, out = []
  for (;;) {
    const r = await fetch(`${url}/rest/v1/${base}&select=${select}&order=${ordem}.asc&limit=1000&offset=${from}`, { headers: h })
    const page = await r.json()
    if (!Array.isArray(page) || !page.length) break
    out = out.concat(page)
    if (page.length < 1000) break
    from += 1000
  }
  return out
}

const pend = await fetchAll('v_escada_pendente?', 'produto_id,nome,categoria,custo,atacado1,atacado2,varejo,estoque', 'produto_id')
const ids = pend.map((p) => p.produto_id)
const cod = new Map()
for (let i = 0; i < ids.length; i += 300) {
  const r = await (await fetch(`${url}/rest/v1/produtos?select=id,codigo&id=in.(${ids.slice(i, i + 300).join(',')})`, { headers: h })).json()
  for (const x of r) cod.set(x.id, x.codigo)
}

const classificar = (p) => {
  const c = n(p.custo), a1 = n(p.atacado1), va = n(p.varejo)
  if (c > 0 && va > 0 && va <= c) return { g: 1, rot: 'Vende no custo ou abaixo', grav: c - va }
  if (c > 0 && a1 > 0 && a1 <= c) return { g: 2, rot: 'Tabela 1 no custo ou abaixo', grav: c - a1 }
  return { g: 3, rot: 'Tabela 1 acima do varejo', grav: a1 - va }
}

const itens = pend.map((p) => {
  const k = classificar(p)
  return { ...p, g: k.g, rot: k.rot, grav: k.grav, estoque: n(p.estoque) }
})
itens.sort((a, b) => a.g - b.g || (b.estoque > 0 ? 1 : 0) - (a.estoque > 0 ? 1 : 0) || b.grav - a.grav || a.nome.localeCompare(b.nome))

const COR_FAIXA = { 1: 'FFD6D6D6', 2: 'FFFFF0C2', 3: 'FFE8F1FB' }

const wb = new ExcelJS.Workbook()
wb.creator = 'TecnoCell'
wb.created = new Date()

const CAB = ['Ordem', 'Urgência', 'Código', 'Produto', 'Categoria', 'Custo', 'Tabela 1', 'Tabela 2', 'Varejo', 'Estoque', 'O que está errado', 'Anotação']
const montarAba = (nome, linhas, comOrdem) => {
  const ws = wb.addWorksheet(nome)
  ws.addRow(CAB)
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  linhas.forEach((p, i) => {
    const row = ws.addRow([
      comOrdem ?? i + 1,
      p.rot,
      cod.get(p.produto_id) ?? '',
      p.nome,
      p.categoria ?? '',
      n(p.custo),
      n(p.atacado1),
      n(p.atacado2),
      n(p.varejo),
      p.estoque,
      p.rot,
      '',
    ])
    row.getCell(6).numFmt = '#,##0.00'
    row.getCell(7).numFmt = '#,##0.00'
    row.getCell(8).numFmt = '#,##0.00'
    row.getCell(9).numFmt = '#,##0.00'
    if (p.estoque > 0) row.getCell(10).font = { bold: true }
    row.eachCell((c) => { c.alignment = { vertical: 'middle' } })
    if (p.g === 1) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_FAIXA[1] } } })
    else if (p.g === 2) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_FAIXA[2] } } })
  })
  ws.columns.forEach((c, i) => {
    const larguras = [7, 26, 15, 52, 18, 11, 11, 11, 11, 10, 26, 28]
    c.width = larguras[i] ?? 14
  })
  ws.autoFilter = { from: 'A1', to: 'L1' }
}

const faixa1 = itens.filter((p) => p.g === 1)
const faixa2 = itens.filter((p) => p.g === 2)
const faixa3 = itens.filter((p) => p.g === 3)
montarAba('1 - vende no custo', faixa1)
montarAba('2 - tabela 1 no custo', faixa2)
montarAba('3 - tabela 1 acima do varejo', faixa3)
montarAba('Tudo em ordem', itens)

const resumo = wb.addWorksheet('Resumo')
resumo.addRow(['Escada de preço — peças que sobraram para o dono decidir (30/12/2026)'])
resumo.getRow(1).font = { bold: true }
resumo.addRow([])
resumo.addRow(['Faixa', 'O que é', 'Peças', 'Com estoque', 'O que fazer'])
resumo.getRow(3).font = { bold: true }
resumo.addRow(['1', 'Vende no custo ou abaixo dele', faixa1.length, faixa1.filter((p) => p.estoque > 0).length, 'Subir o varejo acima do custo ou corrigir o custo'])
resumo.addRow(['2', 'Tabela 1 no custo ou abaixo', faixa2.length, faixa2.filter((p) => p.estoque > 0).length, 'Subir a tabela 1 acima do custo ou corrigir o custo'])
resumo.addRow(['3', 'Tabela 1 acima do varejo', faixa3.length, faixa3.filter((p) => p.estoque > 0).length, 'Baixar a tabela 1 (ou subir o varejo): escolher o lado'])
resumo.addRow([])
resumo.addRow(['Total', '', itens.length, itens.filter((p) => p.estoque > 0).length, ''])
resumo.addRow([])
resumo.addRow(['Regra da escada', 'custo < tabela 1 < tabela 2 < varejo (cada degrau acima do anterior)'])
resumo.addRow(['Como corrigir', 'No app: Estoque > Preços fora da escada. Buscar pelo código, mudar o valor e Salvar preço.'])
resumo.columns.forEach((c) => { c.width = 46 })
wb.getWorksheet('Resumo').getColumn(1).width = 12

fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/escada-preco-para-o-dono-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('planilha gravada:', arquivo)
console.log('faixa 1:', faixa1.length, '| faixa 2:', faixa2.length, '| faixa 3:', faixa3.length, '| total:', itens.length)
