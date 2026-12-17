// FECHA o caixa de Teresópolis de 17/12 (541dfa08, aberto 08:04).
// A loja não informou contagem diferente da esperada, então fecha com o próprio valor
// esperado da gaveta — e isso fica escrito em obs_fechamento.
// Roda a baixa automática do "PIX do dia" e grava o rastro em caixas.pix_resolucao.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node --import ./test/alias.mjs scripts/arquivo/fechar-caixa-tere-2026-12-17.mjs [--aplicar]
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

const CAIXA = '541dfa08-dac5-4828-a7cd-5863f340ca41'
const OBS = 'Fechado com a contagem igual ao valor esperado da gaveta: a loja não informou contagem diferente. '
  + 'Conferência do PIX do dia: lançado R$ 3.378,90 = comprovantes R$ 3.378,90 (a venda #19915 do MOHAMED, '
  + 'lançada em dobro com o mesmo PIX, foi cancelada e o recebimento de R$ 77,00 apagado). '
  + 'ATRATIVA/INOVA: R$ 1.494,00 sem baixa porque o cadastro INOVA está sem o CNPJ 37010872/0001-40.'

const { data: c, error: eC } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
if (eC) throw new Error(eC.message)
if (!c) { console.error('caixa não encontrado'); process.exit(1) }
if (c.status !== 'aberto') { console.error('caixa já está', c.status); process.exit(1) }

const { data: rpcEsperado } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
const esperado = Number(rpcEsperado) || 0
const { data: semDestino } = await s.from('movimentos_caixa').select('valor, motivo')
  .eq('caixa_id', CAIXA).is('lancamento_id', null).in('tipo', ['retirada', 'sangria']).ilike('forma_pagamento', '%dinheiro%')

console.log('caixa:', CAIXA, '| aberto', sp(c.aberto_em), '| status', c.status)
console.log('esperado da gaveta: R$', brl(esperado), '| contado informado pela loja: (nenhum — vai fechar com o esperado)')
console.log('retiradas/sangrias em dinheiro sem destino (travam):', (semDestino ?? []).length, JSON.stringify(semDestino ?? []))

const destinos = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
const fornecedores = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
console.log('\n=== PIX DO DIA ===')
for (const d of destinos) console.log(` ${d.propria ? '[conta nossa]' : d.fornecedorId ? '[FORNECEDOR]' : '[não id]'} ${d.nome} · R$ ${brl(d.total)} · ${d.comprovantes} comprovante(s)${d.fornecedorNome ? ` → ${d.fornecedorNome}` : ''}`)

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }
if ((semDestino ?? []).length > 0) { console.error('ABORTADO: dinheiro saiu sem destino'); process.exit(1) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, caixa_antes: c, esperado, pix_destinos: destinos, abatimentos: [], DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fechar-caixa-tere-2026-12-17-${agora.replace(/[:.]/g, '-')}.json`

const { error: eFech } = await s.from('caixas').update({
  status: 'fechado', valor_fechamento: esperado, obs_fechamento: OBS, fechado_em: agora,
}).eq('id', CAIXA).eq('status', 'aberto')
if (eFech) throw new Error('não fechou o caixa: ' + eFech.message)

const registro = { janela: { de: c.aberto_em, ate: agora }, fornecedores: [], contaPropria: [], naoIdentificado: { total: 0, comprovantes: 0 }, naoAbatido: 0 }
for (const d of destinos) {
  if (d.propria) { registro.contaPropria.push({ nome: d.nome, total: d.total, comprovantes: d.comprovantes }); continue }
  if (!d.fornecedorId) { registro.naoIdentificado.total = Math.round((registro.naoIdentificado.total + d.total) * 100) / 100; registro.naoIdentificado.comprovantes += d.comprovantes }
}
for (const d of fornecedores) {
  const r = await abaterNaDivida(s, d.fornecedorNome ?? d.nome, c.loja_id, d.total,
    `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa)`,
    'PIX do cliente ao fornecedor', d.fornecedorId)
  backup.abatimentos.push({ fornecedor: d.fornecedorNome ?? d.nome, total: d.total, ok: r.ok, erro: r.erro ?? null, credito: r.credito })
  if (!r.ok) { registro.naoAbatido = Math.round((registro.naoAbatido + d.total) * 100) / 100; continue }
  registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round((d.total - r.credito) * 100) / 100, credito: r.credito, comprovantes: d.comprovantes })
}
const { error: eRastro } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', CAIXA)
if (eRastro) console.error('rastro do PIX do dia não gravou:', eRastro.message)
backup.DESFAZER = {
  '1': `update caixas set status='aberto', valor_fechamento=null, obs_fechamento=null, fechado_em=null, pix_resolucao=null where id='${CAIXA}'`,
  '2': 'devolver as notas abatidas pelo PIX do dia (histórico "PIX do cliente ao fornecedor")',
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

console.log('\n=== FECHADO ===')
console.log('valor_fechamento:', brl(esperado), '| obs:', OBS.slice(0, 80) + '...')
console.log('abatimentos do PIX do dia:', JSON.stringify(backup.abatimentos))
console.log('pix_resolucao:', JSON.stringify(registro))
console.log('backup + DESFAZER:', arquivo)
