// DUAS VENDAS DE TERESÓPOLIS SEM O DESCONTO DE 40% DA PEÇA QUEBRADA (26/12/2026).
//
// Pedido do dono: "tem duas vendas no sistema que eu fiz e era para sair com os 40% da peça
// quebrada, mas o sistema não deixou porque fica abaixo do custo. A 21282, da Shakurcell,
// frontal do iPhone 14 Pro Max, saiu R$ 303,00 e com os 40% fica R$ 181,80. Se eles já
// pagaram, volta R$ 121,20 em crédito para eles e mantém a peça. A outra é a 21193, da Loja
// Campista, também era para ter os 40%."
//
// Por que o PDV não deixou: as duas vendas foram fechadas por quem não é master (Marcel
// Eduardo De Azevedo Zampini na #21193 e João Vítor Maximiano França na #21282) e a trava de
// custo de `finalizarVenda` (app/painel/pdv/actions.ts) recusa peça vendida pelo custo ou
// abaixo dele para não-master. O preço com 40% fica abaixo do custo nas duas:
//   #21282 FRONTAL IPHONE 14 PRO MAX PREMIUM OLED DD/AMG  preço 303,00 → 181,80  custo 240,00
//   #21193 FRONTAL IPHONE 14 PRO MAX PREMIUM INCELL JK    preço 199,00 → 119,40  custo 145,51
//
// Como o sistema grava desconto (a RPC finalizar_venda grava sempre desconto_item = 0 e
// total_item = preço de tabela; o desconto mora em vendas.desconto):
//   #21282 vendas.total 303,00 → 181,80 e vendas.desconto 0 → 121,20
//   #21193 vendas.total 199,00 → 119,40 e vendas.desconto 0 → 79,60
//
// #21282 (SHAKURCELL): o fiado já foi quitado hoje em PIX (R$ 303,00, 12:57 de 26/12, caixa
// b5171201). O fiado passa a 181,80 (lançamento, pagamento e o movimento da baixa) e a sobra
// de 121,20 vira CRÉDITO do cliente. O movimento de 121,20 fica no caixa de hoje como
// recebimento em PIX, para o PIX do dia continuar somando os 303,00 que o cliente mandou
// (comprovante de 303,00) — o dinheiro entrou de verdade, só não é receita.
//
// #21193 (LOJA CAMPISTA): fiado ainda PENDENTE, ninguém pagou — só desce o valor do fiado
// para 119,40. Sem crédito.
//
// O uso do benefício (40%) é registrado em beneficios_segunda_peca, que é o que o PDV grava
// quando a venda fecha com o desconto — sem isso o cliente conseguiria usar o benefício de
// novo sem senha do gerente. `produto_id` fica NULO: a coluna nasceu uuid e `produtos.id` é
// TEXT (id do SIGE), então gravar o id do produto ali falha (é o mesmo motivo pelo qual o
// registro do PDV nunca gravou nada — migration
// 2026-12-26-beneficio-segunda-peca-produto-id-texto.sql conserta a coluna). A checagem de
// "já usou" olha só a pessoa (`beneficioJaUsado`), então o carimbo já vale com null.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/ajustar-desconto-40-duas-vendas-26-12.mjs [--aplicar]
import fs from 'node:fs'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const r2 = (n) => Math.round(Number(n) * 100) / 100

const LOJA_TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const DONO = '53431729-852e-4a55-8168-e1241b756407'
const NOTA = 'Desconto de 40% (peça quebrada) — ajuste do dono em 26/12/2026'

const CASOS = [
  {
    numero: 21282,
    vendaId: 'd4196d1f-22f6-48f5-8d41-067d63fd15ce',
    pagamentoId: '940e2574-c1c0-495d-b356-c95a5eacdcb9',
    lancamentoId: '476b4634-76f6-40ee-b21b-20918ced049c',
    itemId: 'df1d13e3-5f2e-4ef5-910c-744bacb33fdf',
    produtoId: '67816b81b8641a6133a20031',
    produto: 'FRONTAL IPHONE 14 PRO MAX PREMIUM OLED DD/AMG',
    pessoaId: '640b32e6866ec3e2ceb2396a',
    pessoaNome: 'SHAKURCELL',
    preco: 303,
    totalNovo: 181.8,
    desconto: 121.2,
    custo: 240,
    pago: true,
    movimentoId: 'f39fca17-300d-442b-b1e9-cfcd87cab834',
    caixaId: 'b5171201-f5e4-4308-9205-f9dde7744169',
  },
  {
    numero: 21193,
    vendaId: '53b37689-75ac-447a-b637-0e54d182133e',
    pagamentoId: 'fa205e55-225d-46fa-8855-4366bd549a3e',
    lancamentoId: '8e962d00-8757-480c-8491-a6e04e4a8ffc',
    itemId: '086c97cf-22b4-4858-8a7a-f98e1bf7f1f1',
    produtoId: '689514805751f67fe354e1e7',
    produto: 'FRONTAL IPHONE 14 PRO MAX PREMIUM INCELL JK',
    pessoaId: '63fdeca9547cd7b7871132f6',
    pessoaNome: 'LOJA CAMPISTA (William Fernandes de Moraes )',
    preco: 199,
    totalNovo: 119.4,
    desconto: 79.6,
    custo: 145.51,
    pago: false,
    movimentoId: null,
    caixaId: null,
  },
]

