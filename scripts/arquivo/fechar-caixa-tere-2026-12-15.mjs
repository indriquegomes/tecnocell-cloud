// FECHA o caixa de Teresópolis de 15/12 (cff758a3) com a contagem da loja: R$ 2.194,00.
//
// Antes de fechar, resolve a TRAVA do fechamento: a retirada de R$ 60,00 em dinheiro de
// 10:21:05 ("quitei a mais - mari - albuquerque") está sem lançamento, e a regra do dono
// (06/11) manda dinheiro que sai do caixa ter destino. Ela ganha o lançamento no mesmo
// padrão da sangria do app: pagar, pago, categoria 'Sangria / Retirada', forma Dinheiro,
// sem conta (saiu da gaveta), loja Teresópolis — e o movimento passa a apontar para ele.
//
// Depois fecha (status/valor_fechamento/obs) e roda a baixa automática do "PIX do dia"
// (lib/pix-do-dia.ts + lib/abater-divida.ts), gravando o rastro em caixas.pix_resolucao.
//
// DRY por padrão; grava com `--aplicar`. Backup e DESFAZER no arquivo de backup.
// Uso: node --import ./test/alias.mjs scripts/arquivo/fechar-caixa-tere-2026-12-15.mjs [--aplicar]
import fs from 'node:fs'
import crypto from 'node:crypto'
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

const CAIXA = 'cff758a3-78a3-421c-b831-a3dd0dc9734f'
const CONTADO = 2194.00
const RETIRADA = 'e099d856-b10c-4494-87ba-e357e64f3c7c'   // retirada 60,00 "quitei a mais - mari - albuquerque"
const OBS = 'Contagem da loja: R$ 2.194,00 em gaveta = esperado depois dos consertos do dia '
  + '(MICHEL GARCIA R$ 140,00 passou de PIX para dinheiro; baixas de 13:09 do JONATHAN MATHEUS VICTORIA DA ROCHA, '
  + 'R$ 62,00 + R$ 50,63, desfeitas). PIX: R$ 3.696,20 lançado contra R$ 3.584,20 de comprovantes do dia — '
  + 'diferença de R$ 112,00 = R$ 113,00 do PIX de 10/12 do JONATHAN MATHEUS VICTORIA DA ROCHA (baixado hoje, '
  + 'comprovante de outro dia) menos R$ 1,00 da venda #19276, lançada em R$ 49,00 com comprovante de R$ 50,00.'

const { data: c, error: eC } = await s.from('caixas').select('*').eq('id', CAIXA).maybeSingle()
if (eC) throw new Error(eC.message)
if (!c) { console.error('caixa não encontrado'); process.exit(1) }
if (c.status !== 'aberto') { console.error('caixa já está', c.status); process.exit(1) }

const { data: rpcEsperado } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA })
const esperado = Number(rpcEsperado) || 0
const { data: ret } = await s.from('movimentos_caixa').select('*').eq('id', RETIRADA).maybeSingle()
const { data: semDestino } = await s.from('movimentos_caixa').select('valor, motivo')
  .eq('caixa_id', CAIXA).is('lancamento_id', null).in('tipo', ['retirada', 'sangria']).ilike('forma_pagamento', '%dinheiro%')

console.log('caixa:', CAIXA, '| aberto', sp(c.aberto_em), '| status', c.status)
console.log('esperado da gaveta:', brl(esperado), '| contado pela loja:', brl(CONTADO), '| diferença:', brl(CONTADO - esperado))
console.log('retiradas em dinheiro sem destino:', (semDestino ?? []).length, JSON.stringify(semDestino ?? []))
console.log('retirada a documentar:', JSON.stringify({ id: ret?.id, valor: ret?.valor, motivo: ret?.motivo, quando: sp(ret?.created_at) }))

// PIX do dia
const destinos = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
const fornecedores = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
console.log('\n=== PIX DO DIA ===')
for (const d of destinos) console.log(` ${d.propria ? '[conta nossa]' : d.fornecedorId ? '[FORNECEDOR]' : '[não id]'} ${d.nome} · R$ ${brl(d.total)} · ${d.comprovantes} comprovante(s)${d.fornecedorNome ? ` → ${d.fornecedorNome}` : ''}`)

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, caixa_antes: c, esperado, contado: CONTADO, retirada: ret ?? null, pix_destinos: destinos, abatimentos: [], DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-fechar-caixa-tere-2026-12-15-${agora.replace(/[:.]/g, '-')}.json`

// 1) lançamento para a retirada de R$ 60,00 (destino do dinheiro que saiu da gaveta)
let lancRetirada = null
if (ret && !ret.lancamento_id) {
  const id = crypto.randomUUID()
  const { error: eLanc } = await s.from('lancamentos').insert({
    id,
    descricao: 'Retirada do caixa — quitei a mais (JOAO PEDRO ALVES COELHO (ALBUQUERQUE)) — 15/12/2026',
    valor: Number(ret.valor), valor_pago: Number(ret.valor),
    tipo: 'pagar', status: 'pago', categoria: 'Sangria / Retirada', subcategoria: null,
    pessoa_nome: 'Caixa Teresópolis', pessoa_id: null, loja_id: c.loja_id, conta_id: null,
    forma_pagamento: 'Dinheiro',
    data_competencia: '2026-12-15', data_vencimento: '2026-12-15',
    data_pagamento: ret.created_at, historico_pagamentos: [], updated_at: agora,
  })
  if (eLanc) throw new Error('lançamento da retirada: ' + eLanc.message)
  const { error: eLink } = await s.from('movimentos_caixa').update({ lancamento_id: id }).eq('id', RETIRADA)
  if (eLink) throw new Error('ligar a retirada ao lançamento: ' + eLink.message)
  lancRetirada = id
  backup.lancamento_retirada = id
}

// 2) fecha o caixa
const { error: eFech } = await s.from('caixas').update({
  status: 'fechado', valor_fechamento: CONTADO, obs_fechamento: OBS, fechado_em: agora,
}).eq('id', CAIXA).eq('status', 'aberto')
if (eFech) throw new Error('não fechou o caixa: ' + eFech.message)

// 3) baixa automática do PIX do dia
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
  '2': lancRetirada ? `update movimentos_caixa set lancamento_id=null where id='${RETIRADA}'; delete from lancamentos where id='${lancRetirada}'` : 'nada',
  '3': 'devolver as notas abatidas pelo PIX do dia (histórico "PIX do cliente ao fornecedor" em cada nota)',
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

console.log('\n=== FECHADO ===')
console.log('valor_fechamento:', brl(CONTADO), '| esperado:', brl(esperado), '| diferença:', brl(CONTADO - esperado))
if (lancRetirada) console.log('lançamento da retirada:', lancRetirada)
console.log('abatimentos do PIX do dia:', JSON.stringify(backup.abatimentos, null, 1))
console.log('backup + DESFAZER:', arquivo)
