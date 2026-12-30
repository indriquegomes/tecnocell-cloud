// CARCAÇAS DE IPHONE — proposta de custo regularizado, usando como base o custo das
// carcaças de MESMO NÍVEL DE QUALIDADE que VENDEM (30/12/2026).
//
// Ordem do dono: "cruza as que está no mesmo nível de qualidade e que tem saído
// normalmente pra usar o custo como base". Depois: "regularize o valor de custo, ex:
// iPhone 7 mais barato que o 8, e assim por diante até chegar no 18, lembrando que tem
// qualidade e se está completa ou vazia".
//
// Como a conta é feita:
//   1. cada carcaça ganha um nível: "carcaça completa", "carcaça/tampa (vazia)" ou
//      "retirada" (usada, veio de aparelho);
//   2. cada carcaça ganha a geração do iPhone (5, 5S, 6, 6S, 7, 7 Plus, 8, 8 Plus,
//      SE 2020, X, XR, XS, 11, 12, 13, 14 ... 18) numa fila que só sobe;
//   3. a base é o custo das carcaças do MESMO nível que têm venda. A proposta de cada
//      peça é o custo da base com a geração mais próxima (empate: média). Onde não
//      existe base do nível, a peça fica marcada para o dono decidir;
//   4. o custo proposto nunca fica abaixo do custo de uma geração anterior do mesmo
//      nível: é isso que endireita a fila (7 mais barato que 8, 8 mais barato que X...).
//
// SÓ LÊ. Não grava nada. Gera planilha e lista no console.
// Uso: node --env-file=.env.local scripts/arquivo/carcacas-iphone-custo-base-30-12.mjs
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

const produtos = await fetchAll('produtos?select=id,codigo,nome,categoria,ativo,preco,preco_custo&order=id.asc')
const estoque = {}
for (const e of await fetchAll('estoque?select=produto_id,quantidade&order=produto_id.asc', 500)) estoque[e.produto_id] = (estoque[e.produto_id] ?? 0) + n(e.quantidade)
const vendasPorProduto = {}
for (const i of await fetchAll('itens_venda?select=produto_id,quantidade&order=produto_id.asc', 500)) {
  vendasPorProduto[i.produto_id] = (vendasPorProduto[i.produto_id] ?? 0) + n(i.quantidade)
}

// geração do iPhone, em ordem crescente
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
  // "6G" e "5G" são o mesmo que 6 e 5 (o "G" é de geração, não de rede)
  const t = String(nome).toUpperCase().replace(/\b6G\b/g, '6').replace(/\b5G\b/g, '5').replace(/\s+/g, ' ')
  // casa do mais específico para o mais genérico (PRO MAX antes de PRO, PLUS antes da base)
  for (let i = GERACOES.length - 1; i >= 0; i--) {
    const [rot, pat] = GERACOES[i]
    const re = new RegExp('\\b' + pat.replace(/ /g, '\\s*') + '\\b')
    if (re.test(t) && !/PRO MAX|PRO\b|PLUS/.test(rot) ? re.test(t) : re.test(t)) {
      // precisa garantir que a versão maior não seja confundida com a base
      const maiorNoNome = /(PRO MAX|PRO|PLUS)/.exec(t.replace('IPHONE', ''))
      if (!/PRO MAX|PRO|PLUS/.test(rot) && maiorNoNome) continue
      return { rot, idx: i }
    }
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
  if (!p.ativo) continue
  if (!/CARCA[CÇ]A/i.test(p.nome) || !/IPHONE/i.test(p.nome)) continue
  const g = acharGeracao(p.nome)
  carcacas.push({
    id: p.id, codigo: p.codigo ?? '-', nome: p.nome, geracao: g.rot, ordem: g.idx,
    nivel: nivelDe(p.nome), custo: n(p.preco_custo), varejo: n(p.preco),
    estoque: estoque[p.id] ?? 0, vendas: vendasPorProduto[p.id] ?? 0,
  })
}

// base = custo das que vendem, por nível
const base = new Map()
for (const c of carcacas) {
  if (c.vendas <= 0 || c.ordem < 0) continue
  const arr = base.get(c.nivel) ?? []
  arr.push(c)
  base.set(c.nivel, arr)
}
console.log('Base de custo (carcaças de iPhone que já venderam, por nível):')
for (const [nivel, arr] of base) {
  console.log(`  ${nivel}:`)
  for (const c of arr.sort((a, b) => a.ordem - b.ordem)) console.log(`     ${c.geracao.padEnd(10)} custo ${brl(c.custo)} — ${c.nome}`)
}

