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
