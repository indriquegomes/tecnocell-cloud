// CORRIGE O EXCESSO DO ABATIMENTO NO H2O FEITO MINUTOS ANTES (29/12/2026).
//
// `consertar-chave-h2o-stor-one-29-12.mjs` abateu usando `resolverPixDoDia(s, lojaId, desde)`,
// que NÃO tem limite de fim: ele lê todos os comprovantes desde a abertura do caixa até AGORA.
// Rodando depois do fechamento, entraram comprovantes que chegaram DEPOIS de cada fechamento —
// e os mesmos comprovantes ainda seriam contados no fechamento seguinte. Resultado: abateu
// R$ 7.333,95 quando o certo pelos rastros da época era R$ 5.916,75.
//
// O certo é o valor do RASTRO gravado no fechamento (contaPropria "STOR ONE LTDA" do
// `pix_resolucao` daquela janela):
//   caixa b1b232be (Petrópolis, aberto 28/12 08:02, fechado 20:31)  R$ 2.629,00 (25 compr.)
//   caixa 9f8014d3 (Petrópolis, aberto 28/12 17:31, fechado 21:56)  R$   695,20 ( 5 compr.)
//   caixa 341f7521 (Teresópolis, aberto 28/12 08:01, fechado 29/12 07:17) R$ 2.592,55 (22) — este já está certo
// Então: devolve R$ 1.056,20 na nota 175 e R$ 361,00 na nota 176, e refaz o rastro dos dois
// caixas de Petrópolis com o valor e a contagem da janela.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/corrigir-abatimento-h2o-janela-29-12.mjs [--aplicar]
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
const r2 = (n) => Math.round(Number(n) * 100) / 100

const H2O = '698ca68bab433fc39fef7b75'
const AJUSTES = [
  {
    notaId: 'd751fc8e-9304-4788-8f66-0d2f0bbaeefa', nota: 'NOTA 175 (Petrópolis)',
    caixaId: 'b1b232be-2bc4-45bd-a31e-54bdd673c4d0',
    abatido: 3685.2, certo: 2629, comprovantes: 25,
    contaPropria: [{ nome: 'JOAO VITOR MAXIMIANO FRANCA', total: 3754.2, comprovantes: 21 }],
    janela: { de: '2026-12-28T11:02:24.420579+00:00', ate: '2026-12-28T20:31:44.262Z' },
  },
  {
    notaId: '9aeb48f5-64dc-47e6-afff-5ee6c94888c4', nota: 'NOTA 176 (Petrópolis)',
    caixaId: '9f8014d3-4c3a-4769-8e0e-64007b7d5faf',
    abatido: 1056.2, certo: 695.2, comprovantes: 5,
    contaPropria: [],
    janela: { de: '2026-12-28T20:31:50.999318+00:00', ate: '2026-12-28T21:56:01.243Z' },
  },
]

// ── 1. LER e CONFERIR ───────────────────────────────────────────────────────
const antes = []
for (const a of AJUSTES) {
  const { data: n } = await s.from('lancamentos').select('id, descricao, valor, valor_pago, status, historico_pagamentos').eq('id', a.notaId).maybeSingle()
  if (!n) throw new Error(`${a.nota}: não achei a nota — pare`)
  const hs = Array.isArray(n.historico_pagamentos) ? n.historico_pagamentos : []
  const idx = hs.findIndex((h) => h.caixa_id === a.caixaId && h.forma === 'PIX do cliente ao fornecedor')
  if (idx === -1) throw new Error(`${a.nota}: não achei o abatimento deste caixa no histórico — pare`)
  if (r2(hs[idx].valor) !== r2(a.abatido)) throw new Error(`${a.nota}: o abatimento é ${hs[idx].valor}, não ${a.abatido} — pare`)
  const { data: c } = await s.from('caixas').select('id, loja_id, pix_resolucao').eq('id', a.caixaId).maybeSingle()
  if (!c) throw new Error(`caixa ${a.caixaId} não existe — pare`)
  a.excesso = r2(a.abatido - a.certo)
  a.notaAntes = n
  a.histIdx = idx
  a.caixaAntes = c
  antes.push(n)
  console.log(`${a.nota} | ${n.descricao} | valor hoje R$ ${brl(n.valor)} | abatimento do caixa ${a.caixaId.slice(0, 8)}: R$ ${brl(a.abatido)} → R$ ${brl(a.certo)} (devolver R$ ${brl(a.excesso)})`)
}

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

