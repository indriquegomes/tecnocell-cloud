// PDF "clientes para cortar" — recebe o JSON do `lucro-por-cliente.mjs --corte --json=`
// e monta uma folha simples, pior primeiro, separada por loja. Só lê e desenha.
//
// Uso:
//   node scripts/lucro-por-cliente.mjs --corte --json=corte.json
//   node scripts/pdf-corte-clientes.mjs corte.json docs/registros/2026-12/corte.pdf
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const ORIGEM = process.argv[2]
const SAIDA = process.argv[3] ?? 'corte-clientes.pdf'
if (!ORIGEM) { console.error('uso: node scripts/pdf-corte-clientes.mjs <corte.json> [saida.pdf] [--loja=Tere|Pet]'); process.exit(1) }

// --loja=TERE: gera a folha de UMA loja só (para imprimir separado)
const LOJA = process.argv.find((a) => a.startsWith('--loja='))?.slice('--loja='.length) ?? null
const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const todos = JSON.parse(fs.readFileSync(ORIGEM, 'utf8'))
const clientes = LOJA ? todos.filter((l) => semAcento(l.lojas?.[0]?.[0]).startsWith(semAcento(LOJA).slice(0, 4))) : todos
if (!clientes.length) { console.error(`nenhum cliente da loja "${LOJA}" em ${ORIGEM}`); process.exit(1) }
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (n) => Number(n ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
// % pequeno não pode virar "0%" — abaixo de 1% mostra duas casas
const pctTxt = (n) => {
  const v = Number(n ?? 0)
  return v > 0 && v < 1
    ? `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
    : `${num(v)}%`
}
// "pior primeiro" de verdade: prejuízo antes de dívida, dívida antes do resto
const gravidade = (l) => (l.lucro < 0 ? 0 : l.atrasoDias >= 30 ? 1 : 2)
const piorPrimeiro = (a, b) => {
  if (gravidade(a) !== gravidade(b)) return gravidade(a) - gravidade(b)
  if (gravidade(a) === 0) return a.lucro - b.lucro            // mais negativo primeiro
  if (gravidade(a) === 1) return b.dividaAtrasada - a.dividaAtrasada
  return b.devolvido - a.devolvido
}
const dia = (d) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const hoje = dia(new Date())

// loja de cada cliente = onde ele comprou mais; a outra entra como observação
const daLoja = (l) => l.lojas?.[0]?.[0] ?? '(sem loja)'
const outraLoja = (l) => {
  const [primeira, segunda] = l.lojas ?? []
  if (!segunda || !primeira?.[1]) return ''
  if (segunda[1] / primeira[1] < 0.05) return ''
  return ` · também compra em ${segunda[0]}`
}

// Teresópolis primeiro, depois as outras lojas em ordem alfabética
const PRIORIDADE = ['Teresópolis', 'Petrópolis']
const lojas = [...new Set(clientes.map(daLoja))].sort((a, b) => {
  const pa = PRIORIDADE.findIndex((p) => a.startsWith(p.slice(0, 6)))
  const pb = PRIORIDADE.findIndex((p) => b.startsWith(p.slice(0, 6)))
  if (pa !== pb) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb)
  return a.localeCompare(b, 'pt-BR')
})
const totalPreju = clientes.filter((c) => c.lucro < 0).reduce((a, c) => a + c.lucro, 0)
const totalDivida = clientes.reduce((a, c) => a + c.dividaAtrasada, 0)

const ROTULO = {
  0: 'PREJUÍZO — cortar ou vender só à vista',
  1: 'DEVENDO FIADO VENCIDO — cobrar, não cortar',
  2: 'DEVOLVE MUITO — renegociar a regra de troca',
}

// --lista: mesma informação em forma de lista corrida (para copiar/colar), em vez de tabela
const LISTA = process.argv.includes('--lista')

const linhaLista = (arr) => {
  let grupoAtual = -1
  return arr.map((l, i) => {
    const g = gravidade(l)
    let cabeca = ''
    if (g !== grupoAtual) { grupoAtual = g; cabeca = `<div class="grupoL">${ROTULO[g]}</div>` }
    const fatos = [
      `${l.compras} compra${l.compras === 1 ? '' : 's'}`,
      `comprou ${brl(l.comprou)}`,
      `lucro ${brl(l.lucro)}`,
      l.devolvido > 0 ? `devolveu ${brl(l.devolvido)} (${pctTxt(l.devolvidoPct)})` : '',
      l.atrasoDias > 0 ? `deve ${brl(l.dividaAtrasada)} há ${l.atrasoDias} dias` : '',
    ].filter(Boolean)
    return `${cabeca}<div class="lin"><span class="num">${i + 1}.</span><b>${l.nome}</b> — <span class="fatos">${fatos.join(' · ')}</span></div>`
  }).join('')
}

const tabela = (arr) => `
  <table>
    <thead><tr><th class="n">#</th><th class="cli">Cliente</th><th class="c">Compras</th><th class="r">Comprou</th><th class="r">Lucro real</th><th class="r">Devolvido</th><th class="r">Dívida atrasada</th></tr></thead>
    <tbody>
      ${arr.map((l, i) => {
        const g = gravidade(l)
        const abre = i === 0 || gravidade(arr[i - 1]) !== g
        const linhaGrupo = abre ? `<tr class="grupo"><td colspan="7">${ROTULO[g]}</td></tr>` : ''
        return `${linhaGrupo}<tr>
        <td class="n">${i + 1}</td>
        <td class="cli"><b>${l.nome}</b>${outraLoja(l) ? `<span class="obs">${outraLoja(l)}</span>` : ''}</td>
        <td class="c">${l.compras}</td>
        <td class="r">${brl(l.comprou)}</td>
        <td class="r ${l.lucro < 0 ? 'ruim' : 'bom'}">${brl(l.lucro)}</td>
        <td class="r">${l.devolvido > 0 ? `${brl(l.devolvido)}<span class="obs">${pctTxt(l.devolvidoPct)} do que comprou</span>` : '—'}</td>
        <td class="r">${l.atrasoDias > 0 ? `${brl(l.dividaAtrasada)}<span class="obs">${l.atrasoDias} dias</span>` : '—'}</td>
      </tr>`
      }).join('')}
    </tbody>
  </table>`

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm 12mm 16mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Inter, system-ui, sans-serif; color: #374151; margin: 0; font-size: 10.5px; }
  header { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #1B6CA8; padding-bottom: 10px; margin-bottom: 12px; }
  header img { height: 46px; }
  header h1 { font-size: 17px; color: #1B6CA8; margin: 0 0 2px; letter-spacing: .3px; }
  header .sub { font-size: 10px; color: #6b7280; }
  .faixa { display: flex; gap: 18px; flex-wrap: wrap; background: #F5F5F5; border-left: 4px solid #F47920; padding: 8px 10px; margin-bottom: 10px; font-size: 10.5px; }
  .faixa b { color: #1B6CA8; }
  .faixa b.ruim { color: #b91c1c; }
  .regras { font-size: 9.5px; color: #4b5563; margin: 0 0 14px; padding-left: 16px; }
  .regras li { margin-bottom: 2px; }
  h2 { font-size: 12.5px; color: #fff; background: #1B6CA8; margin: 16px 0 6px; padding: 5px 9px; border-radius: 3px; page-break-after: avoid; }
  h2 .qtd { float: right; font-weight: 400; font-size: 10px; opacity: .85; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .4px; color: #1B6CA8; border-bottom: 1.5px solid #1B6CA8; padding: 4px 6px; }
  td { padding: 4px 6px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  tbody tr:nth-child(even) { background: #fafafa; }
  tr.grupo td { background: #eef4fa; color: #1B6CA8; font-size: 8.5px; font-weight: 700; letter-spacing: .4px; padding: 3px 6px; border-bottom: 1px solid #cbd5e1; }
  tr.grupo { page-break-after: avoid; }
  .n { width: 22px; text-align: right; color: #6b7280; font-variant-numeric: tabular-nums; overflow: hidden; }
  .c { width: 50px; text-align: right; font-variant-numeric: tabular-nums; }
  .r { width: 88px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .cli { width: 28%; }
  .ruim { color: #b91c1c; font-weight: 700; }
  .bom { color: #111827; }
  .obs { display: block; font-size: 8.5px; color: #6b7280; font-weight: 400; }
  .grupoL { background: #eef4fa; color: #1B6CA8; font-size: 8.5px; font-weight: 700; letter-spacing: .4px; padding: 4px 8px; margin: 10px 0 4px; border-bottom: 1px solid #cbd5e1; page-break-after: avoid; }
  .lin { padding: 3.5px 0 3.5px 4px; border-bottom: 1px solid #f0f0f0; page-break-inside: avoid; font-size: 10.5px; }
  .lin .num { display: inline-block; width: 20px; text-align: right; color: #9ca3af; font-variant-numeric: tabular-nums; margin-right: 4px; }
  .lin .fatos { color: #4b5563; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; border-top: 1px solid #e5e7eb; padding-top: 5px; font-size: 8.5px; color: #6b7280; display: flex; justify-content: space-between; }
  footer b { color: #1B6CA8; }
</style></head><body>
  <header>
    ${fs.existsSync('public/logo-transparent.png') ? `<img src="data:image/png;base64,${fs.readFileSync('public/logo-transparent.png').toString('base64')}" alt="TecnoCell">` : ''}
    <div>
      <h1>${LOJA ? `CLIENTES PARA CORTAR OU COBRAR — ${daLoja(clientes[0]).toUpperCase()}` : 'CLIENTES PARA CORTAR OU COBRAR'}</h1>
      <div class="sub">Prejuízo primeiro, depois dívida atrasada · ${hoje}</div>
    </div>
  </header>
  <div class="faixa">
    <div><b>${clientes.length}</b> ${clientes.length === 1 ? 'cliente' : 'clientes'}</div>
    <div><b>${clientes.filter((c) => c.lucro < 0).length}</b> ${clientes.filter((c) => c.lucro < 0).length === 1 ? 'dá' : 'dão'} prejuízo · <b class="ruim">${brl(Math.abs(totalPreju))}</b></div>
    <div><b class="ruim">${brl(totalDivida)}</b> de dívida atrasada</div>
  </div>
  <ul class="regras">
    <li><b>Entra na lista</b> quem dá prejuízo real ou quem está devendo fiado vencido há 30 dias ou mais.</li>
    <li><b>Lucro real</b> = o que ele comprou − custo da peça − o que ele devolveu + a peça que voltou ao estoque.</li>
    <li><b>Devolvido</b> = valor que ele devolveu e a porcentagem sobre o quanto ele comprou.</li>
    <li><b>Dívida atrasada</b> = fiado vencido e há quantos dias está sem pagar.</li>
  </ul>
  ${lojas.map((nome) => {
    const arr = clientes.filter((l) => daLoja(l) === nome).sort(piorPrimeiro)
    if (!arr.length) return ''
    const preju = arr.filter((l) => l.lucro < 0).reduce((a, l) => a + l.lucro, 0)
    const resumo = `${arr.length} ${arr.length === 1 ? 'cliente' : 'clientes'}${preju < 0 ? ` · prejuízo ${brl(Math.abs(preju))}` : ''}`
    // com uma loja só, o título já diz a loja: não repete a faixa azul
    const cabecaSecao = LOJA && lojas.length === 1 ? '' : `<h2>${nome.toUpperCase()} <span class="qtd">${resumo}</span></h2>`
    return `${cabecaSecao}${LISTA ? linhaLista(arr) : tabela(arr)}`
  }).join('')}
  <footer>
    <div><b>TecnoCell</b> · clientes com prejuízo ou fiado vencido — análise, não é ordem de bloqueio</div>
    <div>tirado do sistema em ${hoje}</div>
  </footer>
</body></html>`

const destino = path.resolve(SAIDA)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
  await page.setContent(html, { waitUntil: 'load' })
  // trava de layout: tabela que passa da largura da folha ou célula estourando a página
  const medida = await page.evaluate(() => ({
    largura: document.body.scrollWidth,
    estouro: [...document.querySelectorAll('td, th')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim().slice(0, 40)),
    altura: document.body.scrollHeight,
  }))
  if (medida.largura > 794 || medida.estouro.length) {
    console.log(`⚠️ layout: largura ${medida.largura}px (limite 794) · células estourando: ${medida.estouro.slice(0, 8).join(' | ') || 'nenhuma'}`)
  }
  if (process.argv.includes('--html')) fs.writeFileSync(path.resolve('corte-preview.html'), html, 'utf8')
  await page.pdf({ path: destino, format: 'A4', printBackground: true, displayHeaderFooter: false,
    margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' } })
  if (process.argv.includes('--png')) await page.screenshot({ path: path.resolve('corte-preview.png'), fullPage: true })
} finally {
  await browser.close()
}
console.log(`PDF: ${destino} (${(fs.statSync(destino).size / 1024).toFixed(0)} KB) · ${clientes.length} cliente(s) em ${lojas.length} loja(s)`)
