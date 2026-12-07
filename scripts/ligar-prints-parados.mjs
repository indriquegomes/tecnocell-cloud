// LIGA prints do robô que ficaram "sem_par" numa conta que passou a existir depois.
//
//   node --env-file=.env.local scripts/ligar-prints-parados.mjs            (ensaio)
//   node --env-file=.env.local scripts/ligar-prints-parados.mjs --aplicar   (grava)
//   node --env-file=.env.local scripts/ligar-prints-parados.mjs --desfazer <backup.json>
//
// Por que existe: o robô confere no minuto em que o print chega. Quando a devolução é
// lançada no app DEPOIS (ou quando a IA leu a data errada), o print fica "sem_par" para
// sempre e a conta paga nasce sem prova nenhuma. Este script fecha esse laço.
//
// Regra de escolha, sem palpite: valor igual (±1 centavo), conta de devolução/estorno
// PAGA, data de pagamento a até 7 dias do print, e NOME CASANDO. Só liga quando existe
// exatamente UMA conta nessa condição — duas parecidas fica para conferência.
//
// Não muda valor, status nem data da conta. Escreve só nas duas pontas do vínculo:
// pix_saidas.lancamento_id/status e a marca de conciliação.
import fs from 'node:fs'
import path from 'node:path'
import { normNome, nomeContido, mesmoNome } from './lib-nome-extrato.mjs'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) { console.error('faltou env'); process.exit(1) }
const args = process.argv.slice(2)
const aplicar = args.includes('--aplicar')
const desfazer = args.includes('--desfazer') ? args[args.indexOf('--desfazer') + 1] : null
const h = { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation' }
const get = async (p) => { const r = await fetch(`${url}/rest/v1/${p}`, { headers: h }); const j = await r.json(); return Array.isArray(j) ? j : [] }
const brl = (v) => 'R$ ' + Number(v ?? 0).toFixed(2).replace('.', ',')
const dia = (t) => String(t ?? '').slice(0, 10).split('-').reverse().join('/')
const spBR = (t) => (t ? new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-')
const TOL = 0.011
const JANELA = 7
const dif = (a, b) => (a && b ? Math.abs(new Date(a) - new Date(b)) / 86400000 : 999)
const nomeDaConta = (c) => String(c.pessoa_nome ?? '').replace(/^(Devolu[çc][ãa]o|Estorno de cr[ée]dito)[^—–-]*[—–-]\s*/i, '').trim()

if (desfazer) {
  const itens = JSON.parse(fs.readFileSync(desfazer, 'utf8'))
  let ok = 0
  for (const it of itens) {
    const r = await fetch(`${url}/rest/v1/pix_saidas?id=eq.${it.pix_saida_id}`, {
      method: 'PATCH', headers: h,
      body: JSON.stringify({ lancamento_id: null, status: it.antes.status, conciliado_em: null, conciliado_por: null }),
    })
    if (r.ok) ok++
  }
  console.log(`desfeito: ${ok} de ${itens.length}`)
  process.exit(0)
}

const desde = new Date(Date.now() - 10 * 86400000).toISOString()
const prints = await get(`pix_saidas?select=id,recebido_em,valor,status,destinatario,dia,lancamento_id`
  + `&recebido_em=gte.${desde}&status=eq.sem_par&order=recebido_em`)

const plano = []
const ambiguos = []
const semConta = []
for (const p of prints) {
  const cands = await get(`lancamentos?select=id,valor,status,pessoa_nome,descricao,data_pagamento,forma_pagamento,devolucao_id`
    + `&tipo=eq.pagar&status=eq.pago&valor=gte.${Number(p.valor) - TOL}&valor=lte.${Number(p.valor) + TOL}`
    + `&or=(descricao.ilike.*Devolu*,descricao.ilike.*Estorno*,devolucao_id.not.is.null)&order=data_pagamento.desc&limit=20`)
  const perto = cands.filter((c) => dif(c.data_pagamento, p.recebido_em) <= JANELA)
  const porNome = perto.filter((c) => mesmoNome(p.destinatario, nomeDaConta(c)) || nomeContido(p.destinatario, nomeDaConta(c)))
  if (porNome.length === 1) {
    const conta = porNome[0]
    // Já tem prova? então não é este print que falta.
    const provas = await get(`pix_saidas?select=id&lancamento_id=eq.${conta.id}`)
    if (provas.length) { ambiguos.push({ p, motivo: `conta já tem ${provas.length} prova(s)` }); continue }
    plano.push({ p, conta })
  } else if (porNome.length > 1) ambiguos.push({ p, motivo: `${porNome.length} contas com esse nome e valor`, contas: porNome })
  else semConta.push({ p })
}

console.log(`prints sem_par na janela: ${prints.length}\n`)
console.log(`=== LIGAR: ${plano.length} ===`)
for (const x of plano) {
  console.log(`  ${spBR(x.p.recebido_em)} · ${brl(x.p.valor).padEnd(11)} · ${String(x.p.destinatario ?? '').slice(0, 24).padEnd(24)} → ${String(x.conta.pessoa_nome ?? '').slice(0, 24).padEnd(24)} (paga ${dia(x.conta.data_pagamento)})`)
}
if (ambiguos.length) {
  console.log(`\n=== FICA FORA (ambíguo/duplicado): ${ambiguos.length} ===`)
  for (const x of ambiguos) console.log(`  ${spBR(x.p.recebido_em)} · ${brl(x.p.valor)} · ${x.p.destinatario} — ${x.motivo}`)
}
if (semConta.length) {
  console.log(`\n=== SEM CONTA PAGA COM ESSE NOME: ${semConta.length} (falta lançar no app) ===`)
  for (const x of semConta) console.log(`  ${spBR(x.p.recebido_em)} · ${brl(x.p.valor)} · ${x.p.destinatario}`)
}

if (!aplicar) { console.log(`\n(ensaio: nada gravado. --aplicar liga as ${plano.length}.)`); process.exit(0) }

const dir = path.join('docs', 'registros-banco', '2026-12')
fs.mkdirSync(dir, { recursive: true })
const arquivo = path.join(dir, `ligar-prints-parados-${Date.now()}.json`)
fs.writeFileSync(arquivo, JSON.stringify(plano.map((x) => ({
  pix_saida_id: x.p.id,
  lancamento_id: x.conta.id,
  valor: x.p.valor,
  destinatario: x.p.destinatario,
  conta: x.conta.pessoa_nome,
  conta_paga_em: x.conta.data_pagamento,
  print_recebido: x.p.recebido_em,
  antes: { status: x.p.status },
})), null, 2), 'utf8')
console.log(`\nbackup: ${arquivo}`)

let ok = 0
for (const x of plano) {
  const r = await fetch(`${url}/rest/v1/pix_saidas?id=eq.${x.p.id}`, {
    method: 'PATCH', headers: h,
    body: JSON.stringify({
      lancamento_id: x.conta.id,
      status: 'casado',
      conciliado_em: new Date().toISOString(),
      conciliado_por: 'conferência manual (prints parados)',
    }),
  })
  if (r.ok) ok++
  else console.log(`  falhou ${x.p.id}: ${(await r.text()).slice(0, 120)}`)
}
console.log(`ligados: ${ok} de ${plano.length}`)
