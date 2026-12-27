// ESTOQUE ENTRE MESES — só leitura (nenhuma escrita).
// Compara dois meses por loja: quantas peças entraram, quantas saíram, quanto custaram,
// e o saldo no começo/fim de cada mês.
//
// Armadilhas que este script trata (todas já morderam o projeto):
//   · `receber_nota_entrada` grava em `estoque` SEM linha em `movimentacoes_estoque` →
//     compra não aparece no histórico. Aqui a compra vem de `itens_nota_entrada`.
//   · venda só grava movimento de estoque desde 29/11/2026 → venda anterior é somada à parte
//     (`itens_venda`), senão o saldo de ontem mente.
//   · devolução põe a peça de volta em `estoque` e só raramente deixa movimento →
//     contada por `itens_devolucao` (status_produto = 'ok').
//   · peça em remessa ainda em trânsito saiu da origem e não chegou no destino:
//     é saída sem par no histórico. Só aparece para o mês corrente.
// O saldo de mês passado é RECONSTRUÍDO de trás para a frente a partir do estoque de hoje.
// A régua de R$ é o `preco_custo` do cadastro de HOJE — entre meses fechados, use o
// `fechamento_mes:<mes>` de `configuracoes` (é o número congelado e oficial).
//
// Uso: node scripts/conferir-estoque-entre-meses.mjs 2026-11 2026-12
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const P = 1000
async function tudo(q) { const o = []; for (let i = 0; i < 400000; i += P) { const { data, error } = await q(i, i + P - 1); if (error) throw new Error(error.message); if (!data?.length) break; o.push(...data); if (data.length < P) break } return o }

const mesA = process.argv[2] ?? '2026-11'
const mesB = process.argv[3] ?? '2026-12'
const janela = (mes) => {
  const [ano, m] = mes.split('-').map(Number)
  const prox = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`
  return { de: `${mes}-01T00:00:00-03:00`, ate: `${prox}-01T00:00:00-03:00`, diaDe: `${mes}-01`, diaAte: `${prox}-01` }
}
const JA = janela(mesA), JB = janela(mesB)

const { data: lojas } = await s.from('lojas').select('id, nome').order('nome')
const { data: deps } = await s.from('depositos').select('id, nome, loja_id')
const lojaDoDep = new Map((deps ?? []).map((d) => [d.id, d.loja_id]))
const nomeDoDep = new Map((deps ?? []).map((d) => [d.id, (d.nome ?? '').toUpperCase()]))
const nomeLoja = Object.fromEntries((lojas ?? []).map((l) => [l.id, l.nome]))

const zero = () => ({ notas: 0, notasVal: 0, devolvido: 0, vendas: 0, custoVendido: 0, vendasComMov: 0, entradaMov: 0, saidaMov: 0, perda: 0, uso: 0, troca: 0, ajuste: 0 })
const G = {}
const pega = (mes, loja) => ((G[mes] ??= {})[loja] ??= zero())

// 1) estoque de hoje (mesma régua do painel: produto ativo, quantidade > 0)
const hoje = {}
for (const e of await tudo((a, b) => s.from('estoque').select('produto_id, deposito_id, quantidade, produtos(preco_custo, ativo)').gt('quantidade', 0).order('id').range(a, b))) {
  const pr = Array.isArray(e.produtos) ? e.produtos[0] : e.produtos
  const loja = lojaDoDep.get(e.deposito_id)
  if (!pr || pr.ativo === false || !loja) continue
  const q = Number(e.quantidade ?? 0), custo = Number(pr.preco_custo ?? 0)
  hoje[loja] ??= { pecas: 0, vitrine: 0, fundo: 0 }
  hoje[loja].pecas += q
  if (nomeDoDep.get(e.deposito_id)?.includes('LOJA')) hoje[loja].vitrine += q * custo
  else hoje[loja].fundo += q * custo
}

// 2) movimentos de estoque (perda, uso interno, troca, ajuste, remessa, venda desde 29/11)
for (const m of await tudo((a, b) => s.from('movimentacoes_estoque')
  .select('deposito_id, operacao, quantidade, qtd_anterior, qtd_nova, observacao, created_at')
  .gte('created_at', JA.de).order('id').range(a, b))) {
  const loja = lojaDoDep.get(m.deposito_id)
  if (!loja) continue
  const g = pega(m.created_at >= JB.de ? mesB : mesA, loja)
  const q = Number(m.quantidade ?? 0)
  if (m.operacao === 'entrada') g.entradaMov += q
  else if (m.operacao === 'saida') { g.saidaMov += q; if (/^venda #/i.test(m.observacao ?? '')) g.vendasComMov += q }
  else if (m.operacao === 'perda') g.perda += q
  else if (m.operacao === 'uso_interno') g.uso += q
  else if (m.operacao === 'troca') g.troca += q
  else if (m.operacao === 'ajuste') g.ajuste += Number(m.qtd_nova ?? 0) - Number(m.qtd_anterior ?? 0)
}

// 3) compras (nota recebida não deixa movimento — vem daqui)
for (const it of await tudo((a, b) => s.from('itens_nota_entrada')
  .select('quantidade, total_item, deposito_id, notas_entrada!inner(data_entrada, status)')
  .gte('notas_entrada.data_entrada', JA.diaDe).lt('notas_entrada.data_entrada', JB.diaAte).order('id').range(a, b))) {
  const loja = lojaDoDep.get(it.deposito_id)
  if (!loja || it.notas_entrada?.status === 'cancelada') continue
  const g = pega(it.notas_entrada.data_entrada >= JB.diaDe ? mesB : mesA, loja)
  g.notas += Number(it.quantidade ?? 0)
  g.notasVal += Number(it.total_item ?? 0)
}

// 4) devoluções com peça de volta ao estoque
for (const it of await tudo((a, b) => s.from('itens_devolucao')
  .select('quantidade, status_produto, devolucoes!inner(created_at, status, deposito_id)')
  .gte('devolucoes.created_at', JA.de).order('id').range(a, b))) {
  const d = it.devolucoes
  const loja = lojaDoDep.get(d?.deposito_id)
  if (!loja || it.status_produto !== 'ok' || d.status === 'cancelada') continue
  const q = Number(it.quantidade ?? 0)
  const g = pega(d.created_at >= JB.de ? mesB : mesA, loja)
  g.devolvido += q
}

// 5) vendas (custo travado na venda) — toda venda, com ou sem movimento
for (const it of await tudo((a, b) => s.from('itens_venda')
  .select('quantidade, custo_unitario, produtos(preco_custo), vendas!inner(created_at, status, uso_interno, deposito_id)')
  .gte('vendas.created_at', JA.de).order('id').range(a, b))) {
  const v = it.vendas
  if (!v || v.status !== 'concluida' || v.uso_interno) continue
  const loja = lojaDoDep.get(v.deposito_id)
  if (!loja) continue
  const pr = Array.isArray(it.produtos) ? it.produtos[0] : it.produtos
  const q = Number(it.quantidade ?? 0)
  const g = pega(v.created_at >= JB.de ? mesB : mesA, loja)
  g.vendas += q
  g.custoVendido += q * Number(it.custo_unitario ?? pr?.preco_custo ?? 0)
}

// ── saída ────────────────────────────────────────────────────────────────────
const delta = (g) => // variação real do estoque no mês, em peças
  g.entradaMov - g.saidaMov - g.perda - g.uso - g.troca + g.ajuste + g.notas + g.devolvido - (g.vendas - g.vendasComMov)

for (const mes of [mesA, mesB]) {
  console.log(`\n############ ${mes} ############`)
  for (const loja of Object.keys(G[mes] ?? {}).sort()) {
    const g = G[mes][loja]
    console.log(`\n${nomeLoja[loja] ?? loja}`)
    console.log(`  vendas ........................ ${String(g.vendas).padStart(7)} peças   custo vendido R$ ${brl(g.custoVendido)}`)
    if (g.vendas - g.vendasComMov > 0) console.log(`    (${g.vendas - g.vendasComMov} dessas sem linha de histórico — venda anterior a 29/11)`)
    console.log(`  compras (notas recebidas) ..... ${String(g.notas).padStart(7)} peças   na nota R$ ${brl(g.notasVal)}`)
    console.log(`  devoluções (peça voltou) ...... ${String(g.devolvido).padStart(7)} peças`)
    console.log(`  perda ......................... ${String(g.perda).padStart(7)} peças`)
    console.log(`  uso interno ................... ${String(g.uso).padStart(7)} peças`)
    console.log(`  troca com fornecedor .......... ${String(g.troca).padStart(7)} peças`)
    console.log(`  ajuste de contagem ............ ${String(g.ajuste).padStart(7)} peças`)
    console.log(`  variação do estoque no mês .... ${String(delta(g)).padStart(7)} peças`)
  }
}

