// ESTOQUE PARADO — as 390 peças de aparelho antigo em LOTES para o dono decidir a
// solução (30/12/2026).
//
// O dono pediu a lista de um jeito que a decisão saia em lote, não peça por peça:
// cada lote reúne peças da mesma família (carcaça, câmera, botão/flex, videogame,
// miudeza), com o dinheiro envolvido, e uma proposta de solução já escrita. O dono
// responde por lote ("lote 3, queima 50 por cento") e a execução sai em bloco.
//
// Abas: 1 - Lotes (um por linha, com a proposta e uma coluna para o dono escrever a
// decisão), 2 - Peças por lote (as 390, cada uma com o número do lote e uma coluna
// Solução em branco), 3 - Como usar.
// Uso: node --env-file=.env.local scripts/arquivo/estoque-parado-lotes-30-12.mjs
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

const produtos = await fetchAll('produtos?select=id,codigo,nome,categoria,marca,ativo,servico,preco,preco_custo&order=id.asc')
const estoque = {}
for (const e of await fetchAll('estoque?select=produto_id,quantidade&order=produto_id.asc', 500)) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + n(e.quantidade)
const vendidos = new Set((await fetchAll('itens_venda?select=produto_id&order=produto_id.asc', 500)).map((x) => x.produto_id))

const ANTIGOS = /(IPHONE\s*(4|4S|5|5S|5C|6|6G|6S|7|8|SE|X)|GALAXY\s*(S[3-7]|J[1-7]|A[3-7])|GRAN\s*PRIME|S3\s*MINI|NEXUS|WIN\s*2|MOTO\s*(E[1-3]|G[1-7]|X|Z)|MOTOROLA\s*(E[1-3]|G[1-7])|PLAYSTATION\s*(2|3|4)|PS2|PS3|PS4|XBOX\s*360|IPAD\s*(2|3|4)|REDMI\s*NOTE\s*[5-8]|A3\s*2016|A5\s*2016|J[1-7]\s+[A-Z]?[0-9])/i

const pecas = []
for (const p of produtos) {
  if (!p.ativo || p.servico) continue
  const q = estoque[p.id] ?? 0
  if (q <= 0 || vendidos.has(p.id)) continue
  if (!ANTIGOS.test(String(p.nome))) continue
  pecas.push({
    id: p.id, codigo: p.codigo ?? '', nome: p.nome, categoria: (p.categoria ?? '').toUpperCase(),
    marca: (p.marca ?? '').trim() || '(sem marca)', quantidade: q,
    custo: n(p.preco_custo), varejo: n(p.preco), custoParado: n(p.preco_custo) * q, vendaParada: n(p.preco) * q,
  })
}

