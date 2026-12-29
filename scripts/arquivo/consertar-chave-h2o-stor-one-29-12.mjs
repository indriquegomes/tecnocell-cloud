// A CHAVE 67.262.680/0001-92 (STOR ONE LTDA, Itaú) É DO FORNECEDOR H2O — CONSERTO DA CONTA
// DAS LOJAS E DO ABATIMENTO QUE FICOU DE FORA EM 28/12.
//
// Palavras do dono em 29/12/2026: "Chave (CNPJ): 67.262.680/0001-92 · Nome: STOR ONE LTDA ·
// Banco: Itaú — essa é a verdade da chave do H2O. Procure por divergências em todo o app e
// conserte agora".
//
// DIVERGÊNCIAS ACHADAS:
//  1. As DUAS contas PagBank estavam com `chave_pix` = 67262680000192 e titular "STOR ONE
//     LTDA" — a chave do FORNECEDOR. Como a chave mora em `contas.chave_pix`, o
//     `resolverPixDoDia` (ehContaPropria) passou a tratar o dinheiro que os clientes mandam
//     para a STOR ONE como CONTA PRÓPRIA e o fechamento não abateu nada do H2O. Valores
//     certos (backup de 24/12, `backup-pix-stor-one-23-12-...json`):
//       Conta Principal Petrópolis (PagBank)  → chave 38216415000170, titular 38.216.415 JOAO VITOR MAXIMIANO
//       Conta Principal Teresópolis (PagBank) → chave 69.719.272/0001-42, titular J V M FRANCA ELETRONICOS
//  2. Três fechamentos de 28/12 (dois de Petrópolis e um de Teresópolis) classificaram a
//     STOR ONE como conta própria e não abateram a dívida do H2O: R$ 2.629,00 + R$ 695,20 +
//     R$ 2.592,55 = R$ 5.916,75. Os fechamentos de 24/12 e 26/12, com a mesma regra, abateram
//     (895,00 · 1.287,90 · 2.276,62 · 5.835,80) — a régua do app tem de ser uma só.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/consertar-chave-h2o-stor-one-29-12.mjs [--aplicar]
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

const CONTAS_CERTAS = [
  { id: '24bff81f-9728-4e10-9b1b-9aad26a2952d', nome: 'Conta Principal Petrópolis (PagBank)', chave_pix: '38216415000170', titular: '38.216.415 JOAO VITOR MAXIMIANO' },
  { id: '46f729d4-7456-431f-823b-60283533d67b', nome: 'Conta Principal Teresópolis (PagBank)', chave_pix: '69.719.272/0001-42', titular: 'J V M FRANCA ELETRONICOS' },
]

// ── 1. CONFERIR o cadastro antes ─────────────────────────────────────────────
const { data: contas } = await s.from('contas').select('id, nome, chave_pix, titular').in('id', CONTAS_CERTAS.map((c) => c.id))
const antesContas = contas ?? []
console.log('== contas hoje ==')
for (const c of antesContas) console.log(`  ${c.nome} | chave ${c.chave_pix} | titular ${c.titular}`)
const comChaveDoFornecedor = antesContas.filter((c) => String(c.chave_pix ?? '').replace(/\D/g, '').includes('67262680000192'))
if (comChaveDoFornecedor.length === 0) console.log('  (nenhuma conta está com a chave do H2O — nada a corrigir aqui)')

const { data: h2o } = await s.from('pessoas').select('id, nome, cpf_cnpj, chave_pix, ativo').ilike('nome', 'H2O').maybeSingle()
console.log('\n== ficha do H2O ==', JSON.stringify(h2o))
const { data: chaves } = await s.from('pessoa_chaves_pix').select('id, chave, favorecido, banco, ativo').eq('pessoa_id', h2o?.id)
for (const k of chaves ?? []) console.log(`  chave ${k.chave} | favorecido ${k.favorecido} | banco ${k.banco} | ativo ${k.ativo}`)
const { data: outras } = await s.from('pessoas').select('id, nome, tipo, cpf_cnpj').eq('cpf_cnpj', '67.262.680/0001-92')
console.log('  pessoas com esse CNPJ:', (outras ?? []).map((p) => p.nome).join(', ') || '—')

// ── 2. Fechamentos de 28/12 que não abateram o H2O ───────────────────────────
const { data: caixas } = await s.from('caixas').select('id, loja_id, aberto_em, fechado_em, pix_resolucao')
  .gte('aberto_em', '2026-12-28T00:00:00-03:00').not('pix_resolucao', 'is', null).order('aberto_em')
const alvos = []
for (const c of caixas ?? []) {
  const r = c.pix_resolucao ?? {}
  const stor = (r.contaPropria ?? []).filter((d) => /stor one/i.test(d.nome ?? ''))
  if (stor.length === 0) continue
  alvos.push({ caixa: c, registroAntes: r, totalStor: stor.reduce((t, d) => t + Number(d.total ?? 0), 0) })
}
console.log('\n== fechamentos com a STOR ONE como conta própria ==')
for (const a of alvos) console.log(`  caixa ${a.caixa.id} | loja ${a.caixa.loja_id.slice(0, 8)} | aberto ${String(a.caixa.aberto_em).slice(0, 16)} | fechado ${String(a.caixa.fechado_em).slice(0, 16)} | STOR ONE R$ ${brl(a.totalStor)}`)
const totalAlvo = alvos.reduce((t, a) => t + a.totalStor, 0)
console.log('  TOTAL a abater no H2O: R$', brl(totalAlvo))

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

