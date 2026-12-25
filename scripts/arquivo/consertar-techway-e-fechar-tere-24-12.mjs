// CONSERTA AS DUAS QUITAÇÕES DO TECHWAY EM DINHEIRO (24/12/2026) E FECHA O CAIXA DE
// TERESÓPOLIS DO DIA 24 (caixa eee5706c, aberto 24/12 08:08) — pedido do dono em 24/12:
// "analise e concerte e fecha o cx".
//
// A loja informou: notas #21063 (R$ 66,00) e #20827 (R$ 15,00), quitadas em dinheiro às
// 12h53 por engano — a forma era PIX. Total R$ 81,00. As duas fazem parte de um PIX só de
// R$ 176,00 do cliente (comprovante das 12:54:20, pagador JAMILSON DE FRANCA SILVA): os
// outros R$ 95,00 (21,00 + 15,00 + 59,00) já estavam em PIX.
//
// Parte 1 — movimentos do caixa (58aabf29 R$ 15,00 e 9cad48dc R$ 66,00) e lançamentos
//   (97760461 #20827 e ba186c2b #21063): forma Dinheiro -> PIX, conta Caixa (f56081a9) ->
//   Conta Principal Teresópolis (PagBank) 46f729d4.
// Parte 2 — fecha o caixa com o valor CONTADO pela loja (R$ 2.069,50). O esperado depois do
//   conserto é R$ 2.018,50, então a contagem sobra R$ 51,00. O app barra divergência acima
//   do limite configurado (R$ 20,00); aqui passa de propósito, com a diferença escrita na
//   observação, porque o dono mandou fechar e o dinheiro está na gaveta.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/consertar-techway-e-fechar-tere-24-12.mjs [--aplicar]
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

const CAIXA = 'eee5706c-e45c-4489-9d76-d036d74a28c3'
const MOV = ['58aabf29-cc83-427d-98dd-e0395f1f02b2', '9cad48dc-6f1d-4f38-b734-9fdceb9f06c1'] // R$ 15,00 (#20827) e R$ 66,00 (#21063)
const LANC = ['97760461-b043-4c1c-805f-78ada6806622', 'ba186c2b-8079-4721-96d3-df756f667c37']
const CONTA_PIX_TERE = '46f729d4-7456-431f-823b-60283533d67b'  // Conta Principal Teresópolis (PagBank)
const CONTADO = 2069.50  // o que a loja contou na gaveta

const { data: caixa } = await s.from('caixas').select('id, loja_id, status, valor_abertura, aberto_em').eq('id', CAIXA).maybeSingle()
if (!caixa) throw new Error('caixa não existe')
if (caixa.status !== 'aberto') throw new Error('caixa já está ' + caixa.status)
const { data: movs } = await s.from('movimentos_caixa').select('*').in('id', MOV)
const { data: lancs } = await s.from('lancamentos').select('*').in('id', LANC)
console.log('caixa:', JSON.stringify(caixa))
for (const m of movs ?? []) console.log(`  movimento ${m.id} | ${m.forma_pagamento} | R$ ${brl(m.valor)} | ${m.motivo}`)
for (const l of lancs ?? []) console.log(`  fiado ${l.descricao} | ${l.status} | R$ ${brl(l.valor)} | ${l.forma_pagamento} | conta ${l.conta_id}`)
if ((movs ?? []).length !== 2 || (lancs ?? []).length !== 2) throw new Error('não achei os 2 movimentos e os 2 fiados do TECHWAY — pare')
if ((movs ?? []).some((m) => m.forma_pagamento !== 'Dinheiro')) throw new Error('algum movimento não está em Dinheiro — pare')

const { data: esperadoAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
const esperadoDepois = Math.round((Number(esperadoAntes) - 81) * 100) / 100
console.log('\ngaveta esperada antes do conserto: R$', brl(esperadoAntes))
console.log('gaveta esperada depois (os R$ 81,00 vão para PIX): R$', brl(esperadoDepois))
console.log('contado pela loja: R$', brl(CONTADO), '| sobra: R$', brl(CONTADO - esperadoDepois))

const destinos = await resolverPixDoDia(s, caixa.loja_id, caixa.aberto_em)
console.log('\nPIX do dia (com os R$ 81 no PIX):')
for (const d of destinos) console.log(`  ${d.nome} | R$ ${brl(d.total)} | ${d.comprovantes} comprovante(s) | conta própria: ${d.propria} | fornecedor: ${d.fornecedorNome ?? '—'}`)
const paraFornecedor = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
console.log('fornecedores a abater:', paraFornecedor.length)

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-techway-fechar-tere-24-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  caixa_antes: caixa,
  movimentos_antes: movs ?? [],
  lancamentos_antes: lancs ?? [],
  valor_esperado_antes: Number(esperadoAntes),
  valor_esperado_depois: esperadoDepois,
  valor_contado: CONTADO,
  destinos_pix: destinos,
  DESFAZER: `update movimentos_caixa set forma_pagamento='Dinheiro' where id in (${MOV.map((i) => `'${i}'`).join(',')}); update lancamentos set forma_pagamento='Dinheiro', conta_id='f56081a9-c5b9-4e29-80b8-d56359ed9a7b', historico_pagamentos='${JSON.stringify(lancs?.[0]?.historico_pagamentos ?? [])}'::jsonb where id in (${LANC.map((i) => `'${i}'`).join(',')}); update caixas set status='aberto', valor_fechamento=null, obs_fechamento=null, fechado_em=null, pix_resolucao=null where id='${CAIXA}'`,
}, null, 1))

