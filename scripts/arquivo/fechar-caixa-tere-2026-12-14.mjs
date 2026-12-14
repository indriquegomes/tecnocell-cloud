// FECHA o caixa de Teresópolis de 14/12/2026 (o mesmo caminho de fecharCaixa, sem o botão):
//   - confere as travas (caixa aberto; retirada/sangria em dinheiro sem destino; limite de
//     divergência);
//   - grava valor_fechamento CONTADO PELA LOJA (R$ 2.905,00) e fecha;
//   - roda a baixa automática do "PIX do dia" (lib/pix-do-dia.ts + lib/abater-divida.ts) e
//     grava o rastro em caixas.pix_resolucao.
// Backup e DESFAZER no arquivo de backup. DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/fechar-caixa-tere-2026-12-14.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { resolverPixDoDia } from '@/lib/pix-do-dia'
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

const CAIXA = 'c98bee9f-1589-49b4-a833-639b77ad6a69'
const CONTADO = 2905.00
const OBS = 'Contagem da loja: R$ 2.905,00 em gaveta contra R$ 2.905,22 esperado. '
  + 'Os R$ 0,22 vem da baixa do fiado #18550 do ELMO TELLES MACHADO AMMCELL, gravada como R$ 119,22 — aguardando confirmação do cliente.'

const { data: c, error: eC } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
if (eC) throw new Error(eC.message)
if (!c) { console.error('caixa não encontrado'); process.exit(1) }
if (c.status !== 'aberto') { console.error('caixa já está', c.status); process.exit(1) }

const { data: rpcEsperado } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
const esperado = Number(rpcEsperado) || 0
const divergencia = CONTADO - esperado

// última movimentação em DINHEIRO (para ver se a contagem ficou para trás)
const { data: ultDin } = await s.from('movimentos_caixa').select('tipo, forma_pagamento, valor, created_at')
  .eq('caixa_id', CAIXA).ilike('forma_pagamento', '%dinheiro%').order('created_at', { ascending: false }).limit(1)
const { data: ultVenda } = await s.from('vendas').select('numero, total, created_at').eq('caixa_id', CAIXA)
  .order('created_at', { ascending: false }).limit(1)
const { data: semDestino } = await s.from('movimentos_caixa').select('valor, motivo')
  .eq('caixa_id', CAIXA).is('lancamento_id', null).in('tipo', ['retirada', 'sangria']).ilike('forma_pagamento', '%dinheiro%')

console.log('=== CAIXA TERESÓPOLIS 14/12 ===')
console.log(JSON.stringify({ id: c.id, aberto: sp(c.aberto_em), status: c.status, abertura: c.valor_abertura }, null, 1))
console.log('esperado (RPC):', brl(esperado), '| contado pela loja:', brl(CONTADO), '| divergência:', brl(divergencia))
console.log('última venda do caixa:', ultVenda?.[0] ? `#${ultVenda[0].numero} R$ ${brl(ultVenda[0].total)} em ${sp(ultVenda[0].created_at)}` : '-')
console.log('último movimento em dinheiro:', ultDin?.[0] ? `${ultDin[0].tipo} R$ ${brl(ultDin[0].valor)} em ${sp(ultDin[0].created_at)}` : '-')
console.log('retirada/sangria em dinheiro sem destino:', (semDestino ?? []).length, '(trava o fechamento se > 0)')

// PIX do dia: o que vai ser abatido (mesma conta do fecharCaixa)
const destinos = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
const fornecedores = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
console.log('\n=== PIX DO DIA (comprovantes desde', sp(c.aberto_em), ') ===')
for (const d of destinos) {
  console.log(` ${d.propria ? '[conta nossa]' : d.fornecedorId ? '[FORNECEDOR]' : '[não identificado]'} ${d.nome} · R$ ${brl(d.total)} · ${d.comprovantes} comprovante(s)${d.fornecedorNome ? ` → ${d.fornecedorNome}` : ''}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

if ((semDestino ?? []).length > 0) {
  console.error('ABORTADO: saiu dinheiro do caixa sem destino —', JSON.stringify(semDestino))
  process.exit(1)
}

const agora = new Date().toISOString()
const backup = { feitoEm: agora, caixa_antes: c, esperado, contado: CONTADO, divergencia, pix_destinos: destinos, abatimentos: [], DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fechar-caixa-tere-2026-12-14-${agora.replace(/[:.]/g, '-')}.json`

const { error: eFech } = await s.from('caixas').update({
  status: 'fechado',
  valor_fechamento: CONTADO,
  obs_fechamento: OBS,
  fechado_em: agora,
}).eq('id', CAIXA).eq('status', 'aberto')
if (eFech) throw new Error('não fechou o caixa: ' + eFech.message)

// baixa automática do PIX do dia (igual ao fecharCaixa)
const registro = {
  janela: { de: c.aberto_em, ate: agora },
  fornecedores: [], contaPropria: [], naoIdentificado: { total: 0, comprovantes: 0 }, naoAbatido: 0,
}
for (const d of destinos) {
  if (d.propria) { registro.contaPropria.push({ nome: d.nome, total: d.total, comprovantes: d.comprovantes }); continue }
  if (!d.fornecedorId) {
    registro.naoIdentificado.total = Math.round((registro.naoIdentificado.total + d.total) * 100) / 100
    registro.naoIdentificado.comprovantes += d.comprovantes
  }
}
for (const d of fornecedores) {
  const r = await abaterNaDivida(s, d.fornecedorNome ?? d.nome, c.loja_id, d.total,
    `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa)`,
    'PIX do cliente ao fornecedor', d.fornecedorId)
  backup.abatimentos.push({ fornecedor: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, total: d.total, ok: r.ok, erro: r.erro ?? null, credito: r.credito })
  if (!r.ok) { registro.naoAbatido = Math.round((registro.naoAbatido + d.total) * 100) / 100; continue }
  registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round((d.total - r.credito) * 100) / 100, credito: r.credito, comprovantes: d.comprovantes })
}
const { error: eRastro } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', CAIXA)
if (eRastro) console.error('rastro do PIX do dia não gravou:', eRastro.message)

backup.DESFAZER = {
  '1': `update caixas set status='aberto', valor_fechamento=null, obs_fechamento=null, fechado_em=null, pix_resolucao=null where id='${CAIXA}'`,
  '2': 'devolver cada nota abatida no PIX do dia (os valores estão em backup-*.json de cada abatimento e no historico das notas com forma "PIX do cliente ao fornecedor")',
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

console.log('\n=== FECHADO ===')
console.log('valor_fechamento:', brl(CONTADO), '| esperado:', brl(esperado), '| divergência:', brl(divergencia))
console.log('abatimentos do PIX do dia:', JSON.stringify(backup.abatimentos, null, 1))
console.log('backup + DESFAZER:', arquivo)

const { data: depois } = await s.from('caixas').select('status, valor_fechamento, valor_esperado, fechado_em, obs_fechamento, pix_resolucao').eq('id', CAIXA).maybeSingle()
console.log('\ncaixa agora:', JSON.stringify({ status: depois.status, fechamento: depois.valor_fechamento, fechado: sp(depois.fechado_em), obs: depois.obs_fechamento }, null, 1))
