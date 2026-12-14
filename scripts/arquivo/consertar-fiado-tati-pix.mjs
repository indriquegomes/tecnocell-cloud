// CONSERTA o fiado da Tati cell (R$ 50,00) que foi baixado como VALE-CRÉDITO quando a
// cliente pagou em PIX na chave do fornecedor (comprovante no grupo de Teresópolis).
//
// O que estava errado:
//   - às 12:47:40 a baixa do fiado #18963 saiu com forma "Vale Crédito": consumiu R$ 50,00
//     do crédito da cliente (créditos 2200ddbb) e criou a despesa "Vale crédito usado — Tati
//     cell" (lançamento 7d9ca6f2);
//   - às 12:51:06 chegou o comprovante de R$ 50,00 da TATIANA CORREA FLORES para a STOR ONE
//     LTDA (H2O) no grupo de Teresópolis — o dinheiro foi para o fornecedor, não para o
//     crédito dela;
//   - por isso o R$ 50,00 não aparecia no PIX do fechamento de caixa (o caixa só vê PIX de
//     venda e de fiado recebido em PIX).
//
// O que faz, com backup e DESFAZER:
//   1. apaga o uso de crédito 2200ddbb (o saldo dela volta a R$ 77,00);
//   2. apaga a despesa "Vale crédito usado — Tati cell" (7d9ca6f2);
//   3. devolve o fiado #18963 para pendente e baixa de novo em PIX, pelo RPC do app
//      (`receber_fiado_reais`), com o mesmo instante 12:47:40;
//   4. grava o recebimento de R$ 50,00 em PIX no caixa aberto de Teresópolis (é assim que
//      todo fiado recebido em PIX entra — motivo "Fiado recebido — Tati cell", origem pdv);
//   5. no fechamento, o bloco "PIX do dia" passa a abater os R$ 50,00 na nota do H2O.
//
// DRY por padrão. Grava só com `--aplicar`.
// Uso: node scripts/arquivo/consertar-fiado-tati-pix.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

const FIADO = 'a3996ff9-6fdc-4e90-b1a7-7780045e20f1'
const DESPESA_VALE = '7d9ca6f2-1df4-457d-a587-e02bd4de0e96'
const CREDITO_USO = '2200ddbb-4e17-487c-b30f-738f21ae90f8'
const CLIENTE = 'b3cd5f88-59d1-4a23-ad69-519b80523e37'   // Tati cell
const LOJA = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const CONTA_PIX = '24bff81f-9728-4e10-9b1b-9aad26a2952d' // Conta Principal Petrópolis (PagBank)
const CAIXA = 'c98bee9f-1589-49b4-a833-639b77ad6a69'
const VALOR = 50
const QUANDO = '2026-12-14T12:47:40-03:00'
const QUANDO_ISO = '2026-12-14T15:47:40.000000+00:00'

const saldo = async () => {
  const { data } = await s.from('creditos_clientes').select('valor, tipo').eq('pessoa_id', CLIENTE).eq('loja_id', LOJA)
  return (data ?? []).reduce((t, c) => t + (c.tipo === 'uso' || c.tipo === 'estorno' ? -Number(c.valor) : Number(c.valor)), 0)
}

const { data: fiado, error: e1 } = await s.from('lancamentos').select('*').eq('id', FIADO).maybeSingle()
if (e1) throw new Error(e1.message)
if (!fiado) { console.error('fiado não encontrado'); process.exit(1) }
if (fiado.loja_id !== LOJA) { console.error('ABORTADO: fiado de outra loja', fiado.loja_id); process.exit(1) }
const { data: desp } = await s.from('lancamentos').select('*').eq('id', DESPESA_VALE).maybeSingle()
const { data: uso } = await s.from('creditos_clientes').select('*').eq('id', CREDITO_USO).maybeSingle()
const { data: movsAntes } = await s.from('movimentos_caixa').select('*').eq('lancamento_id', FIADO)

console.log('=== FIADO ===')
console.log(JSON.stringify({ id: fiado.id, valor: fiado.valor, valor_pago: fiado.valor_pago, status: fiado.status,
  forma: fiado.forma_pagamento, conta: fiado.conta_id, loja: fiado.loja_id, pessoa: fiado.pessoa_nome,
  hist: fiado.historico_pagamentos, desc: fiado.descricao }, null, 1))
console.log('despesa do vale:', desp ? `R$ ${brl(desp.valor)} | ${desp.descricao} | ${desp.status}` : 'não existe')
console.log('uso de crédito:', uso ? `R$ ${brl(uso.valor)} | ${uso.descricao}` : 'não existe')
console.log('movimentos do caixa ligados ao fiado:', (movsAntes ?? []).length)
console.log('saldo de crédito da Tati cell hoje: R$', brl(await saldo()), '→ depois do conserto: R$ 77,00')