// ── 1. LER e CONFERIR o estado atual (nada é gravado antes de tudo bater) ─────
const antes = { vendas: [], pagamentos: [], lancamentos: [], movimentos: [], itens: [] }
for (const c of CASOS) {
  const { data: v } = await s.from('vendas').select('*').eq('id', c.vendaId).maybeSingle()
  const { data: pg } = await s.from('pagamentos_venda').select('*').eq('id', c.pagamentoId).maybeSingle()
  const { data: lc } = await s.from('lancamentos').select('*').eq('id', c.lancamentoId).maybeSingle()
  const { data: it } = await s.from('itens_venda').select('*').eq('id', c.itemId).maybeSingle()
  if (!v || !pg || !lc || !it) throw new Error(`#${c.numero}: não achei venda/pagamento/lançamento/item — pare`)
  if (v.numero !== c.numero) throw new Error(`#${c.numero}: número não confere (${v.numero}) — pare`)
  if (v.status !== 'concluida') throw new Error(`#${c.numero}: venda não está concluída (${v.status}) — pare`)
  if (r2(v.total) !== c.preco) throw new Error(`#${c.numero}: total atual ${v.total} não é ${c.preco} — pare`)
  if (Number(v.desconto ?? 0) !== 0) throw new Error(`#${c.numero}: já tem desconto ${v.desconto} — pare`)
  if (r2(pg.valor) !== c.preco) throw new Error(`#${c.numero}: pagamento ${pg.valor} não é ${c.preco} — pare`)
  if (pg.status === 'pago') throw new Error(`#${c.numero}: o pagamento do fiado está como pago — conferir à mão`)
  if (r2(lc.valor) !== c.preco) throw new Error(`#${c.numero}: lançamento ${lc.valor} não é ${c.preco} — pare`)
  if (c.pago && lc.status !== 'pago') throw new Error(`#${c.numero}: esperava fiado PAGO e está ${lc.status} — pare`)
  if (!c.pago && lc.status !== 'pendente') throw new Error(`#${c.numero}: esperava fiado PENDENTE e está ${lc.status} — pare`)
  if (r2(it.preco_unitario) !== c.preco) throw new Error(`#${c.numero}: preço do item ${it.preco_unitario} não é ${c.preco} — pare`)
  if (r2(it.custo_unitario) !== c.custo) throw new Error(`#${c.numero}: custo do item ${it.custo_unitario} não é ${c.custo} — pare`)
  if (it.produto_id !== c.produtoId) throw new Error(`#${c.numero}: produto do item não é o esperado — pare`)
  if (lc.pessoa_id !== c.pessoaId) throw new Error(`#${c.numero}: cliente do lançamento não é o esperado — pare`)

  antes.vendas.push(v); antes.pagamentos.push(pg); antes.lancamentos.push(lc); antes.itens.push(it)

  console.log(`\n#${c.numero} — ${c.pessoaNome} — ${c.produto}`)
  console.log(`  venda: total R$ ${brl(v.total)} | desconto R$ ${brl(v.desconto)} | vendedor ${v.vendedor_nome}`)
  console.log(`  item: preço R$ ${brl(it.preco_unitario)} × ${it.quantidade} = R$ ${brl(it.total_item)} | custo R$ ${brl(it.custo_unitario)}`)
  console.log(`  fiado: R$ ${brl(lc.valor)} | ${lc.status}${lc.forma_pagamento ? ' em ' + lc.forma_pagamento : ''} | pago R$ ${brl(lc.valor_pago)}`)
  console.log(`  DEPOIS: venda R$ ${brl(c.totalNovo)} | desconto R$ ${brl(c.desconto)} | item continua R$ ${brl(it.total_item)} (é assim que o sistema grava desconto)`)
  console.log(`  DEPOIS: abaixo do custo em R$ ${brl(c.custo - c.totalNovo)} (autorizado pelo dono)`)

  if (c.pago) {
    const { data: mv } = await s.from('movimentos_caixa').select('*').eq('id', c.movimentoId).maybeSingle()
    if (!mv) throw new Error(`#${c.numero}: não achei o movimento da baixa (${c.movimentoId}) — pare`)
    if (r2(mv.valor) !== c.preco) throw new Error(`#${c.numero}: movimento de R$ ${mv.valor} não é ${c.preco} — pare`)
    if (mv.tipo !== 'recebimento' || mv.forma_pagamento !== 'PIX') throw new Error(`#${c.numero}: movimento não é recebimento em PIX — pare`)
    if (mv.lancamento_id !== c.lancamentoId) throw new Error(`#${c.numero}: movimento não está ligado a este fiado — pare`)
    antes.movimentos.push(mv)
    console.log(`  movimento da baixa: R$ ${brl(mv.valor)} | ${mv.forma_pagamento} | caixa ${mv.caixa_id} | ${mv.created_at}`)
    console.log(`  DEPOIS: movimento do fiado R$ ${brl(c.totalNovo)} + movimento novo de R$ ${brl(c.desconto)} (sobra que virou crédito) — o PIX do dia segue somando R$ ${brl(c.preco)}`)
    console.log(`  DEPOIS: crédito de R$ ${brl(c.desconto)} para ${c.pessoaNome}`)
  } else {
    console.log('  ninguém pagou: o fiado só desce para R$ ' + brl(c.totalNovo) + ', sem crédito')
  }

  const { data: jaCred } = await s.from('creditos_clientes').select('id, valor, descricao').eq('venda_id', c.vendaId)
  if ((jaCred ?? []).length > 0) throw new Error(`#${c.numero}: já existe crédito para esta venda — pare`)
  const { data: jaBen } = await s.from('beneficios_segunda_peca').select('id').eq('venda_id', c.vendaId)
  if ((jaBen ?? []).length > 0) throw new Error(`#${c.numero}: benefício já registrado para esta venda — pare`)
}

