// Bot de ESTORNO (Pix de saída) — testes da leitura, da data e do furo de duplicado.
// Roda com: node --import ./test/alias.mjs test/pix-saida-bot.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { diaDoCampo, diaDoIdE2E, statusServeDeProva } from '@/lib/pix-saida'
import { normalizarLeitura, normalizarLeituras, parseValor } from '@/lib/pix-saida-bot'

// IDs reais que passaram pelo bot em novembro/2026.
const ID_77 = 'E08561701202611272324ZZ5M5YHGRRN'
const ID_110 = 'E18236120202611281935s17e07a0644'
// ID com 3 caracteres a menos (29 em vez de 32): foi assim que a IA leu um deles em
// 27/11/2026. Não serve para tirar data — e o robô agora sabe disso.
const ID_TORTO = 'E08561202611272324ZZ5M5YHGRRN'

test('data do Pix sai do ID E2E, não da leitura da imagem', () => {
  assert.equal(diaDoIdE2E(ID_77), '2026-11-27')
  assert.equal(diaDoIdE2E(ID_110), '2026-11-28')
  assert.equal(diaDoIdE2E(ID_77.toLowerCase()), '2026-11-27', 'minúscula também vale')
})

test('ID sem formato ou com data impossível não inventa data', () => {
  assert.equal(diaDoIdE2E(null), null)
  assert.equal(diaDoIdE2E(''), null)
  assert.equal(diaDoIdE2E('E123'), null)
  assert.equal(diaDoIdE2E(ID_TORTO), null, 'ID encurtado pela leitura não vira data errada')
  assert.equal(diaDoIdE2E('E12345678202613450000'), null, 'mês 13 não existe')
  assert.equal(diaDoIdE2E('E12345678201901010000'), null, 'ano fora da janela')
})

test('leitura com data errada da IA perde para a data do ID', () => {
  // Caso real de 28/11/2026: Pix do ID ...20261128... lido como 2026-01-20.
  const l = normalizarLeitura(JSON.stringify({ valor: 210, data: '2026-01-20', transacao_id: ID_110, destinatario: 'LUCIANA' }))
  assert.equal(l.dia, '2026-11-28')
  assert.equal(l.valor, 210)
})

test('sem ID, a data da imagem vale', () => {
  assert.equal(normalizarLeitura(JSON.stringify({ valor: 10, data: '2026-11-28' })).dia, '2026-11-28')
  assert.equal(normalizarLeitura(JSON.stringify({ valor: 10, data: '28/11/2026' })).dia, '2026-11-28', 'dia/mês/ano do print')
  assert.equal(normalizarLeitura(JSON.stringify({ valor: 10 })).dia, null)
})

test('data em formato brasileiro é entendida (antes voltava nulo e virava "hoje")', () => {
  assert.equal(diaDoCampo('28/11/2026'), '2026-11-28')
  assert.equal(diaDoCampo('1/2/2026'), '2026-02-01')
  assert.equal(diaDoCampo('32/11/2026'), null)
  assert.equal(diaDoCampo('2026-11-28'), '2026-11-28')
})

test('status que NÃO servem de prova do mesmo Pix', () => {
  for (const s of ['duplicado', 'apagado', 'entrada_ignorada', 'nao_comprovante', 'cartao_incompleto', 'DUPLICADO']) {
    assert.equal(statusServeDeProva(s), false, s)
  }
})

test('status que servem de prova — inclusive sem_par, que era o furo', () => {
  // O mesmo Pix ficou 3× em 'sem_par' porque o filtro antigo só olhava
  // conciliado/casado. Qualquer linha viva é prova.
  for (const s of ['recebido', 'sem_par', 'casado', 'ambiguo', 'anotado', 'conciliado', 'ignorado']) {
    assert.equal(statusServeDeProva(s), true, s)
  }
  assert.equal(statusServeDeProva(null), true, 'status nulo ainda conta')
})

test('valor é lido do jeito que o print escreve', () => {
  assert.equal(parseValor('R$ 1.234,56'), 1234.56)
  assert.equal(parseValor('R$ 77,00'), 77)
  assert.equal(parseValor('210.00'), 210)
  assert.equal(parseValor('1,5'), 1.5)
  assert.equal(parseValor(''), null)
  assert.equal(parseValor(null), null)
  assert.equal(parseValor('sem valor'), null)
})

test('entrada inválida não derruba o robô (erro de leitura vira leitura vazia)', () => {
  for (const entrada of ['', 'nada aqui', '{"valor": 10', 'null', '[]', '{}']) {
    const l = normalizarLeitura(entrada)
    assert.equal(l.valor, null, `entrada: ${entrada}`)
    assert.equal(l.transacaoId, null, `entrada: ${entrada}`)
  }
  const lista = normalizarLeituras('{"comprovantes": [{"valor": 10}]}')
  assert.equal(lista.comprovantes.length, 1)
  const vazia = normalizarLeituras('não é json')
  assert.equal(vazia.comprovantes.length, 0)
  assert.equal(vazia.cartoes.length, 0)
})

test('print com dois comprovantes devolve os dois, cada um com sua data do ID', () => {
  const bruto = JSON.stringify({
    comprovantes: [
      { valor: 15, transacao_id: ID_77, data: '2026-01-01' },
      { valor: 77, transacao_id: ID_110, data: '2026-01-01' },
    ],
  })
  const { comprovantes } = normalizarLeituras(bruto)
  assert.equal(comprovantes.length, 2)
  assert.deepEqual(comprovantes.map((c) => c.dia), ['2026-11-27', '2026-11-28'])
  assert.deepEqual(comprovantes.map((c) => c.valor), [15, 77])
})