// proposta: custo entrando na fila entre as peças que VENDEM do mesmo nível.
// Achei as duas âncoras mais próximas (uma geração mais velha e uma mais nova) e o
// custo da peça é a interpolação entre elas pela posição na fila das gerações. Se só
// tem âncora de um lado, usa ela. Quem vende fica com o custo de hoje (é a base).
for (const c of carcacas) {
  if (c.vendas > 0) { c.proposta = c.custo; c.motivo = 'vende — custo de hoje é a base'; continue }
  const arr = (base.get(c.nivel) ?? []).filter((b) => b.ordem >= 0)
  if (!arr.length) { c.proposta = null; c.motivo = 'sem base de custo nesse nível'; continue }
  if (c.ordem < 0) { c.proposta = null; c.motivo = 'modelo não reconhecido no nome'; continue }
  const abaixo = arr.filter((b) => b.ordem < c.ordem).sort((a, b) => b.ordem - a.ordem)
  const acima = arr.filter((b) => b.ordem > c.ordem).sort((a, b) => a.ordem - b.ordem)
  const igual = arr.filter((b) => b.ordem === c.ordem)
  if (igual.length) {
    const media = igual.reduce((s, b) => s + b.custo, 0) / igual.length
    c.proposta = Math.round(media * 100) / 100
    c.motivo = `base mesma geração: ${igual.map((b) => brl(b.custo)).join(' / ')}`
    continue
  }
  const lo = abaixo[0], hi = acima[0]
  if (lo && hi) {
    const t = (c.ordem - lo.ordem) / (hi.ordem - lo.ordem)
    const valor = lo.custo + (hi.custo - lo.custo) * t
    c.proposta = Math.round(valor * 100) / 100
    c.motivo = `entre ${lo.geracao} ${brl(lo.custo)} e ${hi.geracao} ${brl(hi.custo)}`
    continue
  }
  const ref = lo ?? hi
  c.proposta = ref.custo
  c.motivo = `base mais próxima: ${ref.geracao} ${brl(ref.custo)}`
}
// conferência da fila: quem ainda fica fora de ordem depois da proposta
for (const nivel of new Set(carcacas.map((c) => c.nivel))) {
  const fila = carcacas.filter((c) => c.nivel === nivel && c.proposta !== null && c.ordem >= 0).sort((a, b) => a.ordem - b.ordem)
  let maior = 0, maiorNome = ''
  for (const c of fila) {
    c.propostaAjustada = c.proposta
    if (c.proposta < maior - 0.005) { c.conflito = `abaixo de ${maiorNome} (${brl(maior)})` }
    if (c.proposta >= maior) { maior = c.proposta; maiorNome = `${c.geracao} ${c.codigo}` }
  }
}
console.log('\nBase de quem VENDE, na ordem da geração:')
for (const nivel of new Set(carcacas.map((c) => c.nivel))) {
  const anc = carcacas.filter((c) => c.nivel === nivel && c.vendas > 0 && c.ordem >= 0).sort((a, b) => a.ordem - b.ordem)
  if (!anc.length) { console.log(`  ${nivel}: nenhuma peça vendida, sem base`); continue }
  console.log(`  ${nivel}: ${anc.map((a) => `${a.geracao} ${brl(a.custo)}`).join(' -> ')}`)
}
console.log('\nQuem vende está fora da fila da geração (a base se contradiz):')
const conflitos = carcacas.filter((c) => c.vendas > 0 && c.ordem >= 0)
for (const nivel of new Set(conflitos.map((c) => c.nivel))) {
  const f = conflitos.filter((c) => c.nivel === nivel).sort((a, b) => a.ordem - b.ordem)
  for (let i = 1; i < f.length; i++) {
    if (f[i].custo < f[i - 1].custo - 0.005) console.log(`  ${nivel}: ${f[i].geracao} custa ${brl(f[i].custo)} e é mais novo que ${f[i - 1].geracao} que custa ${brl(f[i - 1].custo)}`)
  }
}

carcacas.sort((a, b) => a.nivel.localeCompare(b.nivel) || a.ordem - b.ordem || a.custo - b.custo)
console.log('\nProposta (custo atual -> proposto):')
for (const c of carcacas) {
  const de = c.custo, para = c.propostaAjustada ?? c.proposta
  const muda = para != null && Math.abs(para - de) > 0.005
  console.log(`  ${c.nivel.padEnd(22)} ${c.geracao.padEnd(9)} ${String(c.codigo).padEnd(6)} ${c.nome.slice(0, 40).padEnd(40)} ${brl(de).padStart(11)} -> ${para == null ? '  (sem base)  ' : brl(para).padStart(11)} ${muda ? '  MUDA' : ''} ${c.motivo ? '| ' + c.motivo : ''}${c.conflito ? ' | CONFLITO: ' + c.conflito : ''}`)
}

// planilha
const wb = new ExcelJS.Workbook()
const ws = wb.addWorksheet('Proposta de custo')
ws.addRow(['Nível', 'Geração', 'Código', 'Produto', 'Estoque', 'Vendas', 'Custo atual', 'Custo proposto', 'Muda?', 'De onde veio a base'])
ws.getRow(1).font = { bold: true }
ws.views = [{ state: 'frozen', ySplit: 1 }]
for (const c of carcacas) {
  const para = c.propostaAjustada ?? c.proposta
  const row = ws.addRow([c.nivel, c.geracao, c.codigo, c.nome, c.estoque, c.vendas, c.custo, para ?? '', para != null && Math.abs(para - c.custo) > 0.005 ? 'Sim' : '', c.motivo ?? ''])
  for (const k of [7, 8]) row.getCell(k).numFmt = '#,##0.00'
  if (para != null && Math.abs(para - c.custo) > 0.005) row.eachCell((x) => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF6D6' } } })
}
;[18, 11, 9, 58, 9, 8, 13, 14, 8, 46].forEach((w, i) => { ws.getColumn(i + 1).width = w })
ws.autoFilter = { from: 'A1', to: 'J1' }
fs.mkdirSync('docs/registros/2026-12/entrada', { recursive: true })
const arquivo = 'docs/registros/2026-12/entrada/carcacas-iphone-custo-30-12.xlsx'
await wb.xlsx.writeFile(arquivo)
console.log('\nplanilha:', arquivo)
