// CONSERTA o lançamento de R$ 2.381,00 que nasceu como RECEBER (entrada em PIX) quando é
// PAGAMENTO DE MERCADORIA do fornecedor ADL (o dinheiro SAIU).
//
// O que faz, com backup e DESFAZER anotados no arquivo de backup:
//   1. apaga o movimento de caixa "Recebido — PAGAMENTO DE MERCADORIA" (dinheiro que
//      nunca entrou — PIX de pagamento a fornecedor não é gaveta);
//   2. apaga o lançamento tipo `receber` (que contava R$ 2.381,00 como receita);
//   3. cria o lançamento certo: `pagar`, pago, PIX, categoria Mercadoria, fornecedor ADL
//      (pessoa_id), loja Teresópolis, conta Conta Principal Petrópolis (PagBank) — mesma
//      loja e mesma conta do pagamento de R$ 5.196,80 lançado no mesmo dia;
//   4. abate os R$ 2.381,00 na dívida do ADL pela régua do próprio app
//      (`lib/abater-divida.ts`: nota mais antiga primeiro, loja Teresópolis).
//
// DRY por padrão. Grava só com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/consertar-pag-mercadoria-2381.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { abaterNaDivida } from '@/lib/abater-divida'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'

const LANC_ERRADO = '0c6a5374-7077-46ef-b500-5853cf3f7687'
const MOV_ERRADO = '6bb82783-7ce5-443e-90fa-3ee3118a5bc9'
const ADL_PESSOA = '69d6bb5139449d9509f24978'
const CONTA = '24bff81f-9728-4e10-9b1b-9aad26a2952d'   // Conta Principal Petrópolis (PagBank)
const LOJA_TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const VALOR = 2381

// ── 1. estado atual ────────────────────────────────────────────────────────────
const { data: lanc, error: e1 } = await s.from('lancamentos').select('*').eq('id', LANC_ERRADO).maybeSingle()
if (e1) throw new Error(e1.message)
if (!lanc) { console.error('lançamento não encontrado:', LANC_ERRADO); process.exit(1) }
if (lanc.tipo !== 'receber') { console.error('ABORTADO: o lançamento não é mais tipo receber (é', lanc.tipo, ')'); process.exit(1) }

const { data: mov } = await s.from('movimentos_caixa').select('*').eq('id', MOV_ERRADO).maybeSingle()
if (!mov) console.log('aviso: movimento de caixa', MOV_ERRADO, 'não existe mais — seguindo só com o lançamento')

// projeção do abatimento (nota mais antiga primeiro, mesma loja, mesmo fornecedor)
const { data: pendentes } = await s.from('lancamentos')
  .select('id, valor, valor_pago, descricao, data_vencimento')
  .eq('tipo', 'pagar').eq('status', 'pendente').eq('pessoa_id', ADL_PESSOA).eq('loja_id', LOJA_TERE)
  .order('data_vencimento', { ascending: true })
let falta = VALOR
console.log('=== PROJEÇÃO DO ABATIMENTO (ADL · loja Teresópolis) ===')
for (const p of pendentes ?? []) {
  if (falta <= 0.005) break
  const nota = Number(p.valor ?? 0)
  if (nota <= 0) continue
  const restante = Math.round((nota - Number(p.valor_pago ?? 0)) * 100) / 100
  if (restante <= 0.005) continue
  const abater = Math.min(restante, falta)
  console.log(`  ${String(p.descricao ?? '').slice(0, 60)} | venc ${String(p.data_vencimento ?? '').slice(0, 10)} | R$ ${brl(nota)} → R$ ${brl(nota - abater)} (-${brl(abater)})${nota - abater <= 0.005 ? ' [zera a nota]' : ''}`)
  falta = Math.round((falta - abater) * 100) / 100
}
if (falta > 0.005) console.log(`  sobram R$ ${brl(falta)} → vira crédito com o fornecedor`)

console.log('\n=== AÇÃO ===')
console.log(`1) apagar movimento de caixa ${mov?.tipo} ${mov?.forma_pagamento} R$ ${brl(mov?.valor)} "${mov?.motivo ?? ''}" (${sp(mov?.created_at)})`)
console.log(`2) apagar lançamento ${lanc.tipo} R$ ${brl(lanc.valor)} "${lanc.descricao}" pago em ${sp(lanc.data_pagamento)}`)
console.log(`3) criar lançamento pagar pago R$ ${brl(VALOR)} · Mercadoria · ADL · PIX · Conta Principal Petrópolis (PagBank) · loja Teresópolis · data_pagamento ${sp(lanc.data_pagamento)}`)
console.log('4) abater R$ 2.381,00 na dívida do ADL (nota mais antiga da loja Teresópolis primeiro)')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

