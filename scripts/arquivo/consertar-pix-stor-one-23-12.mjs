// CONSERTA A CLASSIFICAÇÃO DO PIX DE TERESÓPOLIS (23/12/2026) — antes de fechar o caixa.
//
// O que está errado: a chave 67.262.680/0001-92 é a STOR ONE LTDA, onde os clientes pagam
// (todos os comprovantes "STOR ONE LTDA" trazem esse CNPJ). Mas a ficha do H2O também está
// com esse CNPJ e com essa chave PIX cadastrada, e as contas principais passaram a ter as
// chaves das lojas (38.216.415/0001-70 e 69.719.272/0001-42). Resultado: o PIX do dia
// resolve os comprovantes da STOR ONE como FORNECEDOR H2O e, no fechamento, abateria
// R$ 751,00 da dívida do H2O com dinheiro que é nosso.
//
// O que este script faz:
//   1. tira o CNPJ/chave da STOR ONE da ficha do H2O (pessoas.cpf_cnpj, pessoas.chave_pix)
//      e desliga a linha de chave PIX do H2O que apontava para a STOR ONE;
//   2. cadastra a chave da STOR ONE numa conta DESATIVADA — assim o app volta a reconhecer
//      o comprovante da STOR ONE como conta própria, sem mexer na chave que o bot usa hoje
//      (o PIX do dia de Teresópolis continua sendo 69.719.272/0001-42).
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node --import ./test/alias.mjs scripts/arquivo/consertar-pix-stor-one-23-12.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')

const H2O = '698ca68bab433fc39fef7b75'
const CHAVE_H2O = '64ee28c7-6419-44d8-8a3e-db6e0e4a4cb1'
const LOJA_PET = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
const CHAVE_STOR = '67262680000192'

const { data: h2o } = await s.from('pessoas').select('id, nome, cpf_cnpj, chave_pix, tipo, ativo').eq('id', H2O).maybeSingle()
const { data: chaveH2o } = await s.from('pessoa_chaves_pix').select('*').eq('id', CHAVE_H2O).maybeSingle()
const { data: contas } = await s.from('contas').select('id, nome, chave_pix, titular, ativa, loja_id').not('chave_pix', 'is', null)
console.log('H2O:', JSON.stringify(h2o))
console.log('chave do H2O:', JSON.stringify(chaveH2o))
console.log('contas com chave:', JSON.stringify(contas))

const jaTemStor = (contas ?? []).some((c) => String(c.chave_pix ?? '').replace(/\D/g, '') === CHAVE_STOR)
console.log('\njá existe conta com a chave da STOR ONE?', jaTemStor)

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-pix-stor-one-23-12-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  h2o_antes: h2o,
  chave_h2o_antes: chaveH2o,
  contas_antes: contas ?? [],
  DESFAZER: `update pessoas set cpf_cnpj='${h2o?.cpf_cnpj ?? ''}', chave_pix='${h2o?.chave_pix ?? ''}' where id='${H2O}'; update pessoa_chaves_pix set ativo=true where id='${CHAVE_H2O}'; delete da conta criada com chave ${CHAVE_STOR}`,
}, null, 1))

// 1. H2O sem o CNPJ/chave da STOR ONE
const { error: e1 } = await s.from('pessoas').update({ cpf_cnpj: null, chave_pix: null }).eq('id', H2O)
if (e1) throw new Error('pessoas H2O: ' + e1.message)
const { error: e2 } = await s.from('pessoa_chaves_pix').update({ ativo: false }).eq('id', CHAVE_H2O)
if (e2) throw new Error('chave PIX do H2O: ' + e2.message)
console.log('H2O sem o CNPJ/chave da STOR ONE')

// 2. chave da STOR ONE registrada numa conta desativada
if (!jaTemStor) {
  const { error: e3 } = await s.from('contas').insert({
    nome: 'STOR ONE LTDA — chave antiga (PIX de cliente)',
    tipo: 'banco',
    ativa: false,
    saldo_inicial: 0,
    loja_id: LOJA_PET,
    chave_pix: CHAVE_STOR,
    titular: 'STOR ONE LTDA',
  })
  if (e3) throw new Error('conta da STOR ONE: ' + e3.message)
  console.log('conta desativada da STOR ONE cadastrada (chave', CHAVE_STOR + ')')
}

const { data: contasDepois } = await s.from('contas').select('id, nome, chave_pix, titular, ativa').not('chave_pix', 'is', null)
console.log('\ncontas com chave agora:', JSON.stringify(contasDepois))
console.log('backup + DESFAZER:', arquivo)
