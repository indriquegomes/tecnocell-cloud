// Gera um DOC (RTF, abre no Word) por loja a partir do JSON do --corte.
// Uso: node scripts/doc-corte-clientes.mjs <corte.json> <saida.rtf> [--loja=Tere|Pet]
import fs from 'node:fs'
import path from 'node:path'

const ORIGEM = process.argv[2]
const SAIDA = process.argv[3]
if (!ORIGEM || !SAIDA) { console.error('uso: node scripts/doc-corte-clientes.mjs <corte.json> <saida.rtf> [--loja=Tere|Pet]'); process.exit(1) }
const LOJA = process.argv.find((a) => a.startsWith('--loja='))?.slice('--loja='.length) ?? null
const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pct = (n) => {
  const v = Number(n ?? 0)
  return `${v.toLocaleString('pt-BR', { minimumFractionDigits: v > 0 && v < 1 ? 2 : 1, maximumFractionDigits: v > 0 && v < 1 ? 2 : 1 })}%`
}
const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const gravidade = (l) => (l.lucro < 0 ? 0 : l.atrasoDias >= 30 ? 1 : 2)
const piorPrimeiro = (a, b) => {
  if (gravidade(a) !== gravidade(b)) return gravidade(a) - gravidade(b)
  if (gravidade(a) === 0) return a.lucro - b.lucro
  if (gravidade(a) === 1) return b.dividaAtrasada - a.dividaAtrasada
  return b.devolvido - a.devolvido
}
const ROTULO = {
  0: 'PREJUIZO - cortar ou vender so a vista',
  1: 'DEVENDO FIADO VENCIDO - cobrar, nao cortar',
  2: 'DEVOLVE MUITO - renegociar a regra de troca',
}

// texto → RTF: escapa \ { } e manda acento como \uNNNN?
const rtf = (t) => String(t ?? '')
  .replace(/[\\{}]/g, (m) => '\\' + m)
  .split('')
  .map((c) => {
    const code = c.codePointAt(0)
    if (code < 128) return c
    return `\\u${code > 32767 ? code - 65536 : code}?`
  })
  .join('')

const todos = JSON.parse(fs.readFileSync(ORIGEM, 'utf8'))
const clientes = LOJA ? todos.filter((l) => semAcento(l.lojas?.[0]?.[0]).startsWith(semAcento(LOJA).slice(0, 4))) : todos
if (!clientes.length) { console.error(`nenhum cliente da loja "${LOJA}"`); process.exit(1) }

const lojas = [...new Set(clientes.map((l) => l.lojas?.[0]?.[0] ?? '(sem loja)'))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
const titulo = LOJA ? `CLIENTES PARA CORTAR OU COBRAR - ${lojas[0].toUpperCase()}` : 'CLIENTES PARA CORTAR OU COBRAR'
const preju = clientes.filter((c) => c.lucro < 0)
const corpo = []

corpo.push(`{\\pard\\qc\\b\\fs34\\cf1 ${rtf(titulo)}\\par}`)
corpo.push(`{\\pard\\qc\\fs18\\cf2 Lista tirada do sistema em ${rtf(hoje)} - historico inteiro, as duas lojas nao se misturam\\par}`)
corpo.push('\\pard\\par')
const resumo = `${clientes.length} cliente(s)  -  ${preju.length} dao prejuizo (${brl(preju.reduce((a, c) => a + c.lucro, 0))})  -  ${brl(clientes.reduce((a, c) => a + c.dividaAtrasada, 0))} de divida atrasada`
corpo.push(`{\\pard\\fs20\\b ${rtf(resumo)}\\b0\\par}`)
corpo.push('\\pard\\par')

for (const loja of lojas) {
  const arr = clientes.filter((l) => (l.lojas?.[0]?.[0] ?? '(sem loja)') === loja).sort(piorPrimeiro)
  if (lojas.length > 1) corpo.push(`{\\pard\\b\\fs26\\cf1 ${rtf(loja.toUpperCase())}\\b0\\par}`)
  let grupoAtual = -1
  arr.forEach((l, i) => {
    const g = gravidade(l)
    if (g !== grupoAtual) {
      grupoAtual = g
      corpo.push(`{\\pard\\sb120\\b\\fs20\\cf1 ${rtf(ROTULO[g])}\\b0\\par}`)
    }
    const partes = [
      `${i + 1}. ${l.nome}`,
      `${l.compras} compra(s)`,
      `comprou ${brl(l.comprou)}`,
      `lucro ${brl(l.lucro)}`,
      l.devolvido > 0 ? `devolveu ${brl(l.devolvido)} (${pct(l.devolvidoPct)})` : 'nao devolveu nada',
      l.atrasoDias > 0 ? `deve ${brl(l.dividaAtrasada)} ha ${l.atrasoDias} dias` : 'sem divida atrasada',
    ]
    corpo.push(`{\\pard\\li220\\fs20 ${rtf(partes.join('  -  '))}\\par}`)
  })
}

corpo.push('\\pard\\par')
corpo.push(`{\\pard\\fs16\\cf2 TecnoCell - analise de clientes; nao e ordem de bloqueio. Nada foi alterado no sistema.\\par}`)

const doc = `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Segoe UI;}}{\\colortbl;\\red27\\green108\\blue168;\\red107\\green114\\blue128;}\\f0\\fs20\n${corpo.join('\n')}\n}`
const destino = path.resolve(SAIDA)
fs.writeFileSync(destino, doc, 'utf8')
console.log(`DOC: ${destino} (${(fs.statSync(destino).size / 1024).toFixed(0)} KB) · ${clientes.length} cliente(s)`)