// 1. TECHWAY: Dinheiro -> PIX
for (const l of lancs ?? []) {
  const hist = Array.isArray(l.historico_pagamentos) ? l.historico_pagamentos : []
  const novo = hist.map((h) => (String(h?.forma ?? '') === 'Dinheiro' ? { ...h, forma: 'PIX' } : h))
  const { error } = await s.from('lancamentos').update({ forma_pagamento: 'PIX', conta_id: CONTA_PIX_TERE, historico_pagamentos: novo, updated_at: agora }).eq('id', l.id)
  if (error) throw new Error(`fiado ${l.descricao}: ${error.message}`)
  console.log(`  ${l.descricao}: Dinheiro -> PIX`)
}
const { error: em } = await s.from('movimentos_caixa').update({ forma_pagamento: 'PIX' }).in('id', MOV)
if (em) throw new Error('movimentos: ' + em.message)
console.log('  2 movimentos do caixa passaram para PIX')

// 2. fecha o caixa com o valor contado
const obs = 'Fechado em 25/12 com o valor contado pela loja (R$ ' + brl(CONTADO) + '). Depois de corrigir as duas '
  + 'quitações do TECHWAY de dinheiro para PIX (#21063 R$ 66,00 e #20827 R$ 15,00 — o PIX de R$ 176,00 do cliente '
  + 'é um só), o esperado da gaveta ficou em R$ ' + brl(esperadoDepois) + ' e a contagem sobra R$ ' + brl(CONTADO - esperadoDepois)
  + '. Não há registro de R$ 51,00 no dia. Fechado acima do limite de divergência por ordem do dono. '
  + 'PIX do dia: diferença de R$ 9,00 (comprovante de R$ 41,00 da LUANNA MAYARA, apagado do grupo e sem lançamento, '
  + 'menos R$ 32,00 da venda #21256 lançados em PIX sem comprovante).'

const { error: errFechar } = await s.from('caixas').update({
  status: 'fechado', valor_fechamento: CONTADO, obs_fechamento: obs, fechado_em: agora,
}).eq('id', CAIXA).eq('status', 'aberto')
if (errFechar) throw new Error('fechar caixa: ' + errFechar.message)
console.log('  caixa fechado com R$', brl(CONTADO))

const registro = { janela: { de: caixa.aberto_em, ate: agora }, fornecedores: [], contaPropria: [], naoIdentificado: { total: 0, comprovantes: 0 }, naoAbatido: 0 }
for (const d of destinos) {
  if (d.propria) { registro.contaPropria.push({ nome: d.nome, total: d.total, comprovantes: d.comprovantes }); continue }
  if (!d.fornecedorId) {
    registro.naoIdentificado.total = Math.round((registro.naoIdentificado.total + d.total) * 100) / 100
    registro.naoIdentificado.comprovantes += d.comprovantes
  }
}
const desdeMs = new Date(caixa.aberto_em).getTime()
const mesDaSessao = new Date(caixa.aberto_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01'
for (const d of paraFornecedor) {
  const { data: notas } = await s.from('lancamentos')
    .select('historico_pagamentos').eq('tipo', 'pagar').eq('pessoa_id', d.fornecedorId).gte('data_vencimento', mesDaSessao)
  const jaAbatido = (notas ?? []).reduce((t, n) => {
    const hist = Array.isArray(n.historico_pagamentos) ? n.historico_pagamentos : []
    return t + hist.filter((h) => h.forma === 'PIX do cliente ao fornecedor'
      && (h.caixa_id ? h.caixa_id === CAIXA : new Date(h.data).getTime() >= desdeMs))
      .reduce((x, h) => x + Number(h.valor ?? 0), 0)
  }, 0)
  const falta = Math.round((d.total - jaAbatido) * 100) / 100
  if (falta <= 0.005) {
    registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round(jaAbatido * 100) / 100, credito: 0, comprovantes: d.comprovantes })
    continue
  }
  const r = await abaterNaDivida(s, d.fornecedorNome ?? d.nome, caixa.loja_id, falta,
    `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa)`, 'PIX do cliente ao fornecedor', d.fornecedorId, null, CAIXA)
  if (!r.ok) {
    console.error('baixa automática falhou para', d.fornecedorNome, r.erro)
    registro.naoAbatido = Math.round((registro.naoAbatido + falta) * 100) / 100
    continue
  }
  console.log('   abatido', d.fornecedorNome, 'R$', brl(falta), '| crédito R$', brl(r.credito))
  registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round((falta - r.credito) * 100) / 100, credito: r.credito, comprovantes: d.comprovantes })
}
const { error: errRastro } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', CAIXA)
if (errRastro) throw new Error('gravar pix_resolucao: ' + errRastro.message)

const { data: depois } = await s.from('caixas').select('status, valor_fechamento, fechado_em, pix_resolucao').eq('id', CAIXA).maybeSingle()
console.log('\ndepois:', JSON.stringify({ status: depois?.status, fechamento: depois?.valor_fechamento, fechado_em: depois?.fechado_em }))
console.log('pix_resolucao:', JSON.stringify(depois?.pix_resolucao))
console.log('backup + DESFAZER:', arquivo)
