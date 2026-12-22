// VENDA #20802 (JONATHAN MEDEIROS DA ROCHA SANTOS — JR SMART, R$ 50,00, Petrópolis
// 22/12 16:00) foi lançada como PIX e era CRÉDITO LOJA (FIADO): a venda não foi paga e
// precisa ficar aberta no sistema. Pedido do dono em 22/12/2026.
//
// Não existe comprovante de R$ 50,00 no grupo de Petrópolis hoje — confirma que não houve
// PIX. A venda passa a fiado:
//   1. pagamentos_venda: forma PIX -> "Crédito Loja (Fiado)" e status pago -> pendente;
//   2. o a receber "Venda #20802" (pago) vira "A Receber — Fiado #20802" (pendente, sem
//      pagamento, no nome do cliente, categoria "Fiado (a receber)"), como o app grava
//      toda venda no fiado.
// Nenhum movimento de caixa é tocado (venda em PIX não gera movimento). No caixa de
// Petrópolis o PIX lançado cai R$ 50,00 e o fiado sobe R$ 50,00.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/trocar-venda-20802-pix-para-fiado.mjs [--aplicar]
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

const VENDA = 'a81b6220-4715-48e5-9a4c-2e1d444e351e'   // #20802
const LANC = '74182b1b-b471-4ab1-af3b-93efa8a514d2'    // Venda #20802 (receber pago)
const FIADO = '63de417be94e938cc171c865'               // forma "Crédito Loja (Fiado)"
const CLIENTE = '64274bbe8b790439c8eb428a'
const NOME = 'JONATHAN MEDEIROS DA ROCHA SANTOS (JR SMART)'

const { data: v } = await s.from('vendas').select('id, numero, total, status, caixa_id, pessoa_id, created_at').eq('id', VENDA).maybeSingle()
const { data: pags } = await s.from('pagamentos_venda').select('*').eq('venda_id', VENDA)
const { data: lanc } = await s.from('lancamentos').select('*').eq('id', LANC).maybeSingle()
if (!v || !lanc) throw new Error('venda ou lançamento não encontrado')
console.log('venda:', JSON.stringify({ numero: v.numero, total: v.total, status: v.status, caixa: v.caixa_id }))
console.log('pagamentos:', JSON.stringify((pags ?? []).map((p) => ({ id: p.id, forma: p.forma_pagamento_id, status: p.status, valor: p.valor }))))
console.log('lançamento:', JSON.stringify({ descricao: lanc.descricao, status: lanc.status, valor: lanc.valor, valor_pago: lanc.valor_pago, categoria: lanc.categoria, pessoa_id: lanc.pessoa_id, venc: lanc.data_vencimento }))
if (v.status !== 'concluida') throw new Error('venda não está concluída — pare')
if ((pags ?? []).length !== 1 || (pags ?? [])[0].forma_pagamento_id !== 'FP003') throw new Error('o pagamento não é um PIX único — pare e confira')
if (lanc.status !== 'pago') throw new Error('o lançamento não está pago — pare e confira')

if (!APLICAR) { console.log('\nDRY RUN — vai virar fiado (Crédito Loja) e o a receber volta a ficar pendente. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-venda-20802-pix-para-fiado-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  venda: v,
  pagamentos_antes: pags ?? [],
  lancamento_antes: lanc,
  DESFAZER: `update pagamentos_venda set forma_pagamento_id='FP003', status='pago' where venda_id='${VENDA}'; update lancamentos set descricao='Venda #20802', status='pago', valor_pago=50, data_pagamento='${lanc.data_pagamento}', pessoa_id=null, pessoa_nome=null, categoria='Vendas' where id='${LANC}'`,
}, null, 1))

// 1. pagamento: PIX -> Crédito Loja (Fiado), pago -> pendente
const { error: e1 } = await s.from('pagamentos_venda')
  .update({ forma_pagamento_id: FIADO, status: 'pendente' }).eq('venda_id', VENDA)
if (e1) throw new Error('pagamentos_venda: ' + e1.message)

// 2. o a receber volta a ser fiado em aberto, no nome do cliente
const { error: e2 } = await s.from('lancamentos').update({
  descricao: 'A Receber — Fiado #20802',
  status: 'pendente',
  valor_pago: 0,
  data_pagamento: null,
  forma_pagamento: null,
  conta_id: null,
  pessoa_id: CLIENTE,
  pessoa_nome: NOME,
  categoria: 'Fiado (a receber)',
  updated_at: agora,
}).eq('id', LANC)
if (e2) throw new Error('lançamento: ' + e2.message)

const { data: pd } = await s.from('pagamentos_venda').select('valor, forma_pagamento_id, status').eq('venda_id', VENDA).maybeSingle()
const { data: ld } = await s.from('lancamentos').select('descricao, status, valor, valor_pago, forma_pagamento, pessoa_nome, categoria').eq('id', LANC).maybeSingle()
console.log('\npagamento agora:', JSON.stringify(pd))
console.log('lançamento agora:', JSON.stringify(ld))
console.log('backup + DESFAZER:', arquivo)
