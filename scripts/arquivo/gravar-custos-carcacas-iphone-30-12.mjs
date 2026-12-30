// CARCAÇAS DE IPHONE — grava o custo novo SÓ ONDE DESCE (30/12/2026).
//
// Ordem do dono: "sim, só não quero que suba os valores de nenhuma, ok? ou abaixa o
// custo das encalhadas pra ficar com lógica matemática das mais novas e que tem sido
// vendidas normalmente, e essas que são completas e retiradas geralmente são mais
// caras mesmo. agora só faz isso logo pra passar pra outro item".
//
// Regra de execução:
//   · peça que vendeu de 30/09/2026 para cá (11 PRETA, XR BRANCA, 13 BRANCA) — âncora,
//     custo de hoje mantido;
//   · peça parada (última venda antes de 30/09/2026 ou nenhuma) — recebe o custo da
//     fila matemática (PAVA com as âncoras travadas), MAS SÓ SE DESCER. Quem subiria
//     fica com o custo de hoje.
//   · preço não é tocado: custo descendo, a escada de preço (custo < tabela 1 < tabela 2
//     < varejo) continua fechada sem mexer em tabela nenhuma.
//
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/gravar-custos-carcacas-iphone-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',')
const CORTE = '2026-09-30'

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}

const fetchAll = async (q, tam = 500) => {
  let from = 0, out = []
  for (;;) {
    const { data, error } = await q().range(from, from + tam - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out = out.concat(data)
    if (data.length < tam) break
    from += tam
  }
  return out
}

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome')
if (eTab) throw new Error(eTab.message)
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const produtos = await fetchAll(() => s.from('produtos').select('id, codigo, nome, ativo, preco, preco_custo').order('id'))
const ultima = {}
for (const i of await fetchAll(() => s.from('itens_venda').select('produto_id, venda_id').order('produto_id'))) {
  ultima[i.produto_id] = [...(ultima[i.produto_id] ?? []), i.venda_id]
}
const idsVenda = [...new Set(Object.values(ultima).flat())]
const vendas = {}
for (let i = 0; i < idsVenda.length; i += 200) {
  for (const v of await fetchAll(() => s.from('vendas').select('id, data, status').in('id', idsVenda.slice(i, i + 200)).order('id'))) vendas[v.id] = v
}
const dataUltima = {}
for (const [produto, lista] of Object.entries(ultima)) {
  let maior = null
  for (const vid of lista) {
    const v = vendas[vid]
    if (!v || v.status !== 'concluida') continue
    const d = String(v.data).slice(0, 10)
    if (!maior || d > maior) maior = d
  }
  if (maior) dataUltima[produto] = maior
}

// custo novo já calculado pelo PAVA (script anterior) — aqui só o que DESCE
const DESCE = {
  '01936': 45.01,  // CARCAÇA IPHONE 6G PRATA            50,00 -> 45,01
  '01938': 112.64, // CARCAÇA IPHONE 6S PLUS PRATA      125,00 -> 112,64
  '01952': 112.64, // CARCAÇA IPHONE 8 PRETA            185,00 -> 112,64
  '01954': 112.64, // CARCAÇA IPHONE SE 2020 PRETA      170,00 -> 112,64
  '01955': 112.64, // CARCAÇA IPHONE X BRANCA           202,94 -> 112,64
  '01956': 112.64, // CARCAÇA IPHONE X PRETA            282,18 -> 112,64
  '01960': 120.00, // CARCAÇA IPHONE XS BRANCA          275,00 -> 120,00
  '01961': 120.00, // CARCAÇA IPHONE XS PRETA           350,00 -> 120,00
  '10744': 253.33, // CARCAÇA IPHONE 12 PRO MAX (retirada) 300,00 -> 253,33
  '01971': 253.33, // CARCAÇA RETIRADA IPHONE 13 PRO PRETA 350,00 -> 253,33
}
const NAO_SOBE = {
  '01939': 45.01,  // 6S PRATA 40,01 -> subiria, fica
  '01950': 112.64, '01949': 112.64, '01951': 112.64, // 8 PLUS subiriam, ficam
  '11950': 253.33, // 14 LILÁS 110 -> subiria, fica
}

const lote = []
for (const [codigo, novo] of Object.entries(DESCE)) {
  const p = produtos.find((x) => String(x.codigo ?? '') === codigo)
  if (!p) { console.log(`não achei o código ${codigo}`); continue }
  const atual = Number(p.preco_custo) || 0
  if (!(novo < atual)) { console.log(`${codigo} ${p.nome}: ${brl(atual)} -> ${brl(novo)} não desce, pulando`); continue }
  lote.push({ id: p.id, codigo, nome: p.nome, custoAntes: atual, custoDepois: novo })
}

console.log('Vão descer de custo:')
for (const x of lote) console.log(`   ${x.codigo.padEnd(6)} ${x.nome.slice(0, 52).padEnd(52)} ${brl(x.custoAntes)} -> ${brl(x.custoDepois)}`)
console.log('\nFicam como estão (subiriam, e o dono não quer subir):')
for (const [codigo, novo] of Object.entries(NAO_SOBE)) {
  const p = produtos.find((x) => String(x.codigo ?? '') === codigo)
  if (p) console.log(`   ${codigo.padEnd(6)} ${p.nome.slice(0, 52).padEnd(52)} ${brl(p.preco_custo)} (iria a ${brl(novo)})`)
}
console.log('\nÂncoras (vendem de 30/09 para cá, custo mantido):')
for (const c of ['01922', '01957', '11861']) {
  const p = produtos.find((x) => String(x.codigo ?? '') === c)
  if (p) console.log(`   ${c.padEnd(6)} ${p.nome.slice(0, 52).padEnd(52)} ${brl(p.preco_custo)} — última venda ${dataUltima[p.id] ?? '?'}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-custo-carcacas-iphone-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Baixar o custo das carcaças de iPhone encalhadas (paradas há mais de 3 meses) pela lógica da fila das gerações; nada sobe e preço não muda',
  corteDeVenda: CORTE,
  desceram: lote,
  ficamComoEstao: Object.keys(NAO_SOBE),
  DESFAZER: 'repor produtos.preco_custo e a linha da tabela CUSTO com o custoAntes de cada peça em "desceram"',
}, null, 1))

for (const x of lote) {
  const { error } = await s.from('produtos').update({ preco_custo: x.custoDepois, updated_at: agora }).eq('id', x.id)
  if (error) { console.error('erro no produto', x.nome, error.message); process.exit(1) }
  // espelho na tabela CUSTO
  const { data: tem } = await s.from('itens_tabela_preco').select('id').eq('produto_id', x.id).eq('tabela_id', T.CUSTO).eq('quantidade_minima', 1).maybeSingle()
  if (tem) {
    const { error: e2 } = await s.from('itens_tabela_preco').update({ preco: x.custoDepois }).eq('id', tem.id)
    if (e2) { console.error('erro na tabela CUSTO', x.nome, e2.message); process.exit(1) }
  } else {
    const { error: e3 } = await s.from('itens_tabela_preco').insert({
      id: uuid5(`tecnocell:itemtabela:${T.CUSTO}:${x.id}`), tabela_id: T.CUSTO, produto_id: x.id, preco: x.custoDepois, quantidade_minima: 1,
    })
    if (e3) { console.error('erro ao criar CUSTO', x.nome, e3.message); process.exit(1) }
  }
}
console.log(`\ncustos gravados: ${lote.length} | backup + DESFAZER: ${arquivo}`)
const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', count)
