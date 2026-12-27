// AVISO de encerramento da relação comercial — PDF no modelo aprovado (2 páginas).
// Modelo de referência: docs/registros/2026-12/aviso-alma-tech-corrigido.pdf
// e o texto em docs/registros/2026-12/aviso-alma-tech.txt.
// Só muda o que é do cliente: nome, data, cidade e os dados do saldo vencido.
//
// Uso:
//   node scripts/aviso-encerramento.mjs --cliente="JOSE MIGUEL MAGALHAES"
//   node scripts/aviso-encerramento.mjs --cliente="ALMA TECH ACESSÓRIOS" --data=16/12/2026 --saida=aviso.pdf
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'

const arg = (n, d = null) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d
const CLIENTE = arg('cliente')
if (!CLIENTE) { console.error('uso: node scripts/aviso-encerramento.mjs --cliente="NOME DO CLIENTE" [--data=DD/MM/AAAA] [--saida=arquivo.pdf]'); process.exit(1) }

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const diaBR = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
const hoje = new Date(Date.now() - 3 * 3600 * 1000) // São Paulo
const dataLonga = (d) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'long', year: 'numeric' })
// --data aceita "DD/MM/AAAA" ou texto já por extenso ("21 de dezembro de 2026")
const DATA = arg('data')
  ? (/^\d{2}\/\d{2}\/\d{4}$/.test(arg('data')) ? dataLonga(new Date(`${arg('data').split('/').reverse().join('-')}T12:00:00-03:00`)) : arg('data'))
  : dataLonga(hoje)

// ---------- dados do cliente ----------
const { data: pessoas } = await s.from('pessoas').select('id, nome, pessoa_fisica, cpf_cnpj, telefone, celular, email, endereco, numero, complemento, bairro, cidade, estado, cep, nome_fantasia').ilike('nome', `%${CLIENTE}%`)
const alvo = (pessoas ?? [])[0]
if (!alvo) { console.error(`cliente "${CLIENTE}" não encontrado`); process.exit(1) }
const nome = alvo.nome
const fmtDoc = (d) => {
  const t = String(d ?? '').replace(/\D/g, '')
  if (t.length === 11) return `${t.slice(0, 3)}.${t.slice(3, 6)}.${t.slice(6, 9)}-${t.slice(9)}`
  if (t.length === 14) return `${t.slice(0, 2)}.${t.slice(2, 5)}.${t.slice(5, 8)}/${t.slice(8, 12)}-${t.slice(12)}`
  return String(d ?? '').trim()
}
const fmtFone = (f) => {
  const t = String(f ?? '').replace(/\D/g, '')
  if (t.length === 11) return `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`
  if (t.length === 10) return `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`
  return String(f ?? '').trim()
}
const docLabel = alvo.pessoa_fisica ? 'CPF' : 'CNPJ'
const docCliente = fmtDoc(alvo.cpf_cnpj)
const foneCliente = fmtFone(alvo.celular || alvo.telefone)
const endCliente = (alvo.endereco || alvo.cidade)
  ? [alvo.endereco, alvo.numero, alvo.complemento, alvo.bairro, alvo.cidade, alvo.estado, alvo.cep].filter(Boolean).join(', ')
  : ''
// linha que só aparece quando o dado existe — nada de "[preencher]" no documento
const linha = (rot, valor) => (valor ? `${rot}: ${valor}<br>` : '')

const { data: pend } = await s.from('lancamentos').select('descricao, valor, valor_pago, data_vencimento, data_pagamento, historico_pagamentos')
  .eq('pessoa_id', alvo.id).eq('tipo', 'receber').eq('status', 'pendente').order('data_vencimento')
const { data: pagas } = await s.from('lancamentos').select('data_pagamento, valor_pago')
  .eq('pessoa_id', alvo.id).eq('tipo', 'receber').eq('status', 'pago').order('data_pagamento', { ascending: false }).limit(1)
const { data: vendas } = await s.from('vendas').select('deposito_id').eq('pessoa_id', alvo.id).eq('status', 'concluida').order('created_at', { ascending: false }).limit(1)

const depositos = await s.from('depositos').select('id, nome, loja_id').in('id', (vendas ?? []).map((v) => v.deposito_id))
const lojas = await s.from('lojas').select('id, nome')
const lojaNome = lojas.data?.find((l) => l.id === depositos.data?.[0]?.loja_id)?.nome ?? 'Teresópolis'
const cidade = lojaNome.replace('ó', 'ó')

