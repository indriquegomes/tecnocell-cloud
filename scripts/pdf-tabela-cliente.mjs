// PDF de tabela de preço para mandar ao cliente (sem custo, sem margem).
// Uso:
//   node scripts/pdf-tabela-cliente.mjs --cliente=ALANCELL --filtro=FRONTAL,BATERIA
//   node scripts/pdf-tabela-cliente.mjs --tabela=ATACADO1 --filtro=FRONTAL --saida=tabela.pdf
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'

const arg = (n, d = null) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d
const CLIENTE = arg('cliente')           // trecho do nome do cliente (define a tabela dele)
const TABELA = arg('tabela', 'ATACADO1') // usada quando não vem cliente
const FILTRO = arg('filtro', 'FRONTAL,BATERIA').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
const SAIDA = arg('saida')
// prazo/pagamento que você combina com o cliente (opcional, aparece no rodapé)
const CONDICAO = arg('condicao', '')
// --simples: só nome + preço (sem código e sem contagem de itens)
const SIMPLES = process.argv.includes('--simples')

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

// 1. de quem é a tabela
const tabelas = await tudo((a, b) => s.from('tabelas_preco').select('id, nome').order('id').range(a, b))
let tab = null
let clienteNome = null
if (CLIENTE) {
  const { data: pessoas } = await s.from('pessoas').select('id, nome, tabela_preco_id').ilike('nome', `%${CLIENTE}%`)
  const alvo = (pessoas ?? [])[0]
  if (!alvo) throw new Error(`cliente "${CLIENTE}" não encontrado`)
  clienteNome = alvo.nome
  tab = tabelas.find((t) => t.id === alvo.tabela_preco_id) ?? tabelas.find((t) => t.nome?.trim().toLowerCase() === TABELA.toLowerCase())
} else {
  tab = tabelas.find((t) => t.nome?.trim().toLowerCase() === TABELA.toLowerCase())
}
if (!tab) throw new Error(`tabela "${TABELA}" não existe`)
console.log(`cliente: ${clienteNome ?? '(não informado)'} · tabela: ${tab.nome.trim()}`)

// 2. preços
const itens = await tudo((a, b) => s.from('itens_tabela_preco').select('produto_id, preco, quantidade_minima').eq('tabela_id', tab.id).order('id').range(a, b))
const precoDe = new Map()
for (const i of itens) {
  const q = Number(i.quantidade_minima ?? 1)
  const atual = precoDe.get(i.produto_id)
  if (!atual || q < atual.q) precoDe.set(i.produto_id, { q, preco: Number(i.preco) })
}
const prods = await tudo((a, b) => s.from('produtos').select('id, nome, codigo, ativo, categoria').eq('ativo', true).order('nome').range(a, b))
// produto de mentira usado para ocupar gaveta/cadastro não entra em tabela de cliente
const ehLixo = (nome) => /(^|\s)(GAVETA|BATERIA|FRONTAL)\s+LIVRE$/i.test(nome) || /CADASTRO INATIVO/i.test(nome)