if (!APLICAR) {
  console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar para valer.')
  process.exit(0)
}

// ── 2. BACKUP do antes ───────────────────────────────────────────────────────
const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-desconto-40-vendas-21282-21193-${agora.replace(/[:.]/g, '-')}.json`
const idMovSobra = crypto.randomUUID()
const idCred = crypto.randomUUID()
const idBen1 = crypto.randomUUID()
const idBen2 = crypto.randomUUID()
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Desconto de 40% (peça quebrada) nas vendas #21282 (SHAKURCELL) e #21193 (LOJA CAMPISTA) — Teresópolis',
  antes,
  criados: {
    movimento_sobra_21282: idMovSobra,
    credito_21282: idCred,
    beneficios: [idBen1, idBen2],
  },
  DESFAZER: [
    `delete from movimentos_caixa where id = '${idMovSobra}';`,
    `delete from creditos_clientes where id = '${idCred}';`,
    `delete from beneficios_segunda_peca where id in ('${idBen1}','${idBen2}');`,
    ...antes.vendas.map((v) => `update vendas set total = ${v.total}, desconto = ${v.desconto}, observacoes = ${v.observacoes === null ? 'null' : `'${String(v.observacoes).replace(/'/g, "''")}'`} where id = '${v.id}';`),
    ...antes.pagamentos.map((p) => `update pagamentos_venda set valor = ${p.valor} where id = '${p.id}';`),
    ...antes.lancamentos.map((l) => `update lancamentos set valor = ${l.valor}, valor_pago = ${l.valor_pago}, historico_pagamentos = '${JSON.stringify(l.historico_pagamentos ?? [])}'::jsonb where id = '${l.id}';`),
    ...antes.movimentos.map((m) => `update movimentos_caixa set valor = ${m.valor} where id = '${m.id}';`),
  ].join('\n'),
}, null, 1))
console.log('\nbackup:', arquivo)

// ── 3. GRAVAR ────────────────────────────────────────────────────────────────
for (const c of CASOS) {
  const { error: eV } = await s.from('vendas')
    .update({ total: c.totalNovo, desconto: c.desconto, observacoes: NOTA })
    .eq('id', c.vendaId)
  if (eV) throw new Error(`#${c.numero}: erro ao gravar a venda: ${eV.message}`)

  const { error: eP } = await s.from('pagamentos_venda').update({ valor: c.totalNovo }).eq('id', c.pagamentoId)
  if (eP) throw new Error(`#${c.numero}: erro no pagamento: ${eP.message}`)

  const lanc = antes.lancamentos.find((l) => l.id === c.lancamentoId)
  const hist = Array.isArray(lanc.historico_pagamentos) ? lanc.historico_pagamentos : []
  const patchLanc = c.pago
    ? {
        valor: c.totalNovo,
        valor_pago: c.totalNovo,
        historico_pagamentos: hist.map((h) => ({ ...h, valor: c.totalNovo })),
      }
    : { valor: c.totalNovo }
  const { error: eL } = await s.from('lancamentos').update(patchLanc).eq('id', c.lancamentoId)
  if (eL) throw new Error(`#${c.numero}: erro no fiado: ${eL.message}`)

  if (c.pago) {
    const { error: eM } = await s.from('movimentos_caixa').update({ valor: c.totalNovo }).eq('id', c.movimentoId)
    if (eM) throw new Error(`#${c.numero}: erro no movimento da baixa: ${eM.message}`)

    const { error: eS } = await s.from('movimentos_caixa').insert({
      id: idMovSobra,
      caixa_id: c.caixaId,
      tipo: 'recebimento',
      motivo: `Sobra do PIX de ${c.pessoaNome} (venda #${c.numero}) — virou crédito`,
      forma_pagamento: 'PIX',
      valor: c.desconto,
      lancamento_id: null,
      origem: 'correcao',
    })
    if (eS) throw new Error(`#${c.numero}: erro no movimento da sobra: ${eS.message}`)

    const { error: eC } = await s.from('creditos_clientes').insert({
      id: idCred,
      pessoa_id: c.pessoaId,
      pessoa_nome: c.pessoaNome,
      valor: c.desconto,
      tipo: 'credito',
      descricao: `Desconto de 40% peça quebrada — sobra paga na venda #${c.numero}`,
      venda_id: c.vendaId,
      loja_id: LOJA_TERE,
    })
    if (eC) throw new Error(`#${c.numero}: erro no crédito: ${eC.message}`)
  }

  const { error: eB } = await s.from('beneficios_segunda_peca').insert({
    id: c.numero === 21282 ? idBen1 : idBen2,
    pessoa_id: c.pessoaId,
    produto_id: null, // coluna é uuid e o id do produto é TEXT (SIGE) — ver a migration do cabeçalho
    venda_id: c.vendaId,
    loja_id: LOJA_TERE,
    percentual: 40,
    valor: c.desconto,
    criado_por: DONO,
  })
  if (eB) throw new Error(`#${c.numero}: erro ao registrar o benefício: ${eB.message}`)
}