// classificação em família (a ordem importa: a primeira que casar ganha)
const FAMILIAS = [
  { id: 1, nome: 'Carcaças, tampas e gavetas', teste: (x) => x.categoria.includes('PARTE TRASEIRA') || /CARCA[CÇ]A|TAMPA|GAVETA/i.test(x.nome),
    proposta: 'Queima de 50% no preço de venda, ou brinde em troca de tela do mesmo aparelho' },
  { id: 2, nome: 'Câmeras e lentes', teste: (x) => /CAMERA|LENTE/i.test(x.nome),
    proposta: 'Queima de 50% no preço de venda' },
  { id: 3, nome: 'Botões, conectores e flex', teste: (x) => /BOTAO|BOT[AÃ]O|CONECTOR|FLEX|FPC|CHARGING|LEITOR/i.test(x.nome) && !/PLAYSTATION|PS[234]/i.test(x.nome),
    proposta: 'Queima de 50% e, nas de custo até R$ 2,00, virar brinde de balcão' },
  { id: 4, nome: 'Videogame (PlayStation, Xbox)', teste: (x) => /PLAYSTATION|PS[234]|XBOX|CONTROLE/i.test(x.nome) || x.categoria.includes('VIDEOGAME'),
    proposta: 'Queima de 50%; o que tiver custo até R$ 2,00 virar brinde' },
  { id: 5, nome: 'Telas, frontais e touch antigos', teste: (x) => x.categoria.includes('FRONTAL') || x.categoria.includes('TOUCH') || x.categoria.includes('LCD'),
    proposta: 'Queima de 50%' },
  { id: 6, nome: 'Miudezas (parafuso, mola, membrana, adesivo)', teste: (x) => /PARAFUSO|MOLA|MEMBRANA|ADESIVO|HASTE|ARO|ANTENA/i.test(x.nome) || x.custo <= 2,
    proposta: 'Virar brinde de balcão ou juntar num kit de conserto; se o senhor preferir, baixa de custo' },
  { id: 99, nome: 'Outros (vibracall, blindagem, placas)', teste: () => true, proposta: 'Brinde de balcão ou baixa de custo: é pouco dinheiro e peça sem saída' },
]
// alto-falante e campainha ficam num lote próprio, antes do "Outros"
FAMILIAS.splice(FAMILIAS.length - 1, 0, {
  id: 7, nome: 'Alto-falantes e campainhas', teste: (x) => /ALTO FALANTE/i.test(x.nome),
  proposta: 'Queima de 50%; nas de custo até R$ 2,00, virar brinde de balcão',
})
const lotes = new Map()
for (const x of pecas) {
  const fam = FAMILIAS.find((f) => f.teste(x))
  x.lote = fam.id
  x.loteNome = fam.nome
  const atual = lotes.get(fam.id) ?? { id: fam.id, nome: fam.nome, proposta: fam.proposta, pecas: [], unidades: 0, custoParado: 0, vendaParada: 0 }
  atual.pecas.push(x)
  atual.unidades += x.quantidade
  atual.custoParado += x.custoParado
  atual.vendaParada += x.vendaParada
  lotes.set(fam.id, atual)
}
const ordemLotes = [...lotes.values()].sort((a, b) => a.id - b.id)
for (const l of ordemLotes) l.pecas.sort((a, b) => b.custoParado - a.custoParado)

const wb = new ExcelJS.Workbook()
wb.creator = 'TecnoCell'
wb.created = new Date()

// aba 1 — lotes
const a1 = wb.addWorksheet('1 - Lotes')
a1.addRow(['Lote', 'O que é', 'Peças', 'Unidades', 'Custo parado', 'Preço de venda somado', 'Proposta de solução', 'O que o senhor decide'])
a1.getRow(1).font = { bold: true }
a1.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } }
a1.views = [{ state: 'frozen', ySplit: 1 }]
for (const l of ordemLotes) {
  const row = a1.addRow([`Lote ${l.id}`, l.nome, l.pecas.length, l.unidades, l.custoParado, l.vendaParada, l.proposta, ''])
  row.getCell(5).numFmt = '#,##0.00'
  row.getCell(6).numFmt = '#,##0.00'
  row.getCell(8).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF6D6' } }
}
const tot = a1.addRow(['', 'Total', pecas.length, pecas.reduce((s, x) => s + x.quantidade, 0), pecas.reduce((s, x) => s + x.custoParado, 0), pecas.reduce((s, x) => s + x.vendaParada, 0), '', ''])
tot.font = { bold: true }
tot.getCell(5).numFmt = '#,##0.00'
tot.getCell(6).numFmt = '#,##0.00'
a1.columns.forEach((c, i) => { c.width = [9, 34, 9, 11, 15, 18, 56, 26][i] ?? 14 })

