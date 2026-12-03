// LIGA O CLIENTE nas contas de devolução que ficaram sem `pessoa_id`.
//
//   node --env-file=.env.local scripts/ligar-pessoa-conta-devolucao.mjs            (ensaio)
//   node --env-file=.env.local scripts/ligar-pessoa-conta-devolucao.mjs --aplicar   (grava)
//   node --env-file=.env.local scripts/ligar-pessoa-conta-devolucao.mjs --desfazer <backup.json>
//
// A conta a pagar da devolução nasce com o NOME em texto (`pessoa_nome`) mas sem
// `pessoa_id`. Sem o vínculo ela não aparece na ficha do cliente e nenhum relatório por
// pessoa a soma — foi o caso do RAFAEL DA SILVEIRA FERREIRA (R$ 55,00, 02/12/2026).
//
// A fonte de verdade é a venda: conta → devolucao_id → devolucoes.venda_id →
// vendas.pessoa_id. Quando a venda não tem cadastro, cai para o nome exato no cadastro.
//
// Não mexe em valor, status, forma, data nem caixa. Só `pessoa_id`.
import fs from 'node:fs'
import path from 'node:path'
import { normNome } from './lib-nome-extrato.mjs'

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
      body: JSON.stringify({ pessoa_id: it.antes, updated_at: new Date().toISOString() }),
    })
    if (r.ok) ok++
  }
  console.log(`desfeito: ${ok} de ${itens.length}`)
  process.exit(0)
}

// Todas as contas de devolução, paginado (PostgREST corta em 1.000).
let contas = []
for (let off = 0; ; off += 1000) {
  const pg = await get(`lancamentos?select=id,valor,status,pessoa_nome,pessoa_id,devolucao_id,created_at`
    + `&tipo=eq.pagar&devolucao_id=not.is.null&order=id&limit=1000&offset=${off}`)
  contas.push(...pg)
  if (pg.length < 1000) break
}
const semPessoa = contas.filter((c) => !c.pessoa_id)
console.log(`contas de devolução: ${contas.length} | sem cliente ligado: ${semPessoa.length}\n`)

// Cadastro inteiro em memória: buscar por token no banco falha com acento.
const pessoas = []
for (let off = 0; ; off += 1000) {
  const pg = await get(`pessoas?select=id,nome&order=id&limit=1000&offset=${off}`)
  pessoas.push(...pg)
  if (pg.length < 1000) break
}
const porNome = new Map()
for (const p of pessoas) {
  const k = normNome(p.nome)
  if (!k) continue
  porNome.set(k, porNome.has(k) ? null : p)  // nome repetido = ambíguo
}

const plano = []
const semFonte = []
for (const c of semPessoa) {
  // 1ª tentativa: a venda da devolução
  let pessoaId = null
  let origem = ''
  const [dev] = await get(`devolucoes?id=eq.${c.devolucao_id}&select=venda_id,pessoa_nome`)
  if (dev?.venda_id) {
    const [venda] = await get(`vendas?id=eq.${dev.venda_id}&select=pessoa_id`)
    if (venda?.pessoa_id) { pessoaId = venda.pessoa_id; origem = 'venda' }
  }
  // 2ª: nome exato no cadastro
  if (!pessoaId) {
    const achado = porNome.get(normNome(c.pessoa_nome ?? dev?.pessoa_nome ?? ''))
    if (achado) { pessoaId = achado.id; origem = 'nome' }
  }
  if (pessoaId) plano.push({ conta: c, pessoaId, origem })
  else semFonte.push({ conta: c })
}

console.log(`=== LIGAR: ${plano.length} ===`)
for (const p of plano) {
  console.log(`  ${dia(p.conta.created_at)} · ${brl(p.conta.valor).padEnd(11)} · ${String(p.conta.pessoa_nome ?? '').slice(0, 28).padEnd(28)} → cliente pelo ${p.origem}`)
}
if (semFonte.length) {
  console.log(`\n=== SEM FONTE (fica para conferência): ${semFonte.length} ===`)
  for (const x of semFonte) console.log(`  ${dia(x.conta.created_at)} · ${brl(x.conta.valor).padEnd(11)} · ${String(x.conta.pessoa_nome ?? '(sem nome)').slice(0, 34)} — venda sem cadastro e nome não encontrado`)
}

if (!aplicar) { console.log(`\n(ensaio: nada gravado. --aplicar liga as ${plano.length}.)`); process.exit(0) }

const dir = path.join('docs', 'registros-banco', '2026-12')
fs.mkdirSync(dir, { recursive: true })
const arquivo = path.join(dir, `ligar-pessoa-conta-devolucao-${Date.now()}.json`)
fs.writeFileSync(arquivo, JSON.stringify(plano.map((p) => ({
  lancamento_id: p.conta.id,
  valor: p.conta.valor,
  pessoa: p.conta.pessoa_nome,
  pessoa_id: p.pessoaId,
  origem: p.origem,
  antes: null,
})), null, 2), 'utf8')
console.log(`\nbackup: ${arquivo}`)

let ok = 0
for (const p of plano) {
  const r = await fetch(`${url}/rest/v1/lancamentos?id=eq.${p.conta.id}`, {
    method: 'PATCH', headers: h,
    body: JSON.stringify({ pessoa_id: p.pessoaId, updated_at: new Date().toISOString() }),
  })
  if (r.ok) ok++
  else console.log(`  falhou ${p.conta.id}: ${(await r.text()).slice(0, 120)}`)
}
console.log(`ligadas: ${ok} de ${plano.length}`)