// ── 2. backup ──────────────────────────────────────────────────────────────────
const agora = new Date().toISOString()
const backup = {
  feitoEm: agora,
  motivo: 'lançamento de R$ 2.381,00 nasceu como receber (entrada PIX) e é pagamento de mercadoria do ADL',
  apagado: { lancamento: lanc, movimento_caixa: mov ?? null },
  notas_antes: pendentes ?? [],
  novoLancamentoId: null,
  DESFAZER: {},
}
const pasta = 'docs/registros-banco/2026-12'
fs.mkdirSync(pasta, { recursive: true })
const arquivoBackup = `${pasta}/backup-conserto-pag-mercadoria-2381-${agora.replace(/[:.]/g, '-')}.json`

// ── 3. apaga o errado ──────────────────────────────────────────────────────────
if (mov) {
  const { error } = await s.from('movimentos_caixa').delete().eq('id', MOV_ERRADO)
  if (error) throw new Error('não apagou o movimento: ' + error.message)
}
{
  const { error } = await s.from('lancamentos').delete().eq('id', LANC_ERRADO)
  if (error) throw new Error('não apagou o lançamento: ' + error.message)
}

// ── 4. cria o certo ────────────────────────────────────────────────────────────
const novoId = crypto.randomUUID()
const dia = String(lanc.data_competencia ?? '').slice(0, 10) || lanc.data_pagamento.slice(0, 10)
const { error: erroNovo } = await s.from('lancamentos').insert({
  id: novoId,
  descricao: 'PAGAMENTO DE MERCADORIA',
  valor: VALOR,
  valor_pago: VALOR,
  tipo: 'pagar',
  status: 'pago',
  categoria: 'Mercadoria',
  subcategoria: null,
  pessoa_nome: 'ADL',
  pessoa_id: ADL_PESSOA,
  loja_id: LOJA_TERE,
  conta_id: CONTA,
  forma_pagamento: 'PIX',
  data_competencia: dia,
  data_vencimento: dia,
  data_pagamento: lanc.data_pagamento,
  historico_pagamentos: [],
  criado_por: lanc.criado_por ?? null,
  updated_at: agora,
})
if (erroNovo) {
  throw new Error(`o lançamento errado já foi apagado e o novo NÃO entrou (${erroNovo.message}). Restaure pelo backup ${arquivoBackup}`)
}

// ── 5. abate na dívida do ADL ──────────────────────────────────────────────────
const r = await abaterNaDivida(s, 'ADL', LOJA_TERE, VALOR, 'Crédito de pagamento — PAGAMENTO DE MERCADORIA', 'pagamento', ADL_PESSOA, novoId)
backup.novoLancamentoId = novoId
backup.abatimento = r
backup.DESFAZER = {
  'passo 1': `apagar o lançamento novo ${novoId}`,
  'passo 2': `devolver cada nota de notas_antes ao valor de antes (o abatimento está em historico_pagamentos com lancamento_id ${novoId}) — ver backup-notas-antes acima`,
  'passo 3': `reinserir o lançamento ${LANC_ERRADO} e o movimento ${MOV_ERRADO} com os campos de "apagado" deste arquivo`,
}
fs.writeFileSync(arquivoBackup, JSON.stringify(backup, null, 1))

console.log('\n=== FEITO ===')
console.log('lançamento novo:', novoId)
console.log('abatimento:', JSON.stringify(r))
console.log('backup + DESFAZER:', arquivoBackup)

// ── 6. confere o depois ────────────────────────────────────────────────────────
const { data: conf } = await s.from('lancamentos')
  .select('id, tipo, status, valor, valor_pago, descricao, categoria, pessoa_nome, pessoa_id, forma_pagamento, conta_id, loja_id, data_pagamento')
  .eq('id', novoId).maybeSingle()
console.log('\nlinha nova:', JSON.stringify(conf, null, 1))
const { data: aindaMov } = await s.from('movimentos_caixa').select('id, tipo, valor, motivo').eq('lancamento_id', LANC_ERRADO)
console.log('movimentos que ainda apontam para o lançamento apagado:', (aindaMov ?? []).length)
const { data: adlPend } = await s.from('lancamentos')
  .select('id, valor, descricao, data_vencimento, historico_pagamentos')
  .eq('tipo', 'pagar').eq('status', 'pendente').eq('pessoa_id', ADL_PESSOA).order('data_vencimento')
let tot = 0
console.log('\ndívida do ADL agora:')
for (const p of adlPend ?? []) { tot += Number(p.valor ?? 0); console.log(`  venc ${String(p.data_vencimento ?? '').slice(0, 10)} | R$ ${brl(p.valor)} | ${String(p.descricao ?? '').slice(0, 90)}`); }
console.log('  TOTAL R$', brl(tot))
