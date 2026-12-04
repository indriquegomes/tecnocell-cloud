// Cliente bloqueado para compra — teste da trava do PDV.
// Roda com: node --import ./test/alias.mjs test/bloqueio-venda.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { erroClienteBloqueado } from '@/lib/bloqueio-venda'

test('cliente sem bloqueio vende normalmente', () => {
  assert.equal(erroClienteBloqueado({ bloqueado: false, motivo: 'deve R$ 80' }, false), null)
  assert.equal(erroClienteBloqueado(null, false), null)
  assert.equal(erroClienteBloqueado(undefined, false), null)
})

test('cliente bloqueado sem liberação é recusado e o motivo aparece na mensagem', () => {
  const erro = erroClienteBloqueado({ bloqueado: true, motivo: 'DEVE R$ 80 HÁ 74 DIAS' }, false)
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
  assert.match(erro!, /DEVE R\$ 80 HÁ 74 DIAS/)
  assert.match(erro!, /senha de liberação/)
})

test('bloqueado sem motivo escrito na ficha a venda continua recusada', () => {
  const erro = erroClienteBloqueado({ bloqueado: true, motivo: null }, false)
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
})

test('senha de liberação conferida no servidor deixa a venda passar', () => {
  assert.equal(erroClienteBloqueado({ bloqueado: true, motivo: 'calote' }, true), null)
})

test('liberação NÃO vale para cliente sem bloqueio nenhum (não inventa bloqueio)', () => {
  assert.equal(erroClienteBloqueado({ bloqueado: false }, true), null)
})
