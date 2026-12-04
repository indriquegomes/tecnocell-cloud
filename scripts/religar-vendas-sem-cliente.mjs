// RELIGA vendas sem cliente (pessoa_id nulo) ao cadastro, usando o nome que está
// escrito na observação ("Cliente: FULANO | Importado SIGE").
//
// NADA de dinheiro muda: o script escreve SÓ `vendas.pessoa_id`. Valor, pagamento,
// caixa, lançamento, estoque e custo ficam exatamente como estão. O que muda é a
// ATRIBUIÇÃO ao cliente (relatório por cliente, histórico, ficha).
//
// Segurança:
//   - casa só nome IDÊNTICO (sem acento/caixa) com UM cadastro de cliente/ambos;
//   - pula nome genérico (consumidor, balcão, duplicado, teste) — não é pessoa;
//   - pula venda que já tem dono, que está cancelada ou cujo lançamento aponta outra ficha;
//   - grava backup de TODAS as linhas antes, com o comando de DESFAZER.
//
// Uso:
//   node scripts/religar-vendas-sem-cliente.mjs            (simulação, não grava)
//   node scripts/religar-vendas-sem-cliente.mjs --aplicar
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const APLICAR = process.argv.includes('--aplicar')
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

// nome que NÃO é pessoa de verdade (nunca religar)
const GENERICOS = ['CONSUMIDOR', 'NAO IDENTIFICADO', 'NAO IDENTIFICADO', 'BALCAO', 'DUPLICADO', 'TESTE', 'CLIENTE', 'SEM NOME', 'DIVERSOS']
const ehGenerico = (n) => GENERICOS.some((g) => norm(n).includes(g))

const pessoas = await tudo((a, b) => s.from('pessoas').select('id, nome, nome_norm, tipo, ativo').order('id').range(a, b))
const porNome = new Map()
for (const p of pessoas) {
  if (!['cliente', 'ambos'].includes(String(p.tipo))) continue
  const k = norm(p.nome_norm ?? p.nome)
  if (!porNome.has(k)) porNome.set(k, [])
  porNome.get(k).push(p)
}
const ambiguos = new Set([...porNome.entries()].filter(([, v]) => v.length > 1).map(([k]) => k))

const vendas = await tudo((a, b) => s.from('vendas')
  .select('id, numero, created_at, total, status, pessoa_id, observacoes, uso_interno')
  .is('pessoa_id', null).order('id').range(a, b))

const nomeDaVenda = (v) => {
  const m = String(v.observacoes ?? '').match(/cliente\s*:\s*([^|]+)/i)
  return m ? m[1].trim() : null
}

const religar = []
const puladas = { semNome: 0, generico: 0, semCadastro: 0, ambiguo: 0, cancelada: 0 }
for (const v of vendas) {
  const nome = nomeDaVenda(v)
  if (!nome) { puladas.semNome++; continue }
  if (ehGenerico(nome)) { puladas.generico++; continue }
  if (v.status !== 'concluida') { puladas.cancelada++; continue }
  const k = norm(nome)
  const fichas = porNome.get(k)
  if (!fichas?.length) { puladas.semCadastro++; continue }
  if (ambiguos.has(k)) { puladas.ambiguo++; continue }
  religar.push({ venda: v, nome, ficha: fichas[0] })
}

// conflito: lançamento da venda já aponta para OUTRA ficha
// (o .in() vai em lotes: com ~800 ids numa URL só o PostgREST devolve "Bad Request")
const idsConflict = religar.map((r) => r.venda.id)
const lanc = []
for (let i = 0; i < idsConflict.length; i += 100) {
  const lote = idsConflict.slice(i, i + 100)
  const parte = await tudo((a, b) => s.from('lancamentos').select('id, venda_id, pessoa_id, tipo, valor').in('venda_id', lote).order('id').range(a, b))
  lanc.push(...parte)
}
const donoPorVenda = new Map()
for (const l of lanc) if (l.pessoa_id) donoPorVenda.set(l.venda_id, l.pessoa_id)
const conflitos = religar.filter((r) => donoPorVenda.has(r.venda.id) && donoPorVenda.get(r.venda.id) !== r.ficha.id)
const seguras = religar.filter((r) => !conflitos.some((c) => c.venda.id === r.venda.id))

console.log(`vendas sem cliente: ${vendas.length}`)
console.log(`  sem nome na observação: ${puladas.semNome}`)
console.log(`  nome genérico (consumidor/balcão/duplicado): ${puladas.generico}`)
console.log(`  venda cancelada: ${puladas.cancelada}`)
console.log(`  nome sem cadastro: ${puladas.semCadastro}`)
console.log(`  cadastro ambíguo (mais de uma ficha com o mesmo nome): ${puladas.ambiguo}`)
console.log(`\nRELIGÁVEIS: ${religar.length} · ${brl(religar.reduce((a, r) => a + Number(r.venda.total ?? 0), 0))}`)
if (conflitos.length) {
  console.log(`⚠️ COM CONFLITO (lançamento aponta outra ficha) — NÃO serão mexidas: ${conflitos.length}`)
  for (const c of conflitos.slice(0, 10)) console.log(`   #${c.venda.numero} "${c.nome}" → venda diz ${c.ficha.nome}, lançamento diz ${donoPorVenda.get(c.venda.id)}`)
}
console.log(`\nSEGURAS: ${seguras.length} · ${brl(seguras.reduce((a, r) => a + Number(r.venda.total ?? 0), 0))}`)

const porCliente = new Map()
for (const r of seguras) {
  const x = porCliente.get(r.ficha.id) ?? { nome: r.ficha.nome, n: 0, fat: 0 }
  x.n++; x.fat += Number(r.venda.total ?? 0)
  porCliente.set(r.ficha.id, x)
}
console.log(`\nCLIENTES que ganham histórico (${porCliente.size}):`)
;[...porCliente.values()].sort((a, b) => b.fat - a.fat).forEach((r, i) =>
  console.log(`  ${String(i + 1).padStart(2)} ${r.nome.slice(0, 36).padEnd(36)} +${String(r.n).padStart(4)} venda(s) · ${brl(r.fat)}`))

// quanto disso já está sem item? (não muda nada, mas é bom saber)
const semItens = 0
void semItens

if (!APLICAR) {
  console.log('\nSIMULAÇÃO — nada foi gravado. Rode com --aplicar para religar.')
  process.exit(0)
}

if (!seguras.length) { console.log('nada a religar'); process.exit(0) }

const arq = `docs/registros-banco/religar-vendas-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arq, JSON.stringify({
  quando: new Date().toISOString(),
  o_que: 'vendas.pessoa_id preenchido (só isso) — antes tudo era null',
  desfazer: seguras.map((r) => `update vendas set pessoa_id=null where id='${r.venda.id}';`).join('\n'),
  aplicadas: seguras.map((r) => ({ venda_id: r.venda.id, numero: r.venda.numero, total: r.venda.total, nome_na_venda: r.nome, pessoa_id: r.ficha.id, pessoa_nome: r.ficha.nome })),
}, null, 2), 'utf8')
console.log(`\nbackup: ${arq}`)

let ok = 0
for (const r of seguras) {
  const { error } = await s.from('vendas').update({ pessoa_id: r.ficha.id }).eq('id', r.venda.id).is('pessoa_id', null)
  if (error) { console.log(`falha #${r.venda.numero}: ${error.message}`); continue }
  ok++
}
console.log(`religadas: ${ok} de ${seguras.length}`)

const { count } = await s.from('vendas').select('id', { count: 'exact', head: true }).is('pessoa_id', null)
console.log(`vendas sem cliente agora: ${count}`)
