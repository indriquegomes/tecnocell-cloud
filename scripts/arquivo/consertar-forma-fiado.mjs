// Conserta a FORMA de pagamento de um fiado quitado que foi baixado errado.
// Ex.: quitaram como Dinheiro mas o cliente pagou por PIX — o caixa de dinheiro fica
// mais alto do que devia. O app não tem botão para isso (o "Desfazer" do F9 é bloqueado
// de propósito), então o conserto é dado: este script faz backup, troca a forma no
// lançamento (e no histórico) e no movimento do caixa, e mostra antes/depois.
//
// Só lê por padrão. Com --gravar, grava o backup em docs/registros-banco/AAAA-MM/.
//
// Uso:
//   node scripts/consertar-forma-fiado.mjs <lancamento_id> [forma] [--gravar]
//   ex.: node scripts/consertar-forma-fiado.mjs fced8622-62b1-4dd4-99a7-36698d9d4409 PIX --gravar
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const [id, formaArg, ...flags] = process.argv.slice(2)
const gravar = flags.includes('--gravar')
const forma = (formaArg || 'PIX').trim()
if (!id) { console.error('Uso: node scripts/consertar-forma-fiado.mjs <lancamento_id> [forma] [--gravar]'); process.exit(1) }
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ── foto de antes
const { data: lanc } = await s.from('lancamentos')
  .select('id, descricao, valor, valor_pago, status, forma_pagamento, data_pagamento, historico_pagamentos, pessoa_nome, pessoa_id, loja_id')
  .eq('id', id).maybeSingle()
if (!lanc) { console.error('lançamento não encontrado:', id); process.exit(1) }
const { data: movs } = await s.from('movimentos_caixa')
  .select('id, tipo, valor, forma_pagamento, origem, motivo, lancamento_id, caixa_id, created_at')
  .eq('lancamento_id', id)

console.log('\nANTES:')
console.log('  lançamento:', lanc.descricao, '·', lanc.status, '· pago', brl(lanc.valor_pago), '· forma', lanc.forma_pagamento)
console.log('  histórico:', JSON.stringify(lanc.historico_pagamentos))
for (const m of movs ?? []) console.log(`  movimento: R$ ${brl(m.valor)} · ${m.forma_pagamento} · ${m.origem ?? '—'} · ${m.motivo}`)
if ((movs ?? []).length === 0) console.log('  (nenhum movimento no caixa ligado a ele)')

if (!gravar) {
  console.log('\n(dry-run) rodar de novo com --gravar pra trocar a forma para', forma)
  process.exit(0)
}

// ── backup
const dir = `docs/registros-banco/${new Date().toISOString().slice(0, 7)}`
fs.mkdirSync(dir, { recursive: true })
const arquivo = `${dir}/consertar-forma-fiado-${id.slice(0, 8)}-${Date.now()}.json`
fs.writeFileSync(arquivo, JSON.stringify({ quando: new Date().toISOString(), lancamento: lanc, movimentos: movs }, null, 2), 'utf8')
console.log('\nbackup:', arquivo)

// ── grava: lançamento (forma + histórico) e movimento do caixa
const historicoNovo = (Array.isArray(lanc.historico_pagamentos) ? lanc.historico_pagamentos : [])
  .map((h) => ({ ...h, forma }))
const { error: e1 } = await s.from('lancamentos').update({
  forma_pagamento: forma,
  historico_pagamentos: historicoNovo,
  updated_at: new Date().toISOString(),
}).eq('id', id)
if (e1) { console.error('falhou no lançamento:', e1.message); process.exit(1) }

let mexidos = 0
for (const m of movs ?? []) {
  const { error } = await s.from('movimentos_caixa').update({ forma_pagamento: forma }).eq('id', m.id)
  if (error) { console.error('falhou no movimento', m.id, error.message); process.exit(1) }
  mexidos++
}

// ── depois
const { data: lanc2 } = await s.from('lancamentos')
  .select('descricao, status, valor_pago, forma_pagamento, historico_pagamentos').eq('id', id).maybeSingle()
const { data: movs2 } = await s.from('movimentos_caixa')
  .select('valor, forma_pagamento, origem, motivo').eq('lancamento_id', id)
console.log('\nDEPOIS:')
console.log('  lançamento:', lanc2?.descricao, '·', lanc2?.status, '· forma', lanc2?.forma_pagamento, '· histórico', JSON.stringify(lanc2?.historico_pagamentos))
for (const m of movs2 ?? []) console.log(`  movimento: R$ ${brl(m.valor)} · ${m.forma_pagamento} · ${m.origem ?? '—'}`)
console.log(`\nOK: ${mexidos} movimento(s) do caixa + o lançamento agora em ${forma}.`)
console.log('Se errou, dá pra voltar com a foto do backup (mesmo script, outra forma).')