// ── 3. BACKUP ────────────────────────────────────────────────────────────────
const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-chave-h2o-stor-one-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'A chave 67.262.680/0001-92 (STOR ONE LTDA, Itaú) é do H2O: devolver a chave própria das duas contas PagBank e abater do H2O o PIX dos fechamentos de 28/12 que saiu como conta própria',
  contas_antes: antesContas,
  fechamentos_antes: alvos.map((a) => ({ caixa_id: a.caixa.id, loja_id: a.caixa.loja_id, pix_resolucao: a.registroAntes, abater: a.totalStor })),
  DESFAZER: [
    ...antesContas.map((c) => `update contas set chave_pix = '${c.chave_pix}', titular = '${String(c.titular ?? '').replace(/'/g, "''")}' where id = '${c.id}';`),
    'Os abatimentos no H2O estão no histórico das notas com forma "PIX do cliente ao fornecedor" e caixa_id dos caixas abaixo — desfazer = devolver as notas (ver backup de cada abatimento).',
  ].join('\n'),
}, null, 1))
console.log('\nbackup:', arquivo)

// ── 4. DEVOLVER A CHAVE PRÓPRIA DE CADA CONTA ────────────────────────────────
for (const c of CONTAS_CERTAS) {
  const { error } = await s.from('contas').update({ chave_pix: c.chave_pix, titular: c.titular }).eq('id', c.id)
  if (error) throw new Error(`conta ${c.nome}: ${error.message}`)
  console.log(`conta corrigida: ${c.nome} → chave ${c.chave_pix} | titular ${c.titular}`)
}

// ── 5. ABATER O H2O NOS FECHAMENTOS DE 28/12 ─────────────────────────────────
for (const a of alvos) {
  const c = a.caixa
  const destinos = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
  console.log(`\ncaixa ${c.id} (${c.loja_id.slice(0, 8)}):`)
  for (const d of destinos) console.log(`   ${d.nome} | R$ ${brl(d.total)} | ${d.comprovantes} comprovante(s) | conta própria: ${d.propria} | fornecedor: ${d.fornecedorNome ?? '—'}`)

  const paraFornecedor = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)
  const registro = {
    janela: a.registroAntes.janela ?? { de: c.aberto_em, ate: c.fechado_em },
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
  const desdeMs = new Date(c.aberto_em).getTime()
  const mesDaSessao = new Date(c.aberto_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01'
  for (const d of paraFornecedor) {
    const { data: notas } = await s.from('lancamentos')
      .select('historico_pagamentos').eq('tipo', 'pagar').eq('pessoa_id', d.fornecedorId).gte('data_vencimento', mesDaSessao)
    const jaAbatido = (notas ?? []).reduce((t, n) => {
      const hist = Array.isArray(n.historico_pagamentos) ? n.historico_pagamentos : []
      return t + hist
        .filter((h) => h.forma === 'PIX do cliente ao fornecedor'
          && (h.caixa_id ? h.caixa_id === c.id : new Date(h.data).getTime() >= desdeMs))
        .reduce((x, h) => x + Number(h.valor ?? 0), 0)
    }, 0)
    const falta = Math.round((d.total - jaAbatido) * 100) / 100
    if (falta <= 0.005) {
      registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round(jaAbatido * 100) / 100, credito: 0, comprovantes: d.comprovantes })
      continue
    }
    const r = await abaterNaDivida(s, d.fornecedorNome ?? d.nome, c.loja_id, falta,
      `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa, corrigido em 29/12)`,
      'PIX do cliente ao fornecedor', d.fornecedorId, null, c.id)
    if (!r.ok) {
      console.error('  FALHOU abater', d.fornecedorNome, r.erro)
      registro.naoAbatido = Math.round((registro.naoAbatido + falta) * 100) / 100
      continue
    }
    registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId, resolvido: d.total, abatido: Math.round((falta - r.credito) * 100) / 100, credito: r.credito, comprovantes: d.comprovantes })
    console.log(`   abatido R$ ${brl(falta)} na dívida do ${d.fornecedorNome ?? d.nome}`)
  }
  const { error } = await s.from('caixas').update({ pix_resolucao: registro }).eq('id', c.id)
  if (error) throw new Error(`caixa ${c.id}: erro ao gravar o rastro: ${error.message}`)
  console.log('   rastro atualizado')
}

// ── 6. CONFERIR ──────────────────────────────────────────────────────────────
console.log('\n── DEPOIS ──')
const { data: depois } = await s.from('contas').select('nome, chave_pix, titular').in('id', CONTAS_CERTAS.map((c) => c.id))
for (const c of depois ?? []) console.log(`  ${c.nome} | chave ${c.chave_pix} | titular ${c.titular}`)
const { data: caixasDepois } = await s.from('caixas').select('id, loja_id, pix_resolucao').gte('aberto_em', '2026-12-28T00:00:00-03:00').not('pix_resolucao', 'is', null)
for (const c of caixasDepois ?? []) console.log('  caixa', c.id.slice(0, 8), JSON.stringify({ contaPropria: c.pix_resolucao.contaPropria, fornecedores: c.pix_resolucao.fornecedores }))
