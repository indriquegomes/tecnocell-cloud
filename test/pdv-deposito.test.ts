// Venda só sai do depósito da loja — teste da trava do PDV.
// Roda com: node --import ./test/alias.mjs test/pdv-deposito.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { erroDepositoDaVenda } from '@/lib/pdv-deposito'

const LOJA = '63e4dc8ede713ef765366d69'
const ESTOQUE = '666083c9e63f9e10ac7f3092'

const base = {
  depositoId: LOJA,
  depositoPadraoLoja: LOJA,
  nomeDeposito: 'TERESÓPOLIS LOJA',
  nomeDepositoPadrao: 'TERESÓPOLIS LOJA',
  isMaster: false,
} as const

test('vendedora vendendo do depósito da loja passa', () => {
  assert.equal(erroDepositoDaVenda({ ...base }), null)
})

test('vendedora vendendo do depósito de guarda é recusada — foi assim que 24 peças saíram do estoque em novembro', () => {
  const erro = erroDepositoDaVenda({
    ...base,
    depositoId: ESTOQUE,
    nomeDeposito: 'TERESÓPOLIS ESTOQUE',
  })
  assert.ok(erro)
  assert.match(erro!, /depósito de guarda/)
  assert.match(erro!, /Remessas/)
})

test('o master continua podendo vender de outro depósito', () => {
  assert.equal(erroDepositoDaVenda({ ...base, depositoId: ESTOQUE, isMaster: true }), null)
})

test('sem depósito escolhido a venda não anda', () => {
  assert.match(erroDepositoDaVenda({ ...base, depositoId: '' })!, /Depósito não selecionado/)
})

test('loja sem depósito padrão configurado não trava a venda', () => {
  assert.equal(erroDepositoDaVenda({ ...base, depositoId: ESTOQUE, depositoPadraoLoja: null }), null)
})

// Depósito de outra loja — 09/12/2026: logado em Teresópolis, a venda saía do estoque
// de Petrópolis porque a loja do servidor vinha do depósito escolhido, não da loja ativa.
const PETROPOLIS = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
const TERESOPOLIS = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'

test('venda na loja ativa com depósito da MESMA loja passa', () => {
  assert.equal(erroDepositoDaVenda({ ...base, depositoLojaId: TERESOPOLIS, lojaAtivaId: TERESOPOLIS, nomeLojaAtiva: 'Teresópolis' }), null)
})

test('depósito de outra loja é recusado mesmo para o master', () => {
  const erro = erroDepositoDaVenda({
    ...base,
    isMaster: true,
    depositoId: ESTOQUE,
    nomeDeposito: 'PETRÓPOLIS ESTOQUE',
    depositoLojaId: PETROPOLIS,
    lojaAtivaId: TERESOPOLIS,
    nomeLojaAtiva: 'Teresópolis',
  })
  assert.ok(erro)
  assert.match(erro!, /outra loja/)
  assert.match(erro!, /Teresópolis/)
})

test('sem loja ativa (sessão sem loja) a trava de loja não se aplica', () => {
  assert.equal(erroDepositoDaVenda({ ...base, depositoLojaId: PETROPOLIS, lojaAtivaId: null }), null)
})
