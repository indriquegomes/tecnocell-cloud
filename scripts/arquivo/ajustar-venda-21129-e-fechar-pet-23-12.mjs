// AJUSTA A VENDA #21129 (VITOR HUGO DE JESUS — carregador A'Gold, 23/12 18:10) e FECHA O
// CAIXA DE PETRÓPOLIS DE 23/12/2026 (caixa b748c1d0, aberto 23/12 07:56) —
// pedido do dono em 24/12 ("o de pet pode fazer as alterações").
//
// 1. A venda #21129 foi lançada por R$ 12,50 em PIX e o comprovante do cliente é de
//    R$ 12,90 (23/12 18:09, VITOR HUGO DE JESUS BRITES). Total, item, pagamento e recebível
//    passam para R$ 12,90. (Eram R$ 0,40 a mais no comprovante.)
// 2. Fecha o caixa com o valor esperado da gaveta (a loja não informou contagem diferente),
//    mesma régua do botão "Fechar caixa": confere retirada em dinheiro sem destino, calcula o
//    esperado pelo RPC, roda o PIX do dia e grava o rastro em pix_resolucao.
//    No PIX do dia: J V M / JOAO VITOR e STOR ONE são conta própria; R$ 141,50 é um PIX que o
//    cliente JOSÉ ANTÔNIO RODRIGUES PICCOLI mandou para a chave da ZL (FERNANDES DA SILVA
//    REPRESENTACAO COMERCIAL, doc 17.966.582/0001-68) — abate na dívida da ZL, como manda a
//    regra do PIX do cliente ao fornecedor.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/ajustar-venda-21129-e-fechar-pet-23-12.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { resolverPixDoDia } from '@/lib/pix-do-dia'
import { abaterNaDivida } from '@/lib/abater-divida'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const CAIXA = 'b748c1d0-7a13-43a0-b442-e7dcec08e29c'
const VENDA_21129 = 'e2ab1409-9906-4d3d-b9dc-288a7de26b29'
const ITEM_21129 = '41dafa19-d3ae-451d-8588-e02f07f10e13'
const PAG_21129 = '118e9389-f17d-4a99-83ec-b83628b2b908'
const LANC_21129 = 'c4b8c924-55df-435c-b122-6e1265694be2'

const { data: caixa } = await s.from('caixas').select('id, loja_id, status, valor_abertura, aberto_em, fechado_em').eq('id', CAIXA).maybeSingle()
if (!caixa) throw new Error('caixa não existe')
if (caixa.status !== 'aberto') throw new Error('caixa já está ' + caixa.status)
const { data: venda } = await s.from('vendas').select('id, numero, total, status').eq('id', VENDA_21129).maybeSingle()
const { data: item } = await s.from('itens_venda').select('id, preco_unitario, total_item').eq('id', ITEM_21129).maybeSingle()
const { data: pag } = await s.from('pagamentos_venda').select('id, valor').eq('id', PAG_21129).maybeSingle()
const { data: lanc } = await s.from('lancamentos').select('id, valor, valor_pago, status').eq('id', LANC_21129).maybeSingle()
console.log('caixa:', JSON.stringify(caixa))
console.log('venda #21129:', JSON.stringify(venda), '| item:', JSON.stringify(item), '| pagamento:', JSON.stringify(pag), '| recebível:', JSON.stringify(lanc))

const { data: semDestino } = await s.from('movimentos_caixa')
  .select('valor, motivo, tipo').eq('caixa_id', CAIXA).is('lancamento_id', null)
  .in('tipo', ['retirada', 'sangria']).ilike('forma_pagamento', '%dinheiro%')
const totalSemDestino = (semDestino ?? []).reduce((t, m) => t + Number(m.valor ?? 0), 0)
if (totalSemDestino > 0.005) throw new Error(`saíram R$ ${brl(totalSemDestino)} sem destino — pare`)

const { data: esperadoRpc, error: erroEsp } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
if (erroEsp) throw new Error('calcular_valor_esperado: ' + erroEsp.message)
const valorEsperado = Number(esperadoRpc) || 0
console.log('esperado (RPC): R$', brl(valorEsperado), '| a loja não informou contagem diferente — fecha com o esperado')

const destinos = await resolverPixDoDia(s, caixa.loja_id, caixa.aberto_em)
console.log('\nPIX do dia:')
for (const d of destinos) console.log(`  ${d.nome} | R$ ${brl(d.total)} | ${d.comprovantes} comprovante(s) | conta própria: ${d.propria} | fornecedor: ${d.fornecedorNome ?? '—'}`)
const paraFornecedor = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
console.log('fornecedores a abater:', paraFornecedor.length)

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fechar-caixa-pet-23-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  caixa_antes: caixa,
  venda_21129: venda, item_21129: item, pagamento_21129: pag, lancamento_21129: lanc,
  valor_esperado: valorEsperado,
  destinos_pix: destinos,
  DESFAZER: `update vendas set total=12.5 where id='${VENDA_21129}'; update itens_venda set preco_unitario=12.5, total_item=12.5 where id='${ITEM_21129}'; update pagamentos_venda set valor=12.5 where id='${PAG_21129}'; update lancamentos set valor=12.5, valor_pago=12.5 where id='${LANC_21129}'; update caixas set status='aberto', valor_fechamento=null, obs_fechamento=null, fechado_em=null, pix_resolucao=null where id='${CAIXA}'`,
}, null, 1))