console.log('\n=== AÇÃO ===')
console.log('1) apagar o uso de crédito 2200ddbb (R$ 50,00) — o crédito dela volta a R$ 77,00')
console.log('2) apagar a despesa "Vale crédito usado — Tati cell" R$ 50,00')
console.log('3) devolver o fiado #18963 para pendente e baixar de novo em PIX (R$ 50,00, 12:47:40)')
console.log('4) gravar o recebimento de R$ 50,00 em PIX no caixa de Teresópolis (Fiado recebido — Tati cell)')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = {
  feitoEm: agora,
  motivo: 'fiado R$ 50,00 da Tati cell baixado como vale-crédito; o pagamento foi PIX na chave do fornecedor (comprovante 12:51:06)',
  antes: { fiado, despesa_vale: desp ?? null, credito_uso: uso ?? null, movimentos_caixa: movsAntes ?? [] },
  depois: {},
  DESFAZER: {
    '1': `apagar o movimento de caixa criado (ver depois.movimento_id)`,
    '2': `devolver o fiado ${FIADO} ao estado de "antes.fiado" (valor_pago, status, forma_pagamento, conta_id, historico_pagamentos)`,
    '3': `reinserir em creditos_clientes o registro de "antes.credito_uso"`,
    '4': `reinserir em lancamentos a linha de "antes.despesa_vale"`,
  },
}
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-conserto-fiado-tati-pix-${agora.replace(/[:.]/g, '-')}.json`

// 1) tira o uso de crédito
if (uso) {
  const { error } = await s.from('creditos_clientes').delete().eq('id', CREDITO_USO)
  if (error) throw new Error('não apagou o uso de crédito: ' + error.message)
}
// 2) tira a despesa do vale
if (desp) {
  const { error } = await s.from('lancamentos').delete().eq('id', DESPESA_VALE)
  if (error) throw new Error('não apagou a despesa do vale: ' + error.message)
}
// 3) devolve o fiado ao estado pendente
{
  const { error } = await s.from('lancamentos').update({
    valor_pago: 0, status: 'pendente', forma_pagamento: null, conta_id: null,
    data_pagamento: null, historico_pagamentos: [], updated_at: agora,
  }).eq('id', FIADO)
  if (error) throw new Error('não devolveu o fiado para pendente: ' + error.message)
}
// 3b) baixa em PIX pelo RPC do app
const { data: rpc, error: eRpc } = await s.rpc('receber_fiado_reais', {
  p_lancamento_id: FIADO,
  p_valor: VALOR,
  p_forma: 'PIX',
  p_historico: [{ valor: VALOR, forma: 'PIX', data: QUANDO_ISO }],
  p_conta_id: CONTA_PIX,
  p_loja_id: LOJA,
})
if (eRpc) throw new Error('RPC receber_fiado_reais falhou: ' + eRpc.message + ' — o fiado está pendente e sem a despesa do vale; rode o backup para voltar')

// 4) movimento no caixa (mesmo formato do registrarNoCaixa do app)
const { data: mov, error: eMov } = await s.from('movimentos_caixa').insert({
  caixa_id: CAIXA,
  tipo: 'recebimento',
  motivo: 'Fiado recebido — Tati cell',
  forma_pagamento: 'PIX',
  valor: VALOR,
  lancamento_id: FIADO,
  origem: 'pdv',
  created_at: QUANDO,
}).select('id, tipo, valor, forma_pagamento, motivo, created_at').maybeSingle()
if (eMov) throw new Error('recebimento do fiado não foi gravado no caixa: ' + eMov.message)

backup.depois = { rpc, movimento: mov }
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

console.log('\n=== FEITO ===')
console.log('RPC:', JSON.stringify(rpc))
console.log('movimento do caixa:', JSON.stringify(mov))
console.log('backup + DESFAZER:', arquivo)

// conferência
const { data: fim } = await s.from('lancamentos').select('valor, valor_pago, status, forma_pagamento, conta_id, historico_pagamentos, data_pagamento').eq('id', FIADO).maybeSingle()
console.log('\nfiado agora:', JSON.stringify(fim, null, 1))
console.log('saldo de crédito da Tati cell agora: R$', brl(await saldo()))
const { data: rpcEsperado } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('esperado da gaveta (não muda, era PIX):', rpcEsperado)
const { data: pixMovs } = await s.from('movimentos_caixa').select('valor').eq('caixa_id', CAIXA).eq('tipo', 'recebimento').ilike('forma_pagamento', '%pix%')
console.log('recebimentos em PIX no caixa agora: R$', brl((pixMovs ?? []).reduce((t, m) => t + Number(m.valor ?? 0), 0)))
