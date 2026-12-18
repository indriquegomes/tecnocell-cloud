// DÁ DESTINO à retirada de R$ 0,03 em dinheiro do caixa de Petrópolis (18/12, motivo
// "//mari"), que está travando o fechamento.
//
// A trava do fecharCaixa exige lançamento para retirada/sangria em dinheiro sem
// lancamento_id (regra do dono, 06/11). Aqui a retirada ganha o lançamento no padrão da
// sangria do app (pagar, pago, categoria 'Sangria / Retirada', forma Dinheiro, sem conta,
// loja Petrópolis) e o movimento passa a apontar para ele. O valor esperado da gaveta NÃO
// muda (continua R$ 1.690,05).
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/destinar-retirada-003-pet-18-12.mjs [--aplicar]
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
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

const MOV = 'ea8012e2-6438-46ab-ab2c-a357e6001a0a'
const CAIXA = '544350b6-dcd1-47ad-8ac3-2896cb447ebf'

const { data: mov, error: eM } = await s.from('movimentos_caixa').select('*').eq('id', MOV).maybeSingle()
if (eM) throw new Error(eM.message)
if (!mov) { console.error('retirada não encontrada'); process.exit(1) }
if (mov.lancamento_id) { console.error('essa retirada já tem lançamento:', mov.lancamento_id); process.exit(0) }
const { data: c } = await s.from('caixas').select('id, loja_id, status, aberto_em').eq('id', CAIXA).maybeSingle()
const { data: rpcAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })

console.log('retirada:', JSON.stringify({ id: mov.id, valor: mov.valor, motivo: mov.motivo, quando: sp(mov.created_at), forma: mov.forma_pagamento }))
console.log('caixa:', JSON.stringify({ id: c?.id, loja: c?.loja_id, status: c?.status, aberto: sp(c?.aberto_em) }))
console.log('esperado da gaveta: R$', brl(rpcAntes), '(não muda com a destinação)')
if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const id = crypto.randomUUID()
const backup = { feitoEm: agora, movimento_antes: mov, caixa: c, lancamento_id: id,
  DESFAZER: `update movimentos_caixa set lancamento_id = null where id = '${MOV}'; delete from lancamentos where id = '${id}'` }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-retirada-003-pet-18-12-${agora.replace(/[:.]/g, '-')}.json`

const { error: eLanc } = await s.from('lancamentos').insert({
  id,
  descricao: 'Retirada do caixa — acerto de gaveta R$ 0,03 (motivo registrado: //mari) — 18/12/2026',
  valor: Number(mov.valor), valor_pago: Number(mov.valor),
  tipo: 'pagar', status: 'pago', categoria: 'Sangria / Retirada', subcategoria: null,
  pessoa_nome: 'Caixa Petrópolis', pessoa_id: null, loja_id: c?.loja_id ?? null, conta_id: null,
  forma_pagamento: 'Dinheiro',
  data_competencia: '2026-12-18', data_vencimento: '2026-12-18',
  data_pagamento: mov.created_at, historico_pagamentos: [], updated_at: agora,
})
if (eLanc) throw new Error('lançamento da retirada: ' + eLanc.message)
const { error: eLink } = await s.from('movimentos_caixa').update({ lancamento_id: id }).eq('id', MOV)
if (eLink) throw new Error('ligar a retirada ao lançamento: ' + eLink.message)
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const { data: rpcDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
const { data: semDestino } = await s.from('movimentos_caixa').select('valor, motivo')
  .eq('caixa_id', CAIXA).is('lancamento_id', null).in('tipo', ['retirada', 'sangria']).ilike('forma_pagamento', '%dinheiro%')
console.log('\nlançamento criado:', id)
console.log('esperado da gaveta agora: R$', brl(rpcDepois))
console.log('retiradas em dinheiro sem destino no caixa:', (semDestino ?? []).length, '(0 = a trava soltou)')
console.log('backup + DESFAZER:', arquivo)
