// CRUZA as telas/regras que dependem do que foi mudado em 19/12: fichas de pessoas (nome
// x cadastro), INOVA/PIX do dia, H2O (h20 + fantasma), lembretes de pagamento e caixas
// abertos. SÓ LÊ.
// Uso: node --import ./test/alias.mjs scripts/arquivo/verificar-alinhamento-19-12.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { resolverPixDoDia } from '@/lib/pix-do-dia'
import { pendentesDeHoje } from '@/lib/lembretes'


const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'
const falhas = []
const ok = (cond, texto) => { console.log(`${cond ? 'OK  ' : 'FALHA'} ${texto}`); if (!cond) falhas.push(texto) }

// ── A) fichas de pessoas ──────────────────────────────────────────────────────
console.log('=== A) PESSOAS (nome x cadastro) ===')
const pessoas = []
for (let from = 0; ; from += 1000) {
  const { data, error } = await s.from('pessoas').select('id, nome, nome_norm, tipo, ativo, cpf_cnpj').order('id').range(from, from + 999)
  if (error) throw new Error(error.message)
  pessoas.push(...data)
  if (data.length < 1000) break
}
const porNorm = new Map()
for (const p of pessoas) { const k = p.nome_norm ?? ''; if (k) porNorm.set(k, [...(porNorm.get(k) ?? []), p]) }
const dupAtivos = [...porNorm.entries()].filter(([, g]) => g.filter((p) => p.ativo).length > 1)
ok(dupAtivos.length <= 1, `nomes repetidos entre fichas ATIVAS: ${dupAtivos.length} (${dupAtivos.map(([k, g]) => k + ': ' + g.filter(p => p.ativo).map(p => p.nome).join(' / ')).join(' | ')})`)
const idsPessoas = new Set(pessoas.map((p) => p.id))

const lancs = []
for (let from = 0; ; from += 1000) {
  const { data, error } = await s.from('lancamentos').select('id, tipo, status, valor, pessoa_id, pessoa_nome, loja_id, categoria, historico_pagamentos').order('id').range(from, from + 999)
  if (error) throw new Error(error.message)
  lancs.push(...data)
  if (data.length < 1000) break
}
const orfaos = lancs.filter((l) => l.pessoa_id && !idsPessoas.has(l.pessoa_id))
ok(orfaos.length === 0, `lançamentos com pessoa_id que não existe mais: ${orfaos.length}`)

const porNomeSet = new Set(pessoas.filter((p) => p.ativo).map((p) => p.nome_norm))
const pendSemFicha = lancs.filter((l) => l.tipo === 'pagar' && l.status === 'pendente' && !l.pessoa_id && l.pessoa_nome && porNomeSet.has(String(l.pessoa_nome).trim().toLowerCase()))
ok(pendSemFicha.length === 0, `pagar pendente só pelo nome (a ficha existe): ${pendSemFicha.length} linha(s)`)
for (const l of pendSemFicha.slice(0, 5)) console.log(`     R$ ${brl(l.valor)} · ${l.pessoa_nome} · ${String(l.categoria ?? '')}`)
const pendSemFichaTotal = pendSemFicha.reduce((t, l) => t + Number(l.valor ?? 0), 0)
if (pendSemFicha.length) console.log('     total R$', brl(pendSemFichaTotal))

// ── B) INOVA / PIX do dia ─────────────────────────────────────────────────────
console.log('\n=== B) INOVA e PIX DO DIA ===')
const { data: inova } = await s.from('pessoas').select('id, nome, cnpj_x').eq('id', '63fcac1fb418e8b1b3a3471e').maybeSingle().then((r) => r, () => ({ data: null }))
const { data: inovaP } = await s.from('pessoas').select('id, nome, cpf_cnpj, chave_pix, tipo, ativo').eq('id', '63fcac1fb418e8b1b3a3471e').maybeSingle()
ok(!!inovaP && inovaP.ativo && inovaP.cpf_cnpj === '37.010.872/0001-40', `ficha INOVA ativa e com CNPJ: ${inovaP?.cpf_cnpj ?? 'sem CNPJ'}`)
const { data: cfg } = await s.from('configuracoes').select('chave, valor').like('chave', 'pix_do_dia:%')
for (const c of cfg ?? []) {
  const chave = c.valor?.chave
  const loja = c.chave.split(':')[1]
  const { data: dono } = await s.from('pessoa_chaves_pix').select('pessoa_id, favorecido').eq('chave', chave).maybeSingle()
  ok(!!dono && dono.pessoa_id === inovaP?.id, `PIX do dia ${loja.slice(0, 8)} → chave ${chave} pertence ao INOVA`)
}
const { data: abertos } = await s.from('caixas').select('id, loja_id, aberto_em').eq('status', 'aberto')
for (const c of abertos ?? []) {
  const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
  const inovaDest = d.filter((x) => x.fornecedorNome === 'INOVA' || x.nome.toUpperCase().includes('ATRATIVA'))
  ok(inovaDest.length > 0 && inovaDest.every((x) => x.fornecedorId === inovaP?.id), `caixa aberto ${c.id.slice(0, 8)} (${c.loja_id.slice(0, 8)}): comprovantes do INOVA reconhecidos (${inovaDest.map((x) => brl(x.total)).join(', ') || 'nenhum'})`)
}

