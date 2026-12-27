// ESTOQUE A CUSTO NUMA DATA PASSADA (fim de um mês) — reconstrói de trás para a frente.
//
// Existe porque "Fechar mês" congela o estoque do MOMENTO do clique
// (app/painel/fechamento-mes/actions.ts). Fechar o mês com atraso grava o estoque
// de hoje como "estoque final" do mês passado: o consumido daquele mês encolhe (ou
// fica negativo) e o do mês seguinte vira zero, porque início e fim ficam iguais.
//
// Régua: a MESMA de lib/estoque-custo.ts — quantidade × `preco_custo` do cadastro
// (de hoje), produto ATIVO, VITRINE = depósito com "LOJA" no nome, FUNDO = o resto
// da loja.
//
// Como reconstrói: parte da quantidade de HOJE em `estoque` e desfaz TUDO o que
// aconteceu depois do corte, fonte por fonte (cada uma já mordeu o projeto):
//   · `movimentacoes_estoque` — entrada/saida/perda/uso_interno/troca/ajuste.
//     Remessa aparece nos dois lados ("Remessa p/ X" na origem, "Recebimento de X"
//     no destino), então se anula sozinha.
//   · `itens_nota_entrada` — compra grava em `estoque` SEM movimento (receber_nota_entrada).
//   · `itens_devolucao` com status_produto = 'ok' — peça que voltou, quase sempre sem
//     movimento (a rara linha com "devolu" na observação é descontada para não contar 2x).
//   · venda: sai pelo movimento "Venda #N" (gravado desde 29/11/2026). Venda sem esse
//     movimento é conferida à parte e avisada no fim.
//
// Uso:  node scripts/estoque-no-fim-do-mes.mjs 2026-11            (só lê)
//       node scripts/estoque-no-fim-do-mes.mjs 2026-11 --gravar   (grava o estoque_final
//         do fechamento_mes:<mês> em `configuracoes`, com backup em docs/registros-banco/)
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const mes = process.argv[2]
const gravar = process.argv.includes('--gravar')
if (!/^\d{4}-\d{2}$/.test(mes ?? '')) {
  console.error('uso: node scripts/estoque-no-fim-do-mes.mjs <AAAA-MM> [--gravar]')
  process.exit(1)
}
const P = 1000
async function tudo(q) {
  const o = []
  for (let i = 0; i < 400000; i += P) {
    const { data, error } = await q(i, i + P - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    o.push(...data)
    if (data.length < P) break
  }
  return o
}

// corte = primeiro instante do mês seguinte, em São Paulo
const [ano, m] = mes.split('-').map(Number)
const proxMes = m === 12 ? `${ano + 1}-01-01` : `${ano}-${String(m + 1).padStart(2, '0')}-01`
const corte = proxMes + 'T00:00:00-03:00'
const diaDe = mes + '-01'

const { data: lojas } = await s.from('lojas').select('id, nome').order('nome')
const { data: deps } = await s.from('depositos').select('id, nome, loja_id')
const lojaDoDep = new Map((deps ?? []).map((d) => [d.id, d.loja_id]))
const ehVitrine = (dep) => (deps ?? []).find((d) => d.id === dep)?.nome?.toUpperCase().includes('LOJA')

// quantas peças cada (produto, depósito) mudou DEPOIS do corte
const mud = new Map()
const add = (prod, dep, q) => {
  if (!prod || !dep || !q) return
  const k = `${prod}|${dep}`
  mud.set(k, (mud.get(k) ?? 0) + q)
}

for (const mv of await tudo((a, b) => s.from('movimentacoes_estoque')
  .select('produto_id, deposito_id, operacao, quantidade, qtd_anterior, qtd_nova, observacao, created_at')
  .gte('created_at', corte).order('id').range(a, b))) {
  const q = Number(mv.quantidade ?? 0)
  // saída de VENDA não entra por aqui: quem manda é `itens_venda` (a venda anterior a
  // 29/11/2026 não tem linha de histórico e ficaria de fora, sumindo do reconstruído).
  if (mv.operacao === 'saida' && /^venda #/i.test(mv.observacao ?? '')) continue
  if (mv.operacao === 'entrada') add(mv.produto_id, mv.deposito_id, q)
  else if (mv.operacao === 'saida' || mv.operacao === 'perda' || mv.operacao === 'uso_interno' || mv.operacao === 'troca') add(mv.produto_id, mv.deposito_id, -q)
  else if (mv.operacao === 'ajuste') add(mv.produto_id, mv.deposito_id, Number(mv.qtd_nova ?? 0) - Number(mv.qtd_anterior ?? 0))
  // a linha rara de devolução com movimento é descontada: a devolução entra pelo item abaixo
  if (/devolu/i.test(mv.observacao ?? '')) add(mv.produto_id, mv.deposito_id, -q * (mv.operacao === 'entrada' ? 1 : -1))
}
for (const it of await tudo((a, b) => s.from('itens_nota_entrada')
  .select('produto_id, quantidade, deposito_id, notas_entrada!inner(data_entrada, status)')
  .gte('notas_entrada.data_entrada', proxMes).neq('notas_entrada.status', 'cancelada').order('id').range(a, b))) {
  add(it.produto_id, it.deposito_id, Number(it.quantidade ?? 0))
}
for (const it of await tudo((a, b) => s.from('itens_devolucao')
  .select('produto_id, quantidade, status_produto, devolucoes!inner(created_at, status, deposito_id)')
  .gte('devolucoes.created_at', corte).order('id').range(a, b))) {
  if (it.status_produto !== 'ok' || it.devolucoes?.status === 'cancelada') continue
  add(it.produto_id, it.devolucoes?.deposito_id, Number(it.quantidade ?? 0))
}

// VENDA (toda, com ou sem linha de histórico) — é a saída de verdade
let vendas = 0
for (const it of await tudo((a, b) => s.from('itens_venda')
  .select('produto_id, quantidade, vendas!inner(created_at, status, uso_interno, deposito_id)')
  .gte('vendas.created_at', corte).eq('vendas.status', 'concluida').eq('vendas.uso_interno', false).order('id').range(a, b))) {
  if (!it.produto_id) continue
  const q = Number(it.quantidade ?? 0)
  vendas += q
  add(it.produto_id, it.vendas?.deposito_id, -q)
}

// reconstrução por (produto, depósito): qtd no corte = qtd de hoje − o que mudou depois
const estoqueFinal = {}
const pecas = {}
let pecasTotais = 0
for (const e of await tudo((a, b) => s.from('estoque')
  .select('produto_id, deposito_id, quantidade, produtos(preco_custo, ativo)').order('id').range(a, b))) {
  const pr = Array.isArray(e.produtos) ? e.produtos[0] : e.produtos
  const loja = lojaDoDep.get(e.deposito_id)
  if (!loja) continue
  const qtd = Number(e.quantidade ?? 0) - (mud.get(`${e.produto_id}|${e.deposito_id}`) ?? 0)
  if (qtd <= 0) continue
  pecas[loja] = (pecas[loja] ?? 0) + qtd
  pecasTotais += qtd
  if (pr?.ativo === false) continue          // mesma régua do painel: desativado fica fora
  estoqueFinal[loja] ??= { vitrine: 0, fundo: 0 }
  const custo = Number(pr?.preco_custo ?? 0) * qtd
  if (ehVitrine(e.deposito_id)) estoqueFinal[loja].vitrine += custo
  else estoqueFinal[loja].fundo += custo
}
for (const v of Object.values(estoqueFinal)) {
  v.vitrine = Math.round(v.vitrine * 100) / 100
  v.fundo = Math.round(v.fundo * 100) / 100
}

console.log(`\nEstoque a custo no fim de ${mes} (reconstruído a partir do estoque de hoje)`)
for (const l of (lojas ?? [])) {
  const v = estoqueFinal[l.id]
  if (!v) continue
  console.log(`  ${l.nome}: ${pecas[l.id] ?? 0} peças · vitrine R$ ${brl(v.vitrine)} + fundo R$ ${brl(v.fundo)} = R$ ${brl(v.vitrine + v.fundo)}`)
}
console.log(`  total ${pecasTotais} peças (vendas depois do corte: ${vendas} peças descontadas)`)

if (!gravar) {
  console.log('\nSó leitura. Para gravar em configuracoes → fechamento_mes:' + mes + ', rode de novo com --gravar.')
  process.exit(0)
}

const chave = `fechamento_mes:${mes}`
const { data: row, error: e1 } = await s.from('configuracoes').select('chave, valor').eq('chave', chave).maybeSingle()
if (e1) throw new Error(e1.message)
if (!row) { console.error(`não existe ${chave} em configuracoes — feche o mês pela tela primeiro.`); process.exit(1) }
const antes = row.valor
const depois = {
  ...antes,
  estoque_final: estoqueFinal,
  observacao: [antes.observacao, `estoque_final corrigido em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}: era o estoque do momento do clique, virou o estoque reconstruído do fim de ${mes} (scripts/estoque-no-fim-do-mes.mjs)`]
    .filter(Boolean).join(' | '),
}
const pasta = path.join('docs', 'registros-banco', mes)
fs.mkdirSync(pasta, { recursive: true })
const bk = path.join(pasta, `backup-${chave.replace(':', '-')}-antes-estoque-corrigido-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
fs.writeFileSync(bk, JSON.stringify({ chave, antes, depois }, null, 2), 'utf8')
const { error: e2 } = await s.from('configuracoes').update({ valor: depois }).eq('chave', chave)
if (e2) throw new Error(e2.message)
console.log(`\nGravado ${chave}.estoque_final. Backup do antes em ${bk}`)
