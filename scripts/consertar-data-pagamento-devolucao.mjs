// CONSERTA a data de pagamento das contas de devolução que nasceram com DATA PURA.
//
//   node --env-file=.env.local scripts/consertar-data-pagamento-devolucao.mjs            (ensaio)
//   node --env-file=.env.local scripts/consertar-data-pagamento-devolucao.mjs --aplicar   (grava)
//   node --env-file=.env.local scripts/consertar-data-pagamento-devolucao.mjs --desfazer <backup.json>
//
// A RPC `registrar_devolucao` gravava `data_pagamento = v_today` (DATE em coluna
// timestamptz) → meia-noite UTC → 21h do DIA ANTERIOR em São Paulo. A conta dizia que o
// dinheiro saiu um dia antes. O conserto de código está na migration
// 2026-12-01-devolucao-data-pagamento-instante.sql (vale para as contas novas).
//
// Aqui as linhas antigas recebem o INSTANTE real em que a devolução foi registrada
// (`devolucoes.created_at`) — é o momento em que a RPC marcou a conta como paga.
//
// O que NÃO faz: não muda valor, status, forma, conta nem vínculo. Só `data_pagamento`.
import fs from 'node:fs'
import path from 'node:path'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) { console.error('faltou env'); process.exit(1) }
const args = process.argv.slice(2)
const aplicar = args.includes('--aplicar')
const desfazer = args.includes('--desfazer') ? args[args.indexOf('--desfazer') + 1] : null
const h = { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation' }
const get = async (p) => { const r = await fetch(`${url}/rest/v1/${p}`, { headers: h }); const j = await r.json(); return Array.isArray(j) ? j : [] }
const brl = (v) => 'R$ ' + Number(v ?? 0).toFixed(2).replace('.', ',')
const spBR = (t) => (t ? new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-')
const puraData = (t) => String(t ?? '').slice(11, 19) === '00:00:00'

if (desfazer) {
  const itens = JSON.parse(fs.readFileSync(desfazer, 'utf8'))
  let ok = 0
  for (const it of itens) {
    const r = await fetch(`${url}/rest/v1/lancamentos?id=eq.${it.lancamento_id}`, {
      method: 'PATCH', headers: h,
      body: JSON.stringify({ data_pagamento: it.antes, updated_at: new Date().toISOString() }),
    })
    if (r.ok) ok++
  }
  console.log(`desfeito: ${ok} de ${itens.length}`)
  process.exit(0)
}

const contas = await get('lancamentos?select=id,valor,data_pagamento,descricao,pessoa_nome,devolucao_id,loja_id'
  + '&tipo=eq.pagar&status=eq.pago&devolucao_id=not.is.null&data_pagamento=gte.2026-09-01&order=id&limit=2000')
const tortas = contas.filter((c) => puraData(c.data_pagamento))
console.log(`contas de devolução pagas: ${contas.length} | com data PURA (dia errado): ${tortas.length}\n`)

const plano = []
const conferir = []
for (const c of tortas) {
  const [dev] = await get(`devolucoes?id=eq.${c.devolucao_id}&select=id,created_at`)
  if (!dev?.created_at) { console.log(`  sem devolução legível: ${c.id}`); continue }
  // A RPC marca a conta paga NO MOMENTO em que a devolução é registrada, então o dia
  // de `created_at` é o mesmo da data purificada. Quando não é, a conta foi paga em
  // outro momento (re-paga pela tela, ajuste) e o instante real não está aqui: fica
  // para conferência em vez de ganhar uma data inventada.
  const diaDaConta = String(c.data_pagamento).slice(0, 10)
  const diaDaDev = String(dev.created_at).slice(0, 10)
  if (diaDaConta !== diaDaDev) { conferir.push({ conta: c, dev }); continue }
  plano.push({ conta: c, novo: dev.created_at })
}

for (const p of plano) {
  console.log(`  ${brl(p.conta.valor).padEnd(11)} · ${String(p.conta.pessoa_nome || p.conta.descricao).slice(0, 30).padEnd(30)} · hoje mostra ${spBR(p.conta.data_pagamento)} → passa a ${spBR(p.novo)}`)
}
if (conferir.length) {
  console.log(`\n=== NÃO TOCA (data da conta ≠ dia da devolução — outro motivo): ${conferir.length} ===`)
  for (const x of conferir) console.log(`  ${brl(x.conta.valor).padEnd(11)} · ${String(x.conta.pessoa_nome || x.conta.descricao).slice(0, 30).padEnd(30)} · conta ${String(x.conta.data_pagamento).slice(0, 10)} × devolução ${String(x.dev.created_at).slice(0, 10)}`)
}

if (!aplicar) { console.log(`\n(ensaio: nada gravado. --aplicar corrige as ${plano.length}.)`); process.exit(0) }

const dir = path.join('docs', 'registros-banco', '2026-12')
fs.mkdirSync(dir, { recursive: true })
const arquivo = path.join(dir, `data-pagamento-devolucao-${Date.now()}.json`)
fs.writeFileSync(arquivo, JSON.stringify(plano.map((p) => ({
  lancamento_id: p.conta.id,
  valor: p.conta.valor,
  pessoa: p.conta.pessoa_nome,
  devolucao_id: p.conta.devolucao_id,
  antes: p.conta.data_pagamento,
  depois: p.novo,
})), null, 2), 'utf8')
console.log(`\nbackup: ${arquivo}`)

let ok = 0
for (const p of plano) {
  const r = await fetch(`${url}/rest/v1/lancamentos?id=eq.${p.conta.id}`, {
    method: 'PATCH', headers: h,
    body: JSON.stringify({ data_pagamento: p.novo, updated_at: new Date().toISOString() }),
  })
  if (r.ok) ok++
  else console.log(`  falhou ${p.conta.id}: ${(await r.text()).slice(0, 120)}`)
}
console.log(`corrigidas: ${ok} de ${plano.length}`)