// ── 4. CONFERIR o depois ─────────────────────────────────────────────────────
console.log('\n── DEPOIS ──')
for (const c of CASOS) {
  const { data: v } = await s.from('vendas').select('numero, total, desconto, observacoes').eq('id', c.vendaId).maybeSingle()
  const { data: pgs } = await s.from('pagamentos_venda').select('valor, taxa, status').eq('venda_id', c.vendaId)
  const { data: lc } = await s.from('lancamentos').select('valor, valor_pago, status, forma_pagamento, historico_pagamentos').eq('id', c.lancamentoId).maybeSingle()
  const somaPag = (pgs ?? []).reduce((t, p) => t + Number(p.valor || 0) + Number(p.taxa || 0), 0)
  console.log(`#${v.numero}: venda R$ ${brl(v.total)} | desconto R$ ${brl(v.desconto)} | pagamentos somam R$ ${brl(somaPag)} | fiado R$ ${brl(lc.valor)} (${lc.status}${lc.forma_pagamento ? ', ' + lc.forma_pagamento : ''}) pago R$ ${brl(lc.valor_pago)}`)
  if (Math.abs(somaPag - Number(v.total)) > 0.005) throw new Error(`#${v.numero}: pagamentos não fecham com a venda — conferir`)
  if (Math.abs(Number(lc.valor) - Number(v.total)) > 0.005) throw new Error(`#${v.numero}: fiado não fecha com a venda — conferir`)
}
const { data: cred } = await s.from('creditos_clientes').select('id, pessoa_nome, valor, tipo, descricao, loja_id').eq('id', idCred).maybeSingle()
console.log('crédito criado:', JSON.stringify(cred))
const { data: movs } = await s.from('movimentos_caixa').select('id, tipo, forma_pagamento, valor, motivo, lancamento_id, origem').eq('caixa_id', 'b5171201-f5e4-4308-9205-f9dde7744169').in('id', ['f39fca17-300d-442b-b1e9-cfcd87cab834', idMovSobra])
for (const m of movs ?? []) console.log('movimento:', JSON.stringify(m))
const { data: bens } = await s.from('beneficios_segunda_peca').select('*').eq('loja_id', LOJA_TERE).order('created_at', { ascending: false }).limit(2)
console.log('benefícios registrados:', JSON.stringify(bens))
