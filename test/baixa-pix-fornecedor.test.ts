// Trava da baixa repetida do PIX do dia (30/12/2026, ZL R$ 447,00 duas vezes).
// Roda com: node --import ./test/alias.mjs test/baixa-pix-fornecedor.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { erroBaixaPixRepetida } from '@/lib/baixa-pix-fornecedor'

test('primeira baixa do PIX do dia passa', () => {
  assert.equal(erroBaixaPixRepetida({ valor: 447, resolvido: 447, jaAbatido: 0, nomeFornecedor: 'ZL' }), null)
})

test('segunda baixa do mesmo valor é recusada (é o caso de 30/12)', () => {
  const e = erroBaixaPixRepetida({ valor: 447, resolvido: 447, jaAbatido: 447, nomeFornecedor: 'ZL' })
  assert.ok(e)
  assert.match(e!, /já teve baixa completa/)
})

test('baixa maior que o restante é recusada e diz o quanto falta', () => {
  const e = erroBaixaPixRepetida({ valor: 300, resolvido: 500, jaAbatido: 400, nomeFornecedor: 'ZL' })
  assert.ok(e)
  assert.match(e!, /100,00/)
})

test('baixa dentro do restante passa (PIX resolvido em duas partes)', () => {
  assert.equal(erroBaixaPixRepetida({ valor: 300, resolvido: 500, jaAbatido: 200, nomeFornecedor: 'ZL' }), null)
})

test('sem PIX do dia resolvido não trava (a dívida em aberto continua sendo o limite)', () => {
  assert.equal(erroBaixaPixRepetida({ valor: 447, resolvido: 0, jaAbatido: 0, nomeFornecedor: 'ZL' }), null)
})

test('valor zero ou negativo não trava', () => {
  assert.equal(erroBaixaPixRepetida({ valor: 0, resolvido: 447, jaAbatido: 0, nomeFornecedor: 'ZL' }), null)
})