// 1. venda #21129: 12,50 -> 12,90
{
  const e1 = await s.from('vendas').update({ total: 12.9 }).eq('id', VENDA_21129)
  if (e1.error) throw new Error('vendas: ' + e1.error.message)
  const e2 = await s.from('itens_venda').update({ preco_unitario: 12.9, total_item: 12.9 }).eq('id', ITEM_21129)
  if (e2.error) throw new Error('itens_venda: ' + e2.error.message)
  const e3 = await s.from('pagamentos_venda').update({ valor: 12.9 }).eq('id', PAG_21129)
  if (e3.error) throw new Error('pagamentos_venda: ' + e3.error.message)
  const e4 = await s.from('lancamentos').update({ valor: 12.9, valor_pago: 12.9, updated_at: agora }).eq('id', LANC_21129)
  if (e4.error) throw new Error('lancamentos: ' + e4.error.message)
  console.log('1. venda #21129 passou de R$ 12,50 para R$ 12,90')
}

// 2. fecha o caixa
const obs = 'Fechado em 24/12 com a contagem igual ao valor esperado da gaveta (R$ '
  + brl(valorEsperado) + '): a loja não informou contagem diferente. A conferência do PIX do dia ficou em R$ 66,00 '
  + 'de PIX lançado sem comprovante — é a venda #20978 (bateria Motorola G73, 12:50, do IGOR PAULINO ROCHA), '
  + 'devolvida às 12:52 com crédito de R$ 66,00 para o cliente; falta o comprovante ou a confirmação de que não houve pagamento. '
  + 'Explicação na área de trabalho (explicacao-pix-petropolis-23-12-2026.txt).'

const { error: errFechar } = await s.from('caixas').update({
  status: 'fechado', valor_fechamento: valorEsperado, obs_fechamento: obs, fechado_em: agora,
}).eq('id', CAIXA).eq('status', 'aberto')
if (errFechar) throw new Error('fechar caixa: ' + errFechar.message)
console.log('2. caixa fechado com R$', brl(valorEsperado))

const registro = { janela: { de: caixa.aberto_em, ate: agora }, fornecedores: [], contaPropria: [], naoIdentificado: { total: 0, comprovantes: 0 }, naoAbatido: 0 }
for (const d of destinos) {
  if (d.propria) { registro.contaPropria.push({ nome: d.nome, total: d.total, comprovantes: d.comprovantes }); continue }
  if (!d.fornecedorId) {
    registro.naoIdentificado.total = Math.round((registro.naoIdentificado.total + d.total) * 100) / 100
    registro.naoIdentificado.comprovantes += d.comprovantes
  }
}
const desdeMs = new Date(caixa.aberto_em).getTime()
const mesDaSessao = new Date(caixa.aberto_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01'
for (const d of paraFornecedor) {
  const { data: notas } = await s.from('lancamentos')
    .select('historico_pagamentos').eq('tipo', 'pagar').eq('pessoa_id', d.fornecedorId).gte('data_vencimento', mesDaSessao)
  const jaAbatido = (notas ?? []).reduce((t, n) => {
    const hist = Array.isArray(n.historico_pagamentos) ? n.historico_pagamentos : []
    return t + hist.filter((h) => h.forma === 'PIX do cliente ao fornecedor' && new Date(h.data).getTime() >= desdeMs)
      .reduce((x, h) => x + Number(h.valor ?? 0), 0)
  }, 0)
  const falta = Math.round((d.total - jaAbatido) * 100) / 100
  if (falta <= 0.005) {
    registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round(jaAbatido * 100) / 100, credito: 0, comprovantes: d.comprovantes })
    continue
  }
  const r = await abaterNaDivida(s, d.fornecedorNome ?? d.nome, caixa.loja_id, falta,
    `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa)`, 'PIX do cliente ao fornecedor', d.fornecedorId)
  if (!r.ok) {
    console.error('baixa automática falhou para', d.fornecedorNome, r.erro)
    registro.naoAbatido = Math.round((registro.naoAbatido + falta) * 100) / 100
    continue
  }
  console.log('   abatido', d.fornecedorNome, 'R$', brl(falta), '| crédito R$', brl(r.credito))
  registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round((falta - r.credito) * 100) / 100, credito: r.credito, comprovantes: d.comprovantes })
}
const { error: errRastro } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', CAIXA)
if (errRastro) throw new Error('gravar pix_resolucao: ' + errRastro.message)

const { data: depois } = await s.from('caixas').select('status, valor_fechamento, fechado_em, pix_resolucao').eq('id', CAIXA).maybeSingle()
console.log('\ndepois:', JSON.stringify({ status: depois?.status, fechamento: depois?.valor_fechamento, fechado_em: depois?.fechado_em }))
console.log('pix_resolucao:', JSON.stringify(depois?.pix_resolucao))
console.log('backup + DESFAZER:', arquivo)
