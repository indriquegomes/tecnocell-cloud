// REGRA: rascunho do PDV é por operador E por loja, e rascunho ilegível nunca trava a
// tela. Ver app/painel/pdv/rascunho.ts.
// Defeito que gerou o teste: o PDV só enxerga a loja ativa do seletor do topo; o
// rascunho de Teresópolis era lido em Petrópolis, não passava na conferência de loja e a
// tela ficava presa no carregando (não abria nem para vender).
import test from 'node:test'
import assert from 'node:assert/strict'

import { escolherRascunho, chaveRascunho, chaveRascunhoAntiga } from '@/app/painel/pdv/rascunho'

const PETROPOLIS = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
const TERESOPOLIS = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'
const USER = 'u1'

function rascunho(lojaId: string, atualizadoEm = 1) {
  return JSON.stringify({ v: 1, atualizadoEm, carrinho: [], pagamentos: [], pessoas: [], produtos: [], lojaId })
}

function leitor(mapa: Record<string, string>) {
  return (chave: string) => mapa[chave] ?? null
}

test('rascunho da loja aberta volta', () => {
  const achado = escolherRascunho(USER, [PETROPOLIS], leitor({ [chaveRascunho(USER, PETROPOLIS)]: rascunho(PETROPOLIS) }))
  assert.equal(achado.tipo, 'ok')
})

test('rascunho de outra loja não é lido como inválido — fica guardado', () => {
  // Teresópolis guardado, tela aberta em Petrópolis: não restaura, não acusa corrupção.
  const achado = escolherRascunho(USER, [PETROPOLIS], leitor({ [chaveRascunho(USER, TERESOPOLIS)]: rascunho(TERESOPOLIS) }))
  assert.equal(achado.tipo, 'vazio')
})

test('chave antiga (sem loja) de outra loja avisa qual loja é', () => {
  const achado = escolherRascunho(USER, [PETROPOLIS], leitor({ [chaveRascunhoAntiga(USER)]: rascunho(TERESOPOLIS) }))
  assert.deepEqual(achado, { tipo: 'outraLoja', loja: TERESOPOLIS })
})

test('chave antiga da loja aberta é restaurada e marcada como antiga (migra)', () => {
  const achado = escolherRascunho(USER, [PETROPOLIS], leitor({ [chaveRascunhoAntiga(USER)]: rascunho(PETROPOLIS) }))
  assert.equal(achado.tipo, 'ok')
  assert.equal(achado.tipo === 'ok' && achado.antiga, true)
})

test('JSON quebrado ou formato antigo é corrompido — e a tela abre avisando', () => {
  assert.equal(escolherRascunho(USER, [PETROPOLIS], leitor({ [chaveRascunho(USER, PETROPOLIS)]: '{quebrado' })).tipo, 'corrompido')
  const v0 = JSON.stringify({ carrinho: [] })
  assert.equal(escolherRascunho(USER, [PETROPOLIS], leitor({ [chaveRascunho(USER, PETROPOLIS)]: v0 })).tipo, 'corrompido')
})

test('com duas lojas na tela vale o rascunho mexido por último', () => {
  const mapa = {
    [chaveRascunho(USER, PETROPOLIS)]: rascunho(PETROPOLIS, 100),
    [chaveRascunho(USER, TERESOPOLIS)]: rascunho(TERESOPOLIS, 200),
  }
  const achado = escolherRascunho(USER, [PETROPOLIS, TERESOPOLIS], leitor(mapa))
  assert.equal(achado.tipo, 'ok')
  assert.equal(achado.tipo === 'ok' && achado.dado.lojaId, TERESOPOLIS)
})

test('rascunho válido de outra loja é preferido a um corrompido', () => {
  const mapa = {
    [chaveRascunho(USER, PETROPOLIS)]: '{quebrado',
    [chaveRascunho(USER, TERESOPOLIS)]: rascunho(TERESOPOLIS, 5),
  }
  const achado = escolherRascunho(USER, [PETROPOLIS, TERESOPOLIS], leitor(mapa))
  assert.equal(achado.tipo, 'ok')
})

test('rascunho de outro operador não é lido', () => {
  const achado = escolherRascunho('u2', [PETROPOLIS], leitor({ [chaveRascunho(USER, PETROPOLIS)]: rascunho(PETROPOLIS) }))
  assert.equal(achado.tipo, 'vazio')
})
