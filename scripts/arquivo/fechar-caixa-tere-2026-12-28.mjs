// FECHA O CAIXA DE TERESÓPOLIS DE 28/12/2026 (341f7521, aberto 28/12 08:01) — pedido do dono
// em 29/12 ("fecha o cx e me manda um resumo da explicação pro funcionário").
//
// Mesma régua do botão "Fechar caixa" (app/painel/pdv/operacao/actions.ts):
//   1. recusa retirada/sangria em dinheiro sem lançamento (bloqueio do dono);
//   2. esperado pelo RPC calcular_valor_esperado (nunca confia em número digitado);
//   3. grava status fechado, valor_fechamento (o CONTADO), fechado_em e observação;
//   4. roda o "PIX do dia" do fechamento (abate no fornecedor o que ainda não foi abatido
//      nesta sessão) e grava o rastro em caixas.pix_resolucao.
//
// Contagem informada pelo dono: R$ 2.072,00. Esperado da gaveta: R$ 2.073,00 → falta R$ 1,00
// (dentro do limite de divergência de R$ 20,00).
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/fechar-caixa-tere-2026-12-28.mjs [--aplicar]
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

const CAIXA = '341f7521-732f-4cb9-a1ae-bc9af6d5fc4e'
const CONTADO = 2072

const { data: caixa } = await s.from('caixas').select('id, loja_id, status, valor_abertura, aberto_em, fechado_em').eq('id', CAIXA).maybeSingle()
if (!caixa) throw new Error('caixa não existe')
if (caixa.status !== 'aberto') throw new Error('caixa já está ' + caixa.status)
console.log('caixa:', JSON.stringify(caixa))

const { data: semDestino } = await s.from('movimentos_caixa')
  .select('valor, motivo, tipo').eq('caixa_id', CAIXA).is('lancamento_id', null)
  .in('tipo', ['retirada', 'sangria']).ilike('forma_pagamento', '%dinheiro%')
const totalSemDestino = (semDestino ?? []).reduce((t, m) => t + Number(m.valor ?? 0), 0)
if (totalSemDestino > 0.005) throw new Error(`saíram R$ ${brl(totalSemDestino)} sem destino — pare`)

const { data: esperadoRpc, error: erroEsp } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
if (erroEsp) throw new Error('calcular_valor_esperado: ' + erroEsp.message)
const valorEsperado = Number(esperadoRpc) || 0
const valorFechamento = CONTADO
const divergencia = Math.round((valorFechamento - valorEsperado) * 100) / 100
console.log('esperado (RPC): R$', brl(valorEsperado), '| contado pela loja: R$', brl(valorFechamento), '| diferença:', brl(divergencia))

const destinos = await resolverPixDoDia(s, caixa.loja_id, caixa.aberto_em)
console.log('\nPIX do dia desde', caixa.aberto_em, ':')
for (const d of destinos) console.log(`  ${d.nome} | R$ ${brl(d.total)} | ${d.comprovantes} comprovante(s) | conta própria: ${d.propria} | fornecedor: ${d.fornecedorNome ?? '—'}`)
const paraFornecedor = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
console.log('fornecedores a abater:', paraFornecedor.length)

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fechar-caixa-tere-28-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  caixa_antes: caixa,
  valor_esperado: valorEsperado,
  valor_fechamento: valorFechamento,
  divergencia,
  destinos_pix: destinos,
  DESFAZER: `update caixas set status='aberto', valor_fechamento=null, obs_fechamento=null, fechado_em=null, pix_resolucao=null where id='${CAIXA}'`,
}, null, 1))
console.log('backup:', arquivo)

const obs = 'Fechado em 29/12 com a contagem informada pela loja: R$ ' + brl(valorFechamento)
  + ' em dinheiro (esperado R$ ' + brl(valorEsperado) + ', diferença de R$ ' + brl(divergencia) + '). '
  + 'No dia, a quitação do fiado #21574 (BRENO EMANOEL OLIVEIRA) saiu como dinheiro e foi corrigida: '
  + 'R$ 74,00 em PIX mais R$ 3,00 abatidos de trocos anteriores. Entraram no caixa o acerto do motoboy '
  + 'Rafael Thomaz De Souza (R$ 159,00) e a sobra de R$ 3,00 do CENTER CEL. PIX do dia conferido em '
  + 'R$ 7.044,74. Explicação na área de trabalho (resumo-caixa-teresopolis-28-12-2026.txt).'

const { error: errFechar } = await s.from('caixas').update({
  status: 'fechado',
  valor_fechamento: valorFechamento,
  obs_fechamento: obs,
  fechado_em: agora,
}).eq('id', CAIXA).eq('status', 'aberto')
if (errFechar) throw new Error('fechar caixa: ' + errFechar.message)
console.log('\ncaixa fechado com R$', brl(valorFechamento))

const registro = {
  janela: { de: caixa.aberto_em, ate: agora },
  fornecedores: [],
  contaPropria: [],
  naoIdentificado: { total: 0, comprovantes: 0 },
  naoAbatido: 0,
}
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
    return t + hist
      .filter((h) => h.forma === 'PIX do cliente ao fornecedor' && new Date(h.data).getTime() >= desdeMs)
      .reduce((x, h) => x + Number(h.valor ?? 0), 0)
  }, 0)
  const falta = Math.round((d.total - jaAbatido) * 100) / 100
  if (falta <= 0.005) {
    registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round(jaAbatido * 100) / 100, credito: 0, comprovantes: d.comprovantes })
    continue
  }
  const r = await abaterNaDivida(s, d.fornecedorNome ?? d.nome, caixa.loja_id, falta,
    `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa)`, 'PIX do cliente ao fornecedor', d.fornecedorId)
  if (!r.ok) {
    console.error('baixa automática falhou para', d.fornecedorNome, r.erro)
    registro.naoAbatido = Math.round((registro.naoAbatido + falta) * 100) / 100
    continue
  }
  registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: falta, credito: r.credito ?? 0, comprovantes: d.comprovantes })
  console.log(`  abatido R$ ${brl(falta)} em ${d.fornecedorNome ?? d.nome}`)
}

const { error: errRastro } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', CAIXA)
if (errRastro) console.error('rastro do PIX do dia não gravou:', errRastro.message)

console.log('\nrastro do PIX do dia:', JSON.stringify(registro))