const soma = (mes, campo) => Object.values(G[mes] ?? {}).reduce((t, g) => t + Number(g[campo] ?? 0), 0)
const somaDelta = (mes) => Object.values(G[mes] ?? {}).reduce((t, g) => t + delta(g), 0)

console.log(`\n############ SALDO ############`)
let totalHoje = 0
for (const loja of (lojas ?? []).map((l) => l.id)) {
  const h = hoje[loja] ?? { pecas: 0, vitrine: 0, fundo: 0 }
  totalHoje += h.pecas
  const fimA = h.pecas - somaDelta(mesB) * (0) // placeholder, calculado abaixo
  void fimA
  const dB = G[mesB]?.[loja] ? delta(G[mesB][loja]) : 0
  const dA = G[mesA]?.[loja] ? delta(G[mesA][loja]) : 0
  const fimDoA = h.pecas - dB
  const inicioDoA = fimDoA - dA
  console.log(`\n${nomeLoja[loja] ?? loja}`)
  console.log(`  começo de ${mesA} ........... ${String(inicioDoA).padStart(7)} peças`)
  console.log(`  fim de ${mesA} .............. ${String(fimDoA).padStart(7)} peças   (${dA >= 0 ? '+' : ''}${dA} no mês)`)
  console.log(`  hoje, ${mesB} ............... ${String(h.pecas).padStart(7)} peças   (${dB >= 0 ? '+' : ''}${dB} no mês)`)
  console.log(`  estoque a custo hoje ...... R$ ${brl(h.vitrine)} vitrine + R$ ${brl(h.fundo)} fundo = R$ ${brl(h.vitrine + h.fundo)}`)
}
console.log(`\nTOTAL hoje: ${totalHoje} peças`)
console.log(`${mesA}: vendas ${soma(mesA, 'vendas')} peças (custo R$ ${brl(soma(mesA, 'custoVendido'))}) · compras ${soma(mesA, 'notas')} peças (nota R$ ${brl(soma(mesA, 'notasVal'))}) · variação ${somaDelta(mesA)} peças`)
console.log(`${mesB}: vendas ${soma(mesB, 'vendas')} peças (custo R$ ${brl(soma(mesB, 'custoVendido'))}) · compras ${soma(mesB, 'notas')} peças (nota R$ ${brl(soma(mesB, 'notasVal'))}) · variação ${somaDelta(mesB)} peças`)