// aba 2 — peças por lote
const a2 = wb.addWorksheet('2 - Peças por lote')
a2.addRow(['Lote', 'Ordem', 'Código', 'Produto', 'Categoria', 'Marca', 'Quantidade', 'Custo unitário', 'Custo parado', 'Preço de venda', 'Solução'])
a2.getRow(1).font = { bold: true }
a2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } }
a2.views = [{ state: 'frozen', ySplit: 1 }]
for (const l of ordemLotes) {
  l.pecas.forEach((x, i) => {
    const row = a2.addRow([`Lote ${l.id}`, i + 1, x.codigo, x.nome, x.categoria, x.marca, x.quantidade, x.custo, x.custoParado, x.varejo, ''])
    for (const c of [8, 9, 10]) row.getCell(c).numFmt = '#,##0.00'
    row.getCell(11).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF6D6' } }
  })
}
a2.columns.forEach((c, i) => { c.width = [9, 7, 12, 56, 18, 14, 11, 13, 13, 13, 26][i] ?? 14 })
a2.autoFilter = { from: 'A1', to: 'K1' }

// aba 3 — como usar
const a3 = wb.addWorksheet('3 - Como usar')
a3.getColumn(1).width = 120
const linha = (t, b) => { const r = a3.addRow([t]); if (b) r.font = { bold: true } }
linha('Estoque parado de aparelho antigo — decisão em lote (30/12/2026)', true)
a3.addRow([])
linha(`São ${pecas.length} peças, ${pecas.reduce((s, x) => s + x.quantidade, 0)} unidades e ${brl(pecas.reduce((s, x) => s + x.custoParado, 0))} de custo parado, separadas em ${ordemLotes.length} lotes por família.`)
a3.addRow([])
linha('Como decidir', true)
linha('1. Abra a aba 1 - Lotes. Cada linha é um lote, com o dinheiro parado, o preço de venda somado e uma proposta de solução já escrita.')
linha('2. Na última coluna, "O que o senhor decide", escreva a decisão do lote: queima de 50%, queima de 30%, brinde, manter, devolver ao fornecedor ou baixa de custo.')
linha('3. Me diga por lote, do jeito que for mais fácil: "lote 1 queima 50", "lote 3 brinde", "lote 6 baixa". Eu executo o lote inteiro de uma vez, com backup e o jeito de desfazer.')
linha('4. Se dentro de um lote tiver peça que o senhor quer tratar diferente, use a aba 2 - Peças por lote, que traz as peças com o número do lote na frente e uma coluna Solução em branco.')
a3.addRow([])
linha('O que cada solução quer dizer', true)
linha('  Queima de 50%  — o preço de venda passa a ser metade do preço de hoje, mantendo o custo e a escada de preço em ordem. É o caminho para girar peça antiga.')
linha('  Brinde          — a peça sai de graça junto com um serviço. Baixa do estoque sem dinheiro entrando, some do custo parado.')
linha('  Devolver ao fornecedor — sai do estoque e vira crédito ou devolução de mercadoria; precisa do fornecedor aceitando.')
linha('  Baixa de custo  — zera o custo da peça para ela parar de aparecer como dinheiro parado. Só serve se a peça já foi paga e não vai voltar.')
linha('  Manter          — fica na prateleira, sem mudança.')
a3.addRow([])
linha('Ordem dos lotes: por família de peça, sempre da mais cara para a mais barata em custo parado dentro do lote.', true)

fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/estoque-parado-lotes-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('planilha gravada:', arquivo)
for (const l of ordemLotes) {
  console.log(`\nLote ${l.id} — ${l.nome} | ${l.pecas.length} peças | ${l.unidades} un | custo parado ${brl(l.custoParado)} | venda ${brl(l.vendaParada)}`)
  console.log(`   proposta: ${l.proposta}`)
  for (const x of l.pecas.slice(0, 5)) console.log(`     ${x.codigo.padEnd(6)} ${x.nome.slice(0, 46).padEnd(46)} ${String(x.quantidade).padStart(4)} un | custo ${x.custo.toFixed(2).padStart(8)} | parado ${x.custoParado.toFixed(2).padStart(9)}`)
  if (l.pecas.length > 5) console.log(`     ... mais ${l.pecas.length - 5} peças na aba 2`)
  if (l.id === 99) for (const x of l.pecas) console.log(`     (outros) ${x.codigo.padEnd(6)} ${x.nome.slice(0, 52)} | ${x.quantidade} un | parado ${x.custoParado.toFixed(2)}`)
}
