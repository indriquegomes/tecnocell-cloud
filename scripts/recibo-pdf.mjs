// Gera PDF de um recibo/documento em texto, para imprimir.
//
// Uso: node scripts/recibo-pdf.mjs <arquivo.md|txt> <saida.pdf>
//
// O arquivo é impresso como veio (monoespaçado, A4, margem de 2 cm): recibo é
// documento, não layout. Assim o PDF é idêntico ao texto que o dono conferiu.
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const [, , entrada, saida, tamanhoFonte = '12'] = process.argv
if (!entrada || !saida) {
  console.error('uso: node scripts/recibo-pdf.mjs <arquivo.md> <saida.pdf> [pt]')
  process.exit(1)
}
if (!/^\d+(\.\d+)?$/.test(tamanhoFonte)) {
  console.error('tamanho de fonte inválido:', tamanhoFonte)
  process.exit(1)
}

const texto = await readFile(resolve(entrada), 'utf8')
const escapar = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Recibo</title>
<style>
  @page { size: A4; margin: 20mm; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { font-family: "Consolas", "Courier New", monospace; font-size: ${tamanhoFonte}pt; line-height: 1.45; color: #000; }
  pre { margin: 0; white-space: pre-wrap; word-break: break-word; }
</style></head>
<body><pre>${escapar(texto)}</pre></body></html>`

const navegador = await chromium.launch()
try {
  const pagina = await navegador.newPage()
  await pagina.setContent(html, { waitUntil: 'load' })
  const pdf = await pagina.pdf({ format: 'A4', printBackground: true, margin: { top: '20mm', right: '20mm', bottom: '20mm', left: '20mm' } })
  await writeFile(resolve(saida), pdf)
  console.log('PDF gerado:', resolve(saida))
} finally {
  await navegador.close()
}
