// CONSERTA A CONFERÊNCIA DO PIX DO CAIXA DE PETRÓPOLIS (23/12/2026, caixa b748c1d0) —
// pedido da loja repassado pelo dono: venda #21080 (JOHNNI LEVI) de 254,00 que devia ser
// 229,00, e os "outros 11" que ninguém achava o erro.
//
// Três correções, todas com causa achada nos dados:
//   1. COMPROVANTE DE R$ 353,00 (67.092.933 K. S. P.) contado DUAS VEZES: o mesmo PIX foi
//      lido com dois IDs — `...Ur9l5Wl71n` (L minúsculo) às 08:03 e `...Ur9l5WI71n` às 08:07
//      e 08:13. O dedup por ID não pegou o primeiro. O ID da linha das 08:03 passa para o
//      ID certo e o app conta uma vez só. (Eram 353,00 a mais na soma dos comprovantes.)
//   2. VENDA #21080 (JOHNNI LEVI SOUZA RODRIGUES DOS SANTOS): lançada 254,00 em PIX e o
//      comprovante dele é de R$ 229,00 (23/12 16:43). Total, item, pagamento e recebível
//      passam para 229,00. (Eram 25,00 a mais no PIX lançado.)
//   3. VENDA #20982 (IGOR PAULINO ROCHA, frontal Redmi 9T, R$ 55,00): foi quitada em VALE
//      CRÉDITO usando 55,00 do crédito que ele ganhou devolvendo a bateria (#20978, R$ 66,00,
//      às 12:52) — só que o cliente pagou esses R$ 55,00 por PIX às 12:53 (comprovante no
//      grupo) e o PIX dele não tinha lançamento. Pagamento passa para PIX, o uso do crédito
//      é desfeito (saldo dele volta de R$ 11,00 para R$ 66,00) e o "Vale crédito usado"
//      de R$ 55,00 é apagado.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/consertar-pix-pet-23-12.mjs [--aplicar]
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

const COMP_353 = '01004d72-6100-453b-8c61-1f500a542be1'   // 08:03 com o ID lido errado
const ID_CERTO = 'E181895472026122222290Ur9l5WI71n'
const VENDA_21080 = '78d15ffc-2dd6-4ca5-96ea-44249b6e3955'
const ITEM_21080 = 'de0159e8-5213-44c0-9747-169d39eec258'
const LANC_21080 = '0e8feb65-3df9-4421-af4e-23dc4cf0f174'
const PAG_20982 = '6fe0eb11-ca69-47f4-ba6f-2034b14bb5eb'
const LANC_VALE_IGOR = 'c93dc362-19e0-435f-8943-7b3782837d7a'
const CREDITO_USO = '807b5f9e-e829-4258-bfc7-4b517f441f5c'
const IGOR = '13f4f7b1-3053-47c1-a0c7-3281552ea538'
const LOJA_PET = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
const FP_PIX = 'FP003'

const { data: comp } = await s.from('comprovantes_pix').select('id, valor, status, transacao_id, pagador').eq('id', COMP_353).maybeSingle()
const { data: venda } = await s.from('vendas').select('id, numero, total, desconto, status').eq('id', VENDA_21080).maybeSingle()
const { data: item } = await s.from('itens_venda').select('id, produto_id, quantidade, preco_unitario, total_item').eq('id', ITEM_21080).maybeSingle()
const { data: pag21080 } = await s.from('pagamentos_venda').select('id, valor, forma_pagamento_id, status').eq('venda_id', VENDA_21080)
const { data: lanc21080 } = await s.from('lancamentos').select('id, descricao, valor, valor_pago, status').eq('id', LANC_21080).maybeSingle()
const { data: pag20982 } = await s.from('pagamentos_venda').select('id, valor, forma_pagamento_id, status').eq('id', PAG_20982).maybeSingle()
const { data: lancVale } = await s.from('lancamentos').select('id, descricao, valor, status').eq('id', LANC_VALE_IGOR).maybeSingle()
const { data: credito } = await s.from('creditos_clientes').select('id, tipo, valor, descricao').eq('id', CREDITO_USO).maybeSingle()
const { data: creditos } = await s.from('creditos_clientes').select('id, tipo, valor').eq('pessoa_id', IGOR).eq('loja_id', LOJA_PET)
const saldo = (creditos ?? []).reduce((t, c) => t + (['uso', 'estorno'].includes(c.tipo) ? -Number(c.valor) : Number(c.valor)), 0)

