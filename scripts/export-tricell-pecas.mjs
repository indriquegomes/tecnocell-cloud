// Exporta peças (em aberto + devolvidas) dos 4 clientes TRICELL em .xlsx
import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { createClient } from '@supabase/supabase-js'

function loadEnv() {
  const p = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(p)) return {}
  const env = {}
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim()
  }
  return env
}

const env = loadEnv()
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)

const CLIENTS = [
  { id: '6418ce724f6ff776a03f0ac4idpessoa', nome: 'TRICELL 16 DE MARCO' },
  { id: '63d91da559a9c8297472898b', nome: 'TRICELL CURSO LOJA' },
  { id: '63d91dab59a9c82974728ac3', nome: 'TRICELL ITAIPAVA' },
  { id: '6418ce84556dfab2e1cfe1c9', nome: 'TRICELL MR - MR CELL' },
]

// periodo opcional (inclusive), fuso de Sao Paulo:
//   node scripts/export-tricell-pecas.mjs 2026-11-01 2026-11-30
const diaSeguinte = (d) => {
  const dt = new Date(d + 'T12:00:00-03:00')
  dt.setDate(dt.getDate() + 1)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const day = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
const [, , argInicio, argFim] = process.argv
const inicio = argInicio ? `${argInicio}T00:00:00-03:00` : null
const fimExcl = argFim ? `${diaSeguinte(argFim)}T00:00:00-03:00` : null

const diaSP = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}
const money = (v) => Number(v || 0).toFixed(2).replace('.', ',')

async function fetchAll(fn) {
  const out = []
  let from = 0
  const page = 1000
  while (true) {
    const { data, error } = await fn(from, from + page - 1)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
    if ((data || []).length < page) break
    from += page
  }
  return out
}

async function clienteDados(cliente) {
  // vendas concluídas do cliente (janela de data se informada)
  const vendas = await fetchAll((from, to) => {
    let q = sb.from('vendas').select('id, numero, data').eq('pessoa_id', cliente.id).eq('status', 'concluida')
    if (inicio) q = q.gte('data', inicio)
    if (fimExcl) q = q.lt('data', fimExcl)
    return q.order('data', { ascending: true }).range(from, to)
  })
  const vendaIds = vendas.map(v => v.id)

  const itens = []
  for (let i = 0; i < vendaIds.length; i += 200) {
    const chunk = vendaIds.slice(i, i + 200)
    const its = await fetchAll((from, to) =>
      sb.from('itens_venda').select('venda_id, produto_id, nome, quantidade, preco_unitario, total_item').in('venda_id', chunk).range(from, to))
    itens.push(...its)
  }

  // descricao da peca vem de produtos (itens_venda.nome vem null)
  const prodIds = [...new Set(itens.map(i => i.produto_id).filter(Boolean))]
  const prodMap = new Map()
  for (let i = 0; i < prodIds.length; i += 200) {
    const chunk = prodIds.slice(i, i + 200)
    const ps = await fetchAll((from, to) =>
      sb.from('produtos').select('id, nome, marca').in('id', chunk).range(from, to))
    for (const p of ps) prodMap.set(p.id, p)
  }

  // devoluções dessas vendas
  const devolucoes = []
  for (let i = 0; i < vendaIds.length; i += 200) {
    const chunk = vendaIds.slice(i, i + 200)
    const dvs = await fetchAll((from, to) =>
      sb.from('devolucoes').select('id, venda_id, created_at').eq('status', 'concluida').in('venda_id', chunk).range(from, to))
    devolucoes.push(...dvs)
  }
  const devIds = devolucoes.map(d => d.id)
  const devPorVenda = new Map()
  for (const d of devolucoes) {
    if (!devPorVenda.has(d.venda_id)) devPorVenda.set(d.venda_id, [])
    devPorVenda.get(d.venda_id).push(d)
  }

  const itensDev = []
  for (let i = 0; i < devIds.length; i += 200) {
    const chunk = devIds.slice(i, i + 200)
    const its = await fetchAll((from, to) =>
      sb.from('itens_devolucao').select('devolucao_id, produto_id, nome, quantidade').in('devolucao_id', chunk).range(from, to))
    itensDev.push(...its)
  }
  // mapa venda_id -> mapa produto_id -> { data, quantidade devolvida }
  const devDataPorVendaProd = new Map()
  for (const it of itensDev) {
    const dev = devolucoes.find(d => d.id === it.devolucao_id)
    if (!dev) continue
    const vid = dev.venda_id
    if (!devDataPorVendaProd.has(vid)) devDataPorVendaProd.set(vid, new Map())
    const mapa = devDataPorVendaProd.get(vid)
    const atual = mapa.get(it.produto_id) || { data: dev.created_at, qtd: 0 }
    atual.qtd += Number(it.quantidade || 0)
    if (dev.created_at < atual.data) atual.data = dev.created_at
    mapa.set(it.produto_id, atual)
  }

  // linhas: um item por linha (produto na venda)
  const linhas = []
  const vendaPorId = new Map(vendas.map(v => [v.id, v]))
  for (const it of itens) {
    const v = vendaPorId.get(it.venda_id)
    const dev = devDataPorVendaProd.get(it.venda_id)?.get(it.produto_id)
    const qtd = Number(it.quantidade || 0)
    const qtdDev = dev ? Math.min(dev.qtd, qtd) : 0
    linhas.push({
      venda: v?.numero ?? '',
      dataCompra: diaSP(v?.data),
      produto: prodMap.get(it.produto_id)?.nome || it.nome || '(sem nome)',
      quantidade: qtd,
      preco: money(it.preco_unitario),
      total: money(it.total_item),
      situacao: qtdDev >= qtd ? 'devolvida' : (qtdDev > 0 ? 'devolucao parcial' : 'em aberto'),
      dataDevolucao: dev ? diaSP(dev.data) : '',
    })
  }
  return { cliente: cliente.nome, linhas }
}

const wb = new ExcelJS.Workbook()
wb.creator = 'TecnoCell'
for (const c of CLIENTS) {
  const { linhas } = await clienteDados(c)
  linhas.sort((a, b) => a.dataCompra.localeCompare(b.dataCompra) || String(a.venda).localeCompare(String(b.venda)))
  const ws = wb.addWorksheet(c.nome.slice(0, 31))
  ws.columns = [
    { header: 'Venda', key: 'venda', width: 10 },
    { header: 'Data Compra', key: 'dataCompra', width: 12 },
    { header: 'Descricao', key: 'produto', width: 60 },
    { header: 'Qtd', key: 'quantidade', width: 6 },
    { header: 'Preco Unit.', key: 'preco', width: 12 },
    { header: 'Valor Total', key: 'total', width: 12 },
    { header: 'Situacao', key: 'situacao', width: 18 },
    { header: 'Data Devolucao', key: 'dataDevolucao', width: 14 },
  ]
  ws.getRow(1).font = { bold: true }
  for (const l of linhas) ws.addRow(l)
  ws.autoFilter = { from: 'A1', to: 'H1' }
}

const outPath = path.join(process.cwd(), 'tricell-pecas-abertas-e-devolvidas.xlsx')
await wb.xlsx.writeFile(outPath)
console.log('OK -> ' + outPath)
for (const c of CLIENTS) {
  const { linhas } = await clienteDados(c)
  console.log(c.nome + ': ' + linhas.length + ' linhas')
}