const pendentes = pend ?? []
const saldo = pendentes.reduce((a, l) => a + Number(l.valor ?? 0) - Number(l.valor_pago ?? 0), 0)
const primeiro = pendentes[0]
const numeroVenda = (primeiro?.descricao ?? '').match(/#(\d+)/)?.[1] ?? '—'
const vencimento = diaBR(primeiro?.data_vencimento)
const valorOriginal = pendentes.reduce((a, l) => a + Number(l.valor ?? 0), 0)
const pagoNasPend = pendentes.reduce((a, l) => a + Number(l.valor_pago ?? 0), 0)
const ultimo = (pagas ?? [])[0]

let textoSaldo
if (pendentes.length === 0) {
  textoSaldo = null
} else if (pendentes.length === 1) {
  textoSaldo = pagoNasPend > 0.005
    ? `consta em nosso cadastro saldo vencido de ${brl(saldo)}, referente à venda a prazo nº ${numeroVenda}, com vencimento em ${vencimento} (valor original de ${brl(valorOriginal)}, dos quais já foram pagos ${brl(pagoNasPend)}${ultimo?.data_pagamento ? `, sendo o último pagamento de ${brl(ultimo.valor_pago)}, realizado em ${diaBR(ultimo.data_pagamento)}` : ''})`
    : `consta em nosso cadastro saldo vencido de ${brl(saldo)}, referente à venda a prazo nº ${numeroVenda}, com vencimento em ${vencimento}, sem nenhum pagamento até a data deste aviso (valor original de ${brl(valorOriginal)})`
} else {
  textoSaldo = `consta em nosso cadastro saldo vencido de ${brl(saldo)}, em ${pendentes.length} vendas a prazo em aberto, com vencimentos de ${diaBR(pendentes[0]?.data_vencimento)} a ${diaBR(pendentes.at(-1)?.data_vencimento)} (valor original de ${brl(valorOriginal)}${pagoNasPend > 0.005 ? `, dos quais já foram pagos ${brl(pagoNasPend)}` : ', sem nenhum pagamento até a data deste aviso'})`
}
// cliente sem saldo vencido: o aviso fala só do encerramento, e o motivo vem de --motivo
const MOTIVO = arg('motivo')
const paragrafoMotivos = MOTIVO
  ? `${MOTIVO}`
  : (textoSaldo ?? 'a relação deixou de apresentar viabilidade econômica para a IGTFRANCA')

// ---------- documento ----------
const bullets1 = [
  ['Encerramento sem necessidade de motivo — resilição unilateral (art. 473 do Código Civil):', 'relação comercial sem prazo determinado pode ser encerrada unilateralmente por qualquer das partes, mediante aviso à outra, sem necessidade de apresentar justificativa. É o caso desta relação, mantida sem contrato escrito e sem prazo determinado.'],
  ['Liberdade e livre iniciativa (arts. 5º, II, e 170 da Constituição Federal):', 'ninguém é obrigado a fazer ou deixar de fazer algo senão em virtude de lei, e a ordem econômica se funda na livre iniciativa — inclusive na liberdade de contratar, de não contratar e de escolher com quem negociar.'],
  ['Saldo vencido e exceção do contrato não cumprido (art. 476):', 'nos contratos bilaterais, nenhum contratante pode exigir o cumprimento da obrigação do outro antes de cumprir a sua própria, o que ampara suspender novo crédito enquanto persistir saldo vencido.'],
]
const bullets2 = [
  ['Liberdade de contratar e de escolher parceiros comerciais (art. 421):', 'ninguém é obrigado a conceder crédito nem a manter relação comercial contra a sua vontade, observados os limites da lei. Crédito é decisão comercial da IGTFRANCA, e a ausência de lucratividade na negociação reforça a decisão de não mantê-la.'],
  ['Boa-fé objetiva e confiança (art. 422):', 'as relações comerciais pressupõem lealdade, confiança, cooperação e cumprimento dos combinados. A falta de respostas e a perda dessa confiança sustentam o encerramento e a análise prévia de eventuais novas operações.'],
  ['Cumprimento dos combinados comerciais:', 'prazos, formas de pagamento e demais condições pactuadas devem ser observados pelas partes; o descumprimento dessas condições também configura inadimplemento e reforça esta decisão.'],
  ['Proteção da empresa, da marca e dos demais clientes:', 'a IGTFRANCA pode adotar medidas preventivas e proporcionais para proteger sua operação, sua reputação e seus demais clientes, dentro da liberdade contratual e da boa-fé.'],
]
const li = ([titulo, corpo]) => `<li><b>${titulo}</b> ${corpo}</li>`
const caixa = (t) => `<span class="caixa">${t}</span>`

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 20mm 20mm 18mm 20mm; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", "Liberation Serif", serif; color: #1a1a1a; font-size: 10.5pt; line-height: 1.38; margin: 0; }
  h1 { font-family: Arial, "Liberation Sans", sans-serif; font-size: 13pt; font-weight: 700; text-align: center; margin: 0 0 4px; letter-spacing: .2px; }
  .subtitulo { font-family: Arial, "Liberation Sans", sans-serif; font-size: 11pt; font-weight: 700; text-align: center; margin: 0 0 8px; }
  hr.topo { border: 0; border-top: 1.5pt solid #1a1a1a; margin: 0 0 12px; }
  .data { text-align: right; margin: 0 0 14px; }
  .destino { margin: 0 0 14px; }
  p { margin: 0 0 9px; text-align: justify; }
  b { font-weight: 700; }
  ol.lista { margin: 0 0 10px; padding-left: 18px; }
  ol.lista li { margin: 0 0 8px; text-align: justify; font-size: 10pt; }
  .caixa { background: #f2f2f2; padding: 0 3px; }
  .assinatura { margin-top: 26px; }
  .linha-assinatura { border-top: 1.2pt solid #1a1a1a; width: 213pt; margin: 0 0 3px; }
  .divisor { border: 0; border-top: 0.75pt solid #999; margin: 22px 0 14px; }
  .continuacao { font-family: Arial, "Liberation Sans", sans-serif; font-size: 9pt; color: #555; text-align: right; margin: 0 0 12px; }
  .quebra { page-break-before: always; }
  .recibo { margin-top: 4px; }
  .recibo .assinatura { margin-top: 22px; }
</style></head><body>

<h1>AVISO DE ENCERRAMENTO DA RELAÇÃO COMERCIAL E SUSPENSÃO DE<br>CRÉDITO</h1>
<div class="subtitulo">${nome}</div>
<hr class="topo">

<div class="data">${cidade}, ${DATA}.</div>

<div class="destino">
À ${nome}<br>
${alvo.nome_fantasia && alvo.nome_fantasia !== nome ? `(${alvo.nome_fantasia})<br>` : ''}${linha(docLabel, docCliente)}${linha('Telefone', foneCliente)}${linha('Endereço', endCliente)}${linha('E-mail', alvo.email)}
</div>

<p>Prezado(a) responsável,</p>

<p>Em nome de IGTFRANCA COMÉRCIO E SERVIÇO LTDA, CNPJ 39.682.023/0001-69, comunicamos uma decisão comercial referente à ${nome}.</p>

<p>A relação comercial entre as partes é mantida sem contrato escrito e sem prazo determinado. A partir do recebimento desta comunicação, ela fica encerrada por decisão unilateral da IGTFRANCA, e ficam suspensos a concessão de crédito, as vendas a prazo, as reservas e as encomendas em nome da ${nome}. Eventuais novas operações, inclusive à vista, somente poderão ocorrer mediante análise e autorização prévia e expressa da IGTFRANCA, sem compromisso de aprovação.</p>

<p>Embora o encerramento de relação sem prazo determinado não dependa de motivação, registramos os problemas que levaram a esta decisão: ${paragrafoMotivos}.</p>

<p><b>Fundamentação legal:</b> esta decisão encontra amparo na Constituição Federal e no Código Civil (Lei nº 10.406/2002), em especial:</p>

<ol class="lista">
${bullets1.map(li).join('\n')}
</ol>

<div class="quebra"></div>
<div class="continuacao">Aviso à ${nome} — continuação</div>

<ol class="lista" start="4">
${bullets2.map(li).join('\n')}
</ol>

<p>${textoSaldo ? `O saldo de ${brl(saldo)} continua devido e não é perdoado por este aviso. Solicitamos sua regularização em até 10 dias corridos, contados do recebimento desta comunicação, pelo canal de contato indicado abaixo: telefone/WhatsApp <b>24-999619782</b>. Eventual parcelamento poderá ser avaliado e, se aprovado, será formalizado por escrito com suas condições.` : 'Não consta saldo em aberto em nosso cadastro nesta data, de modo que nada há a cobrar. Este aviso trata apenas do encerramento da relação comercial e da suspensão de crédito.'}</p>

<p>Pedimos, por gentileza, a confirmação do recebimento desta comunicação por escrito, em até 3 dias úteis, pelo mesmo canal de contato: <b>24-999619782</b>.</p>

<p>Atenciosamente,</p>

<div class="assinatura">
  <div class="linha-assinatura"></div>
  Indrique Gomes França<br>
  IGTFRANCA COMÉRCIO E SERVIÇO LTDA<br>
  CNPJ 39.682.023/0001-69<br>
  Canal de contato (telefone/WhatsApp): <b>24-999619782</b><br>
  E-mail: tecnocellpetropolis@gmail.com
</div>

<hr class="divisor">

<div class="recibo">
  <p>Ciente e recebido em ____/____/________.</p>
  <div class="assinatura">
    <div class="linha-assinatura"></div>
    ${nome}<br>
    ${linha(docLabel, docCliente)}
  </div>
</div>

</body></html>`

const nomeArq = arg('saida') ?? `aviso-encerramento-${nome.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${String(DATA).split('/').reverse().join('-').slice(0, 7)}.pdf`
const destino = path.resolve('docs/registros/2026-12', nomeArq)
fs.mkdirSync(path.dirname(destino), { recursive: true })
if (arg('html')) fs.writeFileSync(arg('html'), html, 'utf8')

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
  await page.setContent(html, { waitUntil: 'load' })
  await page.pdf({ path: destino, format: 'A4', printBackground: true, displayHeaderFooter: false, margin: { top: '20mm', bottom: '18mm', left: '20mm', right: '20mm' } })
  const paginas = await page.evaluate(() => document.body.scrollHeight)
  console.log(`PDF: ${destino} (${(fs.statSync(destino).size / 1024).toFixed(0)} KB)`)
  console.log(`cliente: ${nome} · cidade: ${cidade} · data: ${DATA} · saldo: ${brl(saldo)}`)
  console.log(`saldo descrito: ${textoSaldo}`)
  void paginas
} finally {
  await browser.close()
}
