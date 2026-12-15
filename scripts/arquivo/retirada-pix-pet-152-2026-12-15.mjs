// RETIRADA DE PIX de R$ 152,00 no caixa aberto de Petrópolis — pedido do dono.
//
// O fechamento acusa "Diferença de R$ 152,00 contra o caixa (comprovante a menos)": o PIX
// lançado no caixa soma R$ 7.899,50 e os comprovantes do grupo somam R$ 7.747,50.
// O dono apontou a origem: R$ 92,00 do fiado #16660 (EVANIR DE SOUZA, baixado em
// Compensação às 09:40) e R$ 60,00 do fiado #18654 (BONE VIDEO E INFORMATICA, baixado em
// PIX às 17:01) — "lançamos uma venda a mais". A retirada em PIX baixa o PIX do caixa em
// R$ 152,00 e o número passa a bater com os comprovantes.
//
// Não mexe na gaveta (a RPC calcular_valor_esperado só soma dinheiro — PIX não é cédula), nem
// em conta bancária, nem no resultado: é ajuste de conferência do caixa.
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/retirada-pix-pet-152-2026-12-15.mjs [--aplicar]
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

const CAIXA = '79c0c226-331d-45f6-a9ac-d4f9af1ce3a3'
const VALOR = 152
const MOTIVO = 'Ajuste de PIX — R$ 92,00 (fiado #16660 EVANIR DE SOUZA, baixa em Compensação) + R$ 60,00 (fiado #18654 BONE VIDEO E INFORMATICA) lançados a mais'

const { data: c, error: eC } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
if (eC) throw new Error(eC.message)
if (!c) { console.error('caixa não encontrado'); process.exit(1) }
if (c.status !== 'aberto') { console.error('caixa já está', c.status); process.exit(1) }

const { data: rpc } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA)
const pix = (movs ?? []).filter((m) => m.tipo === 'recebimento' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
const retPix = (movs ?? []).filter((m) => m.tipo === 'retirada' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)

console.log('caixa:', CAIXA, '| aberto', sp(c.aberto_em), '| status', c.status)
console.log('fiado #16660 EVANIR (92,00): forma da baixa', (await s.from('lancamentos').select('forma_pagamento, valor, valor_pago, status').eq('id', '70745a8e-5cab-4f82-9b3e-dfd13de7f563').maybeSingle()).data)
console.log('fiado #18654 BONE (60,00): forma da baixa', (await s.from('lancamentos').select('forma_pagamento, valor, valor_pago, status').eq('id', '45a970f1-7b12-4d39-b691-05405193d55f').maybeSingle()).data)
console.log('esperado da gaveta agora: R$', brl(rpc))
console.log('PIX recebido no caixa: R$', brl(pix), '| retiradas PIX: R$', brl(retPix), '→ lançado no caixa: R$', brl(pix - retPix))
console.log('depois da retirada de R$ 152,00 → PIX lançado no caixa: R$', brl(pix - retPix - VALOR), '(os comprovantes do grupo somam R$ 7.747,50)')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, caixa: c, esperado_gaveta: rpc, pix_antes: pix - retPix, valor: VALOR, motivo: MOTIVO,
  DESFAZER: `delete from movimentos_caixa where id = '<id do backup>'` }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-retirada-pix-pet-152-${agora.replace(/[:.]/g, '-')}.json`

const { data: mov, error } = await s.from('movimentos_caixa').insert({
  caixa_id: CAIXA, tipo: 'retirada', motivo: MOTIVO, forma_pagamento: 'PIX', valor: VALOR,
}).select('*').maybeSingle()
if (error) throw new Error('não gravou a retirada: ' + error.message)
backup.movimento = mov
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

const { data: rpcDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
console.log('\nFEITO. movimento', mov.id, '| esperado da gaveta (não muda): R$', brl(rpcDepois))
console.log('backup + DESFAZER:', arquivo)
