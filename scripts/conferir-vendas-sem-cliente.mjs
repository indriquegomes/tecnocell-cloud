// READ-ONLY: vendas SEM cliente no cadastro (pessoa_id nulo) que trazem o nome do
// cliente escrito na observação ("Cliente: NOME | Importado SIGE"). Mede quantas são,
// quantas casam com um cadastro existente e o que isso muda no histórico por cliente.
//
// Uso: node scripts/conferir-vendas-sem-cliente.mjs [--top=20]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const PAG = 1000
async function tudo(fazer) {
  const out = []
  for (let from = 0; from < 300000; from += PAG) {
    const { data, error } = await fazer(from, from + PAG - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out.push(...data)
    if (data.length < PAG) break
  }
  return out
}
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const norm = (t) => String(t ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

const TOP = Number((process.argv.find((a) => a.startsWith('--top='))?.split('=')[1]) ?? 20)

const vendas = await tudo((a, b) => s.from('vendas')
  .select('id, numero, created_at, total, status, pessoa_id, observacoes')
  .is('pessoa_id', null).order('id').range(a, b))
const totalVendas = await s.from('vendas').select('id', { count: 'exact', head: true })

console.log(`VENDAS SEM CLIENTE (pessoa_id nulo): ${vendas.length} de ${totalVendas.count ?? '?'} no sistema`)
const comNome = vendas.filter((v) => /cliente\s*:/i.test(v.observacoes ?? ''))
console.log(`  com nome do cliente escrito na observação: ${comNome.length} · ${brl(comNome.reduce((a, v) => a + Number(v.total ?? 0), 0))}`)
console.log(`  sem nome nenhum: ${vendas.length - comNome.length} · ${brl(vendas.filter((v) => !/cliente\s*:/i.test(v.observacoes ?? '')).reduce((a, v) => a + Number(v.total ?? 0), 0))}`)

const pessoas = await tudo((a, b) => s.from('pessoas').select('id, nome, nome_norm, ativo').order('id').range(a, b))
const porNorm = new Map()
for (const p of pessoas) {
  const k = norm(p.nome_norm ?? p.nome)
  if (!porNorm.has(k)) porNorm.set(k, [])
  porNorm.get(k).push(p)
}

const nomeDaVenda = (v) => {
  const m = String(v.observacoes ?? '').match(/cliente\s*:\s*([^|]+)/i)
  return m ? m[1].trim() : null
}

const casadas = []
const semCadastro = []
for (const v of comNome) {
  const n = nomeDaVenda(v)
  const achou = n ? porNorm.get(norm(n)) : null
  if (achou?.length) casadas.push({ v, nome: n, ficha: achou[0] })
  else semCadastro.push({ v, nome: n ?? '(sem nome)' })
}

console.log(`\nCASAM com um cadastro existente (nome idêntico): ${casadas.length} venda(s) · ${brl(casadas.reduce((a, c) => a + Number(c.v.total ?? 0), 0))}`)
console.log(`SEM cadastro com esse nome: ${semCadastro.length} venda(s) · ${brl(semCadastro.reduce((a, c) => a + Number(c.v.total ?? 0), 0))}`)

const porCliente = new Map()
for (const c of casadas) {
  const k = c.ficha.id
  const r = porCliente.get(k) ?? { nome: c.ficha.nome, n: 0, fat: 0 }
  r.n++; r.fat += Number(c.v.total ?? 0)
  porCliente.set(k, r)
}
console.log(`\nTOP ${TOP} clientes que ganhariam histórico se essas vendas fossem religadas:`)
;[...porCliente.values()].sort((a, b) => b.fat - a.fat).slice(0, TOP).forEach((r, i) =>
  console.log(`  ${String(i + 1).padStart(2)} ${r.nome.slice(0, 34).padEnd(34)} ${String(r.n).padStart(4)} venda(s) · ${brl(r.fat)}`))

// clientes de interesse específico
const alvo = (process.argv.find((a) => a.startsWith('--cliente='))?.split('=')[1] ?? '').trim()
if (alvo) {
  const k = norm(alvo)
  const de = casadas.filter((c) => norm(c.ficha.nome) === k || norm(c.nome) === k)
  console.log(`\n"${alvo}": ${de.length} venda(s) religáveis · ${brl(de.reduce((a, c) => a + Number(c.v.total ?? 0), 0))}`)
  for (const c of de) console.log(`  #${c.v.numero} ${String(c.v.created_at).slice(0, 10)} ${brl(c.v.total)} → ficha ${c.ficha.nome}`)
  const quase = semCadastro.filter((x) => norm(x.nome).includes(k.split(' ').slice(-1)[0]))
  if (quase.length) {
    console.log(`  nome parecido SEM cadastro (${quase.length}):`)
    for (const q of quase.slice(0, 10)) console.log(`    #${q.v.numero} ${String(q.v.created_at).slice(0, 10)} ${brl(q.v.total)} · "${q.nome}"`)
  }
}
