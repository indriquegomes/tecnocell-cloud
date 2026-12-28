// Pagamento duplicado — teste do porteiro que acha a linha gêmea do mesmo dia.
// Roda com: node --import ./test/alias.mjs test/pagamento-duplicado.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { acharPagamentoDuplicado, textoDuplicidade } from '@/lib/pagamento-duplicado'

const base = {
  valor: 854,
  categoria: 'Mercadoria',
  pessoaNome: 'H2O',
  pessoaId: 'h2o-id',
  dia: '2026-12-26',
}

const existentes = [
  { id: 'aaa11111-0000', valor: 854, status: 'pago', categoria: 'Mercadoria', pessoa_nome: 'H2O', pessoa_id: 'h2o-id', data_pagamento: '2026-12-26' },
  { id: 'bbb22222-0000', valor: 32, status: 'pago', categoria: 'Mercadoria', pessoa_nome: 'INOVA', pessoa_id: 'inova-id', data_pagamento: '2026-12-26' },
]

test('mesmo fornecedor, mesmo valor, mesmo dia, mesma categoria → acha a gêmea', () => {
  const d = acharPagamentoDuplicado({ ...base, existentes })
  assert.ok(d)
  assert.equal(d!.id, 'aaa11111-0000')
})

test('valor diferente não é duplicata', () => {
  assert.equal(acharPagamentoDuplicado({ ...base, valor: 854.01, existentes }), null)
})

test('fornecedor diferente não é duplicata', () => {
  assert.equal(acharPagamentoDuplicado({ ...base, pessoaNome: 'INOVA', pessoaId: 'inova-id', valor: 32, existentes })?.id, 'bbb22222-0000')
  assert.equal(acharPagamentoDuplicado({ ...base, pessoaNome: 'ADL', pessoaId: 'adl-id', existentes }), null)
})

test('outro dia não é duplicata do dia', () => {
  assert.equal(acharPagamentoDuplicado({ ...base, dia: '2026-12-27', existentes }), null)
})

test('linha pendente não conta como duplicata', () => {
  const pend = [{ ...existentes[0], status: 'pendente' }]
  assert.equal(acharPagamentoDuplicado({ ...base, existentes: pend }), null)
})

test('categoria diferente não é duplicata', () => {
  assert.equal(acharPagamentoDuplicado({ ...base, categoria: 'Aluguel', existentes }), null)
})

test('nome com acento e caixa diferente casa pelo nome normalizado', () => {
  const ex = [{ ...existentes[0], pessoa_nome: 'H2O  ', pessoa_id: null }]
  assert.ok(acharPagamentoDuplicado({ ...base, pessoaId: null, existentes: ex }))
})

test('texto da duplicidade diz o valor, o fornecedor e como confirmar', () => {
  const t = textoDuplicidade(existentes[0], 854)
  assert.match(t, /R\$ 854,00/)
  assert.match(t, /H2O/)
  assert.match(t, /confirmo/i)
})