console.log('1. comprovante 353,00:', JSON.stringify(comp))
console.log('   ID correto (das linhas 08:07 e 08:13):', ID_CERTO)
console.log('2. venda #21080:', JSON.stringify(venda), '| item:', JSON.stringify(item), '| pagamentos:', JSON.stringify(pag21080), '| recebível:', JSON.stringify(lanc21080))
console.log('3. pagamento da #20982:', JSON.stringify(pag20982), '| vale usado:', JSON.stringify(lancVale), '| uso do crédito:', JSON.stringify(credito))
console.log('   saldo de crédito do IGOR hoje: R$', brl(saldo))

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-pix-pet-23-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  comprovante_antes: comp, id_correto: ID_CERTO,
  venda_21080: venda, item_21080: item, pagamentos_21080: pag21080, lancamento_21080: lanc21080,
  pagamento_20982: pag20982, lancamento_vale_igor: lancVale, credito_uso: credito,
  DESFAZER: `update comprovantes_pix set transacao_id='${comp?.transacao_id}' where id='${COMP_353}'; update vendas set total=254 where id='${VENDA_21080}'; update itens_venda set preco_unitario=254, total_item=254 where id='${ITEM_21080}'; update pagamentos_venda set valor=254 where venda_id='${VENDA_21080}'; update lancamentos set valor=254, valor_pago=254 where id='${LANC_21080}'; update pagamentos_venda set forma_pagamento_id='FP_VALE', status='vale' where id='${PAG_20982}'; reinserir lancamento_vale_igor e credito_uso do backup`,
}, null, 1))

// 1. ID do comprovante de 353,00
{
  const { error } = await s.from('comprovantes_pix').update({ transacao_id: ID_CERTO }).eq('id', COMP_353)
  if (error) throw new Error('comprovante 353,00: ' + error.message)
  console.log('1. ID do comprovante de R$ 353,00 corrigido (conta uma vez só)')
}

// 2. venda #21080: 254,00 -> 229,00
{
  const e1 = await s.from('vendas').update({ total: 229 }).eq('id', VENDA_21080)
  if (e1.error) throw new Error('vendas: ' + e1.error.message)
  const e2 = await s.from('itens_venda').update({ preco_unitario: 229, total_item: 229 }).eq('id', ITEM_21080)
  if (e2.error) throw new Error('itens_venda: ' + e2.error.message)
  const e3 = await s.from('pagamentos_venda').update({ valor: 229 }).eq('venda_id', VENDA_21080)
  if (e3.error) throw new Error('pagamentos_venda: ' + e3.error.message)
  const e4 = await s.from('lancamentos').update({ valor: 229, valor_pago: 229, updated_at: agora }).eq('id', LANC_21080)
  if (e4.error) throw new Error('lancamentos: ' + e4.error.message)
  console.log('2. venda #21080 passou de 254,00 para 229,00 (total, item, pagamento e recebível)')
}

// 3. #20982 de vale-crédito para PIX + devolve o crédito do IGOR
{
  const e1 = await s.from('pagamentos_venda').update({ forma_pagamento_id: FP_PIX, status: 'pago' }).eq('id', PAG_20982)
  if (e1.error) throw new Error('pagamento 20982: ' + e1.error.message)
  const e2 = await s.from('lancamentos').delete().eq('id', LANC_VALE_IGOR)
  if (e2.error) throw new Error('apagar vale crédito usado: ' + e2.error.message)
  const e3 = await s.from('creditos_clientes').delete().eq('id', CREDITO_USO)
  if (e3.error) throw new Error('apagar uso do crédito: ' + e3.error.message)
  console.log('3. venda #20982 passou para PIX e o uso de R$ 55,00 do crédito do IGOR foi desfeito')
}

const { data: creditosDepois } = await s.from('creditos_clientes').select('id, tipo, valor').eq('pessoa_id', IGOR).eq('loja_id', LOJA_PET)
const saldoDepois = (creditosDepois ?? []).reduce((t, c) => t + (['uso', 'estorno'].includes(c.tipo) ? -Number(c.valor) : Number(c.valor)), 0)
console.log('\nsaldo de crédito do IGOR agora: R$', brl(saldoDepois))
console.log('backup + DESFAZER:', arquivo)