// O agrupamento vem da CATEGORIA do produto (é como o sistema já classifica:
// FRONTAL 1.151, BATERIA 536). Filtrar por pedaço do nome pega "CAMERA FRONTAL"
// e "TAMPA BATERIA", que não são tela nem bateria.
const grupos = FILTRO.map((f) => {
  const daCategoria = prods.filter((p) => String(p.categoria ?? '').toUpperCase().split('|').map((x) => x.trim()).includes(f) && !ehLixo(p.nome))
  const comPreco = daCategoria.filter((p) => precoDe.has(p.id) && Number(precoDe.get(p.id).preco) > 0)
  return {
    titulo: f === 'FRONTAL' ? 'FRONTAIS (TELAS)' : f === 'BATERIA' ? 'BATERIAS' : f,
    semPreco: daCategoria.length - comPreco.length,
    itens: comPreco
      .map((p) => ({ codigo: p.codigo ?? '', nome: p.nome, preco: Number(precoDe.get(p.id).preco) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  }
})
for (const g of grupos) console.log(`  ${g.titulo}: ${g.itens.length} item(ns)${g.semPreco ? ` (${g.semPreco} sem preço nesta tabela, fora do PDF)` : ''}`)

const total = grupos.reduce((a, g) => a + g.itens.length, 0)
if (!total) throw new Error('nenhum produto encontrado com esse filtro')

// 3. HTML → PDF
const logo = fs.existsSync('public/logo-transparent.png')
  ? 'data:image/png;base64,' + fs.readFileSync('public/logo-transparent.png').toString('base64')
  : null
const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const linhas = grupos.map((g) => `
  <h2>${g.titulo}${SIMPLES ? '' : ` <span class="qtd">${g.itens.length} itens</span>`}</h2>
  <table>
    <thead><tr>${SIMPLES ? '' : '<th class="cod">Código</th>'}<th>Produto</th><th class="pr">Preço</th></tr></thead>
    <tbody>
      ${g.itens.map((i) => `<tr>${SIMPLES ? '' : `<td class="cod">${i.codigo || '—'}</td>`}<td>${i.nome}</td><td class="pr">${brl(i.preco)}</td></tr>`).join('')}
    </tbody>
  </table>`).join('')

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm 12mm 16mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Inter, system-ui, sans-serif; color: #374151; margin: 0; font-size: 10.5px; }
  header { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #1B6CA8; padding-bottom: 10px; margin-bottom: 14px; }
  header img { height: 46px; }
  header .tit { flex: 1; }
  header h1 { font-size: 17px; color: #1B6CA8; margin: 0 0 2px; letter-spacing: .3px; }
  header .sub { font-size: 10px; color: #6b7280; }
  .faixa { display: flex; gap: 18px; background: #F5F5F5; border-left: 4px solid #F47920; padding: 8px 10px; margin-bottom: 14px; font-size: 10.5px; }
  .faixa b { color: #1B6CA8; }
  h2 { font-size: 12.5px; color: #fff; background: #1B6CA8; margin: 16px 0 6px; padding: 5px 9px; border-radius: 3px; page-break-after: avoid; }
  h2 .qtd { float: right; font-weight: 400; font-size: 10px; opacity: .85; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .4px; color: #1B6CA8; border-bottom: 1.5px solid #1B6CA8; padding: 4px 6px; }
  td { padding: 3.5px 6px; border-bottom: 1px solid #e5e7eb; }
  tbody tr:nth-child(even) { background: #fafafa; }
  .cod { width: 58px; color: #6b7280; font-variant-numeric: tabular-nums; }
  .pr { width: 78px; text-align: right; font-weight: 600; color: #111827; font-variant-numeric: tabular-nums; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; border-top: 1px solid #e5e7eb; padding-top: 5px; font-size: 8.5px; color: #6b7280; display: flex; justify-content: space-between; }
  footer b { color: #1B6CA8; }
</style></head><body>
  <header>
    ${logo ? `<img src="${logo}" alt="TecnoCell">` : ''}
    <div class="tit">
      <h1>TABELA DE PREÇOS</h1>
      <div class="sub">${grupos.map((g) => g.titulo.split(' ')[0]).join(' · ')} · Peças para reposição</div>
    </div>
  </header>
  <div class="faixa">
    <div><b>Cliente:</b> ${clienteNome ?? '—'}</div>
    <div><b>Tabela:</b> ${tab.nome.trim()}</div>
    <div><b>Data:</b> ${hoje}</div>
    ${CONDICAO ? `<div><b>Condição:</b> ${CONDICAO}</div>` : ''}
  </div>
  ${linhas}
  <footer>
    <div><b>TecnoCell</b> · IGTFRANCA COMERCIO E SERVICO LTDA · CNPJ 39.682.023/0001-69</div>
    <div>Rua Dezesseis de Março, 336 — Centro · Petrópolis/RJ</div>
  </footer>
</body></html>`

const nomeArq = SAIDA ?? `tabela-${(clienteNome ?? tab.nome).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${FILTRO.join('-').toLowerCase()}-${hoje.split('/').reverse().join('-')}.pdf`
const destino = path.resolve(nomeArq)
if (arg('html')) fs.writeFileSync(arg('html'), html, 'utf8')   // conferir layout no navegador
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } }) // A4 em px @96dpi
  await page.setContent(html, { waitUntil: 'load' })
  await page.pdf({ path: destino, format: 'A4', printBackground: true, displayHeaderFooter: false,
    margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' } })
  if (arg('png')) await page.screenshot({ path: arg('png'), fullPage: false })  // prévia da 1ª página
} finally {
  await browser.close()
}
const kb = (fs.statSync(destino).size / 1024).toFixed(0)
console.log(`\nPDF: ${destino} (${kb} KB) · ${total} produto(s)`)
