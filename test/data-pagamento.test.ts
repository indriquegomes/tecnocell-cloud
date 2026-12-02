// A conta de devolução nasce paga: se `data_pagamento` vier como DATE (00:00 UTC), em
// São Paulo ela aparece 21h do DIA ANTERIOR — Caixa e Financeiro leem dias diferentes.
// Roda com: node --import ./test/alias.mjs test/data-pagamento.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { consertoDoInstante, meioDiaSP, precisaMeioDia } from '../lib/data-pagamento.ts'

test('reconhece DATE gravado em coluna de instante (meia-noite UTC)', () => {
  assert.equal(precisaMeioDia('2026-12-02T00:00:00+00:00'), true)
  assert.equal(precisaMeioDia('2026-11-30T00:00:00+00:00'), true)
})

test('instante de verdade não é tocado', () => {
  assert.equal(precisaMeioDia('2026-11-30T14:10:11+00:00'), false)
  assert.equal(precisaMeioDia('2026-11-30T11:26:19.879299+00:00'), false)
  assert.equal(precisaMeioDia(null), false)
  assert.equal(precisaMeioDia(''), false)
})

test('meio-dia de São Paulo é o dia certo em qualquer fuso', () => {
  const instante = meioDiaSP('2026-11-30')
  // guardado em UTC (o banco é UTC): 15:00Z
  assert.equal(new Date(instante).toISOString(), '2026-11-30T15:00:00.000Z')
  // exibido em São Paulo: 30/11 ao meio-dia — nunca 29/11
  const emSP = new Date(instante).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  assert.match(emSP, /^30\/11\/2026, 12:00/)
})

test('o dia não anda nem virando o dia em UTC', () => {
  // 12:00 SP = 15:00 UTC no MESMO dia (21h seria o dia anterior)
  const dia = new Date(meioDiaSP('2026-12-31')).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  assert.equal(dia, '2026-12-31')
})

test('conserto do instante: só mexe no que está em 00:00, e para o mesmo dia', () => {
  assert.equal(consertoDoInstante('2026-12-02T00:00:00+00:00'), '2026-12-02T12:00:00-03:00')
  assert.equal(consertoDoInstante('2026-11-30T00:00:00+00:00'), '2026-11-30T12:00:00-03:00')
  assert.equal(consertoDoInstante('2026-11-30T14:10:11+00:00'), null)
  assert.equal(consertoDoInstante(null), null)
})
