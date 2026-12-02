// LIGA as contas "Estorno de crédito — devolução da venda #N" que nasceram órfãs.
//
//   node --env-file=.env.local scripts/ligar-estorno-credito-pendente.mjs            (ensaio)
//   node --env-file=.env.local scripts/ligar-estorno-credito-pendente.mjs --aplicar   (grava)
//   node --env-file=.env.local scripts/ligar-estorno-credito-pendente.mjs --desfazer <backup.json>
//
// O que conserta, conta por conta PENDENTE de estorno de crédito:
//   1. `devolucao_id` e `pessoa_id` ← tirados do crédito estornado (creditos_clientes)
//   2. `forma_pagamento` = 'pix' e `conta_id` = banco da loja, quando está nulo
//
// Por que: sem vínculo, a conta não aparece na ficha do cliente nem na devolução; sem
// forma, o Financeiro não a trata como dívida de banco e o robô do estorno não consegue
// casar o comprovante quando o PIX sai — ela fica pendente para sempre.
//
// Não mexe em valor, status, descrição nem data. Só vínculo e forma.
import fs from 'node:fs'
import path from 'node:path'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) { console.error('faltou env'); process.exit(1) }
const args = process.argv.slice(2)
const aplicar = args.includes('--aplicar')
const desfazer = args.includes('--desfazer') ? args[args.indexOf('--desfazer') + 1] : null
const h = { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation' }
const get = async (p) => { const r = await fetch(`${url}/rest/v1/${p}`, { headers: h }); const j = await r.json(); return Array.isArray(j) ? j : [] }
const brl = (v) => 'R$ ' + Number(v ?? 0).toFixed(2).replace('.', ',')
const dia = (t) => String(t ?? '').slice(0, 10).split('-').reverse().join('/')

if (desfazer) {
  const itens = JSON.parse(fs.readFileSync(desfazer, 'utf8'))
  let ok = 0
  for (const it of itens) {
    const r = await fetch(`${url}/rest/v1/lancamentos?id=eq.${it.lancamento_id}`, {
      method: 'PATCH', headers: h,
      body: JSON.stringify({ ...it.antes, updated_at: new Date().toISOString() }),
    })
    if (r.ok) ok++
  }
  console.log(`desfeito: ${ok} de ${itens.length}`)
  process.exit(0)
}

// Banco da loja (a conta única, regra do projeto: não existe conta por loja).
async function contaDoBanco(lojaId) {
  const { data } = await (await fetch(`${url}/rest/v1/contas?select=id,loja_id,tipo&ativa=eq.true&tipo=eq.banco&limit=20`, { headers: h })).json()
  const bancos = Array.isArray(data) ? data : []
  if (!bancos.length) return null
  // A conta de BANCO (PagBank). "Caixinha PagBank" é cofre, não banco: não serve.
  return (bancos.find((c) => c.loja_id === lojaId) ?? bancos[0]).id
}

const contas = await get('lancamentos?select=id,valor,status,descricao,pessoa_nome,pessoa_id,devolucao_id,forma_pagamento,conta_id,loja_id'
  + '&tipo=eq.pagar&status=eq.pendente&descricao=ilike.*Estorno de cr*&order=id&limit=500')

const plano = []
for (const c of contas) {
  const precisaVinculo = !c.devolucao_id || !c.pessoa_id
  const precisaForma = !c.forma_pagamento
  if (!precisaVinculo && !precisaForma) continue
  // O crédito estornado sai da própria descrição? Não: vem de creditos_clientes pelo
  // valor/nome. Melhor caminho: achar o estorno que aponta para esta conta.
  const estornos = await get(`creditos_clientes?select=pessoa_id,devolucao_id,loja_id,valor,created_at,estorna_credito_id&tipo=eq.estorno&or=(lancamento_id.eq.${c.id},and(valor.eq.${Number(c.valor)},pessoa_nome.ilike.${encodeURIComponent(c.pessoa_nome ?? '')}))&order=created_at.desc&limit=3`)
  let fonte = estornos[0] ?? null
  // O ESTORNO não guarda a devolução: quem guarda é o CRÉDITO que ele cancela.
  if (fonte && !fonte.devolucao_id && fonte.estorna_credito_id) {
    const [credito] = await get(`creditos_clientes?select=pessoa_id,devolucao_id,loja_id&id=eq.${fonte.estorna_credito_id}`)
    if (credito) fonte = { ...fonte, ...credito }
  }
  const contaBanco = precisaForma ? await contaDoBanco(c.loja_id) : null
  plano.push({
    conta: c,
    patch: {
      ...(fonte?.devolucao_id ? { devolucao_id: fonte.devolucao_id } : {}),
      ...(fonte?.pessoa_id ? { pessoa_id: fonte.pessoa_id } : {}),
      ...(precisaForma ? { forma_pagamento: 'pix' } : {}),
      ...(precisaForma && contaBanco ? { conta_id: contaBanco } : {}),
    },
    fonte,
  })
}

console.log(`contas pendentes de estorno de crédito: ${contas.length} | para consertar: ${plano.length}\n`)
for (const p of plano) {
  const falta = []
  if (!p.conta.devolucao_id && p.patch.devolucao_id) falta.push('devolução')
  if (!p.conta.pessoa_id && p.patch.pessoa_id) falta.push('cliente')
  if (!p.conta.forma_pagamento) falta.push('forma PIX')
  console.log(`  ${brl(p.conta.valor).padEnd(11)} · ${String(p.conta.pessoa_nome ?? p.conta.descricao).slice(0, 26).padEnd(26)} · ${dia(p.conta.descricao?.match(/#(\d+)/) ? null : null)}${String(p.conta.descricao).slice(0, 40).padEnd(42)} → liga: ${falta.join(', ') || 'nada'}`)
}
const semFonte = plano.filter((p) => !p.patch.devolucao_id && !p.patch.pessoa_id)
if (semFonte.length) console.log(`\n⚠️ ${semFonte.length} sem crédito de origem localizável — só a forma será corrigida`)

if (!aplicar) { console.log(`\n(ensaio: nada gravado. --aplicar corrige as ${plano.length}.)`); process.exit(0) }

const dir = path.join('docs', 'registros-banco', '2026-12')
fs.mkdirSync(dir, { recursive: true })
const arquivo = path.join(dir, `ligar-estorno-credito-pendente-${Date.now()}.json`)
fs.writeFileSync(arquivo, JSON.stringify(plano.map((p) => ({
  lancamento_id: p.conta.id,
  valor: p.conta.valor,
  pessoa: p.conta.pessoa_nome,
  descricao: p.conta.descricao,
  depois: p.patch,
  antes: {
    devolucao_id: p.conta.devolucao_id ?? null,
    pessoa_id: p.conta.pessoa_id ?? null,
    forma_pagamento: p.conta.forma_pagamento ?? null,
    conta_id: p.conta.conta_id ?? null,
  },
})), null, 2), 'utf8')
console.log(`\nbackup: ${arquivo}`)

let ok = 0
for (const p of plano) {
  const r = await fetch(`${url}/rest/v1/lancamentos?id=eq.${p.conta.id}`, {
    method: 'PATCH', headers: h,
    body: JSON.stringify({ ...p.patch, updated_at: new Date().toISOString() }),
  })
  if (r.ok) ok++
  else console.log(`  falhou ${p.conta.id}: ${(await r.text()).slice(0, 120)}`)
}
console.log(`consertadas: ${ok} de ${plano.length}`)