// ── 2. BACKUP ────────────────────────────────────────────────────────────────
const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-corrigir-abatimento-h2o-janela-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  motivo: 'O abatimento no H2O de 29/12 usou resolverPixDoDia sem limite de fim e pegou comprovantes de depois do fechamento; devolve o excesso e refaz o rastro com o valor da janela',
  notas_antes: antes,
  caixas_antes: AJUSTES.map((a) => ({ caixa_id: a.caixaId, pix_resolucao: a.caixaAntes.pix_resolucao })),
  DESFAZER: antes.map((n, i) => {
    const a = AJUSTES[i]
    const hs = Array.isArray(n.historico_pagamentos) ? [...n.historico_pagamentos] : []
    hs[a.histIdx] = { ...hs[a.histIdx], valor: a.abatido }
    return `update lancamentos set valor = ${n.valor}, historico_pagamentos = '${JSON.stringify(hs)}'::jsonb where id = '${n.id}';`
  }).join('\n'),
}, null, 1))
console.log('\nbackup:', arquivo)

// ── 3. GRAVAR ────────────────────────────────────────────────────────────────
for (const a of AJUSTES) {
  const hs = [...(a.notaAntes.historico_pagamentos ?? [])]
  hs[a.histIdx] = { ...hs[a.histIdx], valor: a.certo }
  const { error } = await s.from('lancamentos')
    .update({ valor: r2(Number(a.notaAntes.valor) + a.excesso), historico_pagamentos: hs })
    .eq('id', a.notaId)
  if (error) throw new Error(`${a.nota}: erro ao gravar: ${error.message}`)

  const registro = {
    janela: a.janela,
    fornecedores: [{ nome: 'H2O', fornecedorId: H2O, resolvido: a.certo, abatido: a.certo, credito: 0, comprovantes: a.comprovantes }],
    contaPropria: a.contaPropria,
    naoIdentificado: { total: 0, comprovantes: 0 },
    naoAbatido: 0,
  }
  const { error: e2 } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', a.caixaId)
  if (e2) throw new Error(`caixa ${a.caixaId}: erro no rastro: ${e2.message}`)
  console.log(`${a.nota}: nota em R$ ${brl(r2(Number(a.notaAntes.valor) + a.excesso))}, abatimento R$ ${brl(a.certo)}, rastro refeito`)
}

// ── 4. CONFERIR ──────────────────────────────────────────────────────────────
console.log('\n── DEPOIS ──')
let soma = 0
for (const a of AJUSTES) {
  const { data: n } = await s.from('lancamentos').select('valor, valor_pago, status, historico_pagamentos').eq('id', a.notaId).maybeSingle()
  const h = (n.historico_pagamentos ?? []).find((x) => x.caixa_id === a.caixaId)
  soma += Number(h?.valor ?? 0)
  const { data: c } = await s.from('caixas').select('pix_resolucao').eq('id', a.caixaId).maybeSingle()
  console.log(`${a.nota}: valor R$ ${brl(n.valor)} | ${n.status} | abatimento R$ ${brl(h?.valor)} | rastro ${JSON.stringify(c.pix_resolucao.fornecedores)}`)
}
const { data: ter } = await s.from('caixas').select('pix_resolucao').eq('id', '341f7521-732f-4cb9-a1ae-bc9af6d5fc4e').maybeSingle()
soma += Number(ter?.pix_resolucao?.fornecedores?.[0]?.abatido ?? 0)
console.log('TOTAL abatido no H2O pelos três fechamentos de 28/12: R$', brl(soma), '(esperado R$ 5.916,75)')