// ── C) H2O (h20 juntado + fantasma cancelada) ────────────────────────────────
console.log('\n=== C) H2O ===')
const H2O = '698ca68bab433fc39fef7b75'
const pend = lancs.filter((l) => l.tipo === 'pagar' && l.status === 'pendente' && l.pessoa_id === H2O)
const pendNome = lancs.filter((l) => l.tipo === 'pagar' && l.status === 'pendente' && !l.pessoa_id && /^h2o$/i.test(String(l.pessoa_nome ?? '').trim()))
console.log('     H2O pendente por id: R$', brl(pend.reduce((t, l) => t + Number(l.valor ?? 0), 0)), 'em', pend.length, 'linhas')
console.log('     H2O pendente só por nome: R$', brl(pendNome.reduce((t, l) => t + Number(l.valor ?? 0), 0)), 'em', pendNome.length, 'linhas')
ok(pendNome.length === 0, 'nenhum pendente do H2O só pelo nome')
const h20vivo = pessoas.some((p) => String(p.nome_norm) === 'h20')
ok(!h20vivo, 'cadastro "h20" (zero) não existe mais')
const fantasma = lancs.find((l) => l.id === 'c8d6c617-2ec5-4af0-8294-5af28290c7cb')
ok(!!fantasma && fantasma.status === 'cancelado', `linha 615,90 está cancelada: ${fantasma?.status}`)

// ── D) lembretes de pagamento ─────────────────────────────────────────────────
console.log('\n=== D) LEMBRETES DE PAGAMENTO ===')
const { data: lemb } = await s.from('lembretes').select('id, titulo, perfil_id, cargo_id, hora, dias, ativo, tipo, valor, chave_pix').eq('ativo', true)
const pags = (lemb ?? []).filter((l) => l.tipo === 'pagamento')
ok(pags.every((l) => String(l.hora).startsWith('05:00')), `hora dos lembretes de pagamento ativos: ${[...new Set(pags.map((l) => l.hora))].join(', ')}`)
const sete = new Date(Date.now() - 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const { data: feitos } = await s.from('lembretes_feitos').select('lembrete_id, perfil_id, feito_em, data').gte('data', sete)
const agoraPend = pendentesDeHoje(lemb ?? [], feitos ?? [], 'indrique', null, new Date(), true)
console.log('     pendentes agora pelo cálculo do app:', agoraPend.length, '| pagamentos:', agoraPend.filter((p) => p.tipo === 'pagamento').length, '| rotinas:', agoraPend.filter((p) => p.tipo === 'rotina').length)
ok(agoraPend.filter((p) => p.tipo === 'pagamento').length === pags.length, `todo pagamento ativo aparece pendente agora (${pags.length})`)

// ── E) caixas abertos: travas e PIX x comprovantes ────────────────────────────
console.log('\n=== E) CAIXAS ABERTOS ===')
for (const c of abertos ?? []) {
  const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', c.id)
  const semDestino = (movs ?? []).filter((m) => !m.lancamento_id && ['retirada', 'sangria'].includes(m.tipo) && String(m.forma_pagamento ?? '').toLowerCase().includes('dinheiro'))
  ok(semDestino.length === 0, `caixa ${c.id.slice(0, 8)}: sem retirada em dinheiro sem destino`)
  const { data: vendas } = await s.from('vendas').select('id').eq('caixa_id', c.id).eq('status', 'concluida')
  const ids = (vendas ?? []).map((v) => v.id)
  let pixV = 0
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await s.from('pagamentos_venda').select('valor, status, formas_pagamento(tipo)').in('venda_id', ids.slice(i, i + 100))
    for (const p of data ?? []) if (p.status === 'pago' && p.formas_pagamento?.tipo === 'pix') pixV += Number(p.valor)
  }
  const pixF = (movs ?? []).filter((m) => m.tipo === 'recebimento' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
  const ref = (movs ?? []).filter((m) => m.tipo === 'reforco' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
  const ret = (movs ?? []).filter((m) => m.tipo === 'retirada' && String(m.forma_pagamento ?? '').toLowerCase().includes('pix')).reduce((t, m) => t + Number(m.valor), 0)
  const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
  const comp = d.reduce((t, x) => t + x.total, 0)
  const dif = Math.round((pixV + pixF + ref - ret - comp) * 100) / 100
  console.log(`     caixa ${c.id.slice(0, 8)} (${c.loja_id.slice(0, 8)}) | PIX lançado R$ ${brl(pixV + pixF + ref - ret)} | comprovantes R$ ${brl(comp)} | diferença R$ ${brl(dif)}`)
}

console.log('\n=== RESULTADO ===')
console.log(falhas.length ? `${falhas.length} ponto(s) para olhar:\n - ${falhas.join('\n - ')}` : 'tudo alinhado')
