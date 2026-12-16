// CONSERTA as vendas do DENILSON PEÇAS em 16/12 (caixa d4ff808a, Teresópolis), como o dono
// autorizou:
//   1. cancela a venda #19646 (R$ 87,00 em PIX, frontal ONE FUSION) — foi lançada com
//      87,00 e o comprovante das 16:30:31 é de R$ 72,00;
//   2. cancela a venda #19647 (R$ 117,00 — frontal 87 + placa 30): estava concluída com o
//      a receber cancelado, então o estoque saiu e não ficou dinheiro nem dívida;
//   3. baixa R$ 72,00 do fiado #19656 em PIX (com o comprovante das 16:30:31), deixando os
//      R$ 15,00 da placa conector ONE FUSION em aberto.
// Usa os RPCs do app: cancelar_venda e receber_fiado_reais.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node scripts/arquivo/consertar-denilson-pecas-16-12.mjs [--aplicar]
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

const CAIXA = 'd4ff808a-6275-4bf8-8d3a-3db3d19e8732'
const LOJA = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const CONTA_PIX = '24bff81f-9728-4e10-9b1b-9aad26a2952d'
const FIADO = 'ababc6d4-251b-4494-a836-49bd532cd1ea'   // A Receber — Fiado #19656 (R$ 87,00)
const VENDA_CANCELAR = ['b45e70e6-435e-4ae8-a849-37b34424b2e5', 'c2cb5172-07b3-401d-a6e0-f271035a3189'] // #19646, #19647
const VALOR_PIX = 72
const QUANDO_SP = '2026-12-16T16:30:31-03:00'
const QUANDO_ISO = new Date(QUANDO_SP).toISOString()

const { data: c } = await s.from('caixas').select('id, status, aberto_em, loja_id').eq('id', CAIXA).maybeSingle()
if (!c || c.status !== 'aberto') { console.error('caixa não está aberto:', c?.status); process.exit(1) }
const { data: rpcAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })

const vendas = []
for (const id of VENDA_CANCELAR) {
  const { data: v } = await s.from('vendas').select('*').eq('id', id).maybeSingle()
  const { data: it } = await s.from('itens_venda').select('*').eq('venda_id', id)
  const { data: pv } = await s.from('pagamentos_venda').select('*').eq('venda_id', id)
  const { data: l } = await s.from('lancamentos').select('*').eq('venda_id', id)
  vendas.push({ venda: v, itens: it ?? [], pagamentos: pv ?? [], lancamentos: l ?? [] })
  console.log(`vencida a cancelar: #${v?.numero} | R$ ${brl(v?.total)} | ${v?.status} | ${sp(v?.created_at)} | itens ${(it ?? []).map((i) => `${i.quantidade}x ${brl(i.preco_unitario)}`).join(' + ')} | recebível ${(l ?? []).map((x) => `${x.status} ${brl(x.valor)}`).join(', ')}`)
}
const { data: fiado } = await s.from('lancamentos').select('*').eq('id', FIADO).maybeSingle()
console.log(`\nfiado #19656: R$ ${brl(fiado?.valor)} | pago ${brl(fiado?.valor_pago ?? 0)} | ${fiado?.status} | ${fiado?.pessoa_nome}`)
console.log(`baixa que vou lançar: R$ ${brl(VALOR_PIX)} em PIX (comprovante das ${sp(QUANDO_SP)}) → sobra R$ ${brl(Number(fiado?.valor ?? 0) - VALOR_PIX)} em aberto`)
console.log('esperado da gaveta hoje:', brl(rpcAntes), '(dinheiro — PIX não mexe)')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, caixa: c, antes: { vendas, fiado }, DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-conserto-denilson-pecas-16-12-${agora.replace(/[:.]/g, '-')}.json`

// 1 e 2) cancela as duas vendas pelo RPC do app (devolve estoque, reverte recebíveis)
for (const { venda } of vendas) {
  const { data: r, error } = await s.rpc('cancelar_venda', {
    p_venda_id: venda.id,
    p_motivo: `Venda lançada a mais — DENILSON PEÇAS (correção do caixa de 16/12)`,
  })
  if (error) throw new Error(`cancelar_venda #${venda.numero}: ${error.message}`)
  console.log(`cancelada #${venda.numero}:`, JSON.stringify(r))
  backup.desfazer_cancelamento = backup.desfazer_cancelamento ?? []
  backup.desfazer_cancelamento.push({ numero: venda.numero, resultado: r })
}

// 3) baixa 72,00 do fiado #19656 em PIX
{
  const { data: rpc, error } = await s.rpc('receber_fiado_reais', {
    p_lancamento_id: FIADO,
    p_valor: VALOR_PIX,
    p_forma: 'PIX',
    p_historico: [{ valor: VALOR_PIX, forma: 'PIX', data: QUANDO_ISO }],
    p_conta_id: CONTA_PIX,
    p_loja_id: LOJA,
  })
  if (error) throw new Error('receber_fiado_reais: ' + error.message)
  console.log('baixa do fiado #19656:', JSON.stringify(rpc))
  const { data: mov, error: eMov } = await s.from('movimentos_caixa').insert({
    caixa_id: CAIXA, tipo: 'recebimento', motivo: 'Fiado recebido — DENILSON PEÇAS',
    forma_pagamento: 'PIX', valor: VALOR_PIX, lancamento_id: FIADO, origem: 'pdv', created_at: QUANDO_ISO,
  }).select('id, tipo, valor, forma_pagamento, motivo, created_at').maybeSingle()
  if (eMov) throw new Error('movimento do recebimento: ' + eMov.message)
  backup.depois = { rpc, movimento: mov }
  console.log('movimento no caixa:', JSON.stringify(mov))
}
backup.DESFAZER = {
  'venddas canceladas': 'restaurar cada venda de "antes.vendas" (status, pagamentos, lançamentos) e o estoque dos itens conforme "antes.vendas[].itens"',
  'baixa do fiado': `apagar o movimento novo e devolver o fiado ${FIADO} ao estado de antes.fiado`,
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

console.log('\nbackup + DESFAZER:', arquivo)
console.log('fiado agora:', JSON.stringify((await s.from('lancamentos').select('valor, valor_pago, status, forma_pagamento').eq('id', FIADO).maybeSingle()).data))
for (const { venda } of vendas) {
  const { data: v } = await s.from('vendas').select('numero, status').eq('id', venda.id).maybeSingle()
  console.log(`#${v?.numero} agora:`, v?.status)
}
