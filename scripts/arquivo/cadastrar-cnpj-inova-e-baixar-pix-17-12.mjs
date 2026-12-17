// CADASTRA o CNPJ do INOVA (ATRATIVA ACESSÓRIOS) e LANÇA a baixa dos R$ 1.494,00 que
// ficaram sem abatimento no fechamento de Teresópolis de 17/12.
//
// Por que faltou: o cadastro INOVA (63fcac1fb418e8b1b3a3471e) estava com cpf_cnpj nulo. O
// comprovante traz destinatario_doc 37010872000140 e `casarFornecedor`
// (lib/pix-destinos.ts) não casa: a chave cadastrada é e-mail, o nome do cadastro (INOVA)
// não é parecido com o do comprovante (ATRATIVA ACESSORIOS PARA CELULARES). Com o CNPJ no
// cadastro o `porDoc` resolve.
//
// 1. grava cpf_cnpj = 37.010.872/0001-40 no cadastro INOVA (com backup);
// 2. roda `abaterNaDivida` com a régua do app: R$ 1.494,00 na dívida do INOVA da loja de
//    Teresópolis, forma "PIX do cliente ao fornecedor", sem mexer em conta;
// 3. atualiza `caixas.pix_resolucao` do caixa 541dfa08 (17/12) — sai de "não identificado"
//    e entra em fornecedores, com o abatido.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/cadastrar-cnpj-inova-e-baixar-pix-17-12.mjs [--aplicar]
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

const INOVA = '63fcac1fb418e8b1b3a3471e'
const CNPJ = '37.010.872/0001-40'
const CAIXA = '541dfa08-dac5-4828-a7cd-5863f340ca41'
const LOJA = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const VALOR = 1494

const { data: p } = await s.from('pessoas').select('*').eq('id', INOVA).maybeSingle()
const { data: c } = await s.from('caixas').select('id, pix_resolucao').eq('id', CAIXA).maybeSingle()
console.log('INOVA antes:', JSON.stringify({ nome: p?.nome, cpf_cnpj: p?.cpf_cnpj, chave_pix: p?.chave_pix, tipo: p?.tipo, ativo: p?.ativo }))
console.log('caixa 17/12 pix_resolucao:', JSON.stringify(c?.pix_resolucao))

const { data: pend } = await s.from('lancamentos').select('id, valor, descricao, data_vencimento')
  .eq('pessoa_id', INOVA).eq('tipo', 'pagar').eq('status', 'pendente').eq('loja_id', LOJA).order('data_vencimento')
console.log('\ndívida do INOVA em Teresópolis (pendente):', (pend ?? []).length, 'linhas')
for (const l of pend ?? []) console.log(`  ${String(l.data_vencimento ?? '').slice(0, 10)} | R$ ${brl(l.valor)} | ${String(l.descricao ?? '').slice(0, 60)}`)

// projeção pelo app
let falta = VALOR
console.log('\nprojeção do abatimento de R$', brl(VALOR))
for (const l of pend ?? []) {
  if (falta <= 0.005) break
  const v = Number(l.valor ?? 0)
  if (v <= 0) continue
  const abater = Math.min(v, falta)
  console.log(`  ${String(l.descricao ?? '').slice(0, 50)}: R$ ${brl(v)} → R$ ${brl(v - abater)} (-${brl(abater)})`)
  falta = Math.round((falta - abater) * 100) / 100
}
if (falta > 0.005) console.log('  sobram R$', brl(falta), '→ vira crédito com o fornecedor')

if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, pessoa_antes: p, pix_resolucao_antes: c?.pix_resolucao ?? null, divida_antes: pend ?? [], valor: VALOR, DESFAZER: {} }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-cnpj-inova-baixa-1494-${agora.replace(/[:.]/g, '-')}.json`

// 1) CNPJ no cadastro
{
  const { error } = await s.from('pessoas').update({ cpf_cnpj: CNPJ }).eq('id', INOVA)
  if (error) throw new Error('gravar CNPJ: ' + error.message)
}
// 2) baixa pela régua do app
const r = await abaterNaDivida(s, 'INOVA', LOJA, VALOR,
  'Crédito de PIX do cliente — INOVA (ATRATIVA ACESSÓRIOS) — fechamento de caixa 17/12',
  'PIX do cliente ao fornecedor', INOVA)
console.log('\nabaterNaDivida:', JSON.stringify(r))
backup.abatimento = r
if (!r.ok) throw new Error('abatimento falhou: ' + r.erro)

// 3) rastro do fechamento: sai de não identificado, entra em fornecedores
{
  const reg = c?.pix_resolucao ? JSON.parse(JSON.stringify(c.pix_resolucao)) : null
  if (reg) {
    reg.naoIdentificado = { total: 0, comprovantes: 0 }
    reg.fornecedores = [...(reg.fornecedores ?? []), {
      nome: 'INOVA (ATRATIVA ACESSÓRIOS)', fornecedorId: INOVA,
      resolvido: VALOR, abatido: Math.round((VALOR - r.credito) * 100) / 100, credito: r.credito, comprovantes: 19,
    }]
    const { error } = await s.from('caixas').update({ pix_resolucao: reg }).eq('id', CAIXA)
    if (error) throw new Error('pix_resolucao: ' + error.message)
    backup.pix_resolucao_depois = reg
  }
}
backup.DESFAZER = {
  '1': `update pessoas set cpf_cnpj = null where id = '${INOVA}'`,
  '2': `devolver a dívida do INOVA ao estado de "divida_antes" (o abatimento está no historico_pagamentos de cada nota com forma "PIX do cliente ao fornecedor")`,
  '3': `update caixas set pix_resolucao = '${JSON.stringify(c?.pix_resolucao ?? null)}'::jsonb where id = '${CAIXA}'`,
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

// confere
const { data: p2 } = await s.from('pessoas').select('nome, cpf_cnpj').eq('id', INOVA).maybeSingle()
console.log('\nINOVA agora:', JSON.stringify(p2))
const destinos = await resolverPixDoDia(s, LOJA, c?.aberto_em ?? '2026-12-17T11:04:11.211297+00:00')
for (const d of destinos) console.log(` ${d.propria ? '[conta nossa]' : d.fornecedorId ? '[FORNECEDOR]' : '[não id]'} ${d.nome} · R$ ${brl(d.total)} · ${d.comprovantes} comprovante(s)${d.fornecedorNome ? ` → ${d.fornecedorNome}` : ''}`)
const { data: pend2 } = await s.from('lancamentos').select('valor, descricao').eq('pessoa_id', INOVA).eq('tipo', 'pagar').eq('status', 'pendente').eq('loja_id', LOJA).order('data_vencimento')
console.log('\ndívida do INOVA em Teresópolis agora:', (pend2 ?? []).map((l) => `R$ ${brl(l.valor)}`).join(' | '))
console.log('backup + DESFAZER:', arquivo)
