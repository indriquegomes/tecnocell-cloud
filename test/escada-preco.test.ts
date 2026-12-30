// Escada de preço — custo → tabela 1 → tabela 2 → varejo.
// Roda com: node --import ./test/alias.mjs test/escada-preco.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  problemasDaEscada,
  escadaEmOrdem,
  problemasTexto,
  motivoEscadaLabel,
  MOTIVO_LIBERADO_PELO_DONO,
} from '@/lib/escada-preco'

// O exemplo que o dono deu: custo 100, tabela 1 110, tabela 2 120, varejo 130.
const exemplo = { custo: 100, atacado1: 110, atacado2: 120, varejo: 130 }

test('a escada do exemplo do dono está em ordem', () => {
  assert.deepEqual(problemasDaEscada(exemplo), [])
  assert.equal(escadaEmOrdem(exemplo), true)
})

test('sem custo não há o que acusar (cadastro nasce sem custo)', () => {
  assert.deepEqual(problemasDaEscada({ custo: 0, atacado1: 110, atacado2: 120, varejo: 130 }), [])
  assert.deepEqual(problemasDaEscada({ atacado1: 110 }), [])
})

test('preço zerado conta como não informado e não trava o cadastro', () => {
  assert.deepEqual(problemasDaEscada({ custo: 100, atacado1: 0, atacado2: 0, varejo: 0 }), [])
  assert.equal(escadaEmOrdem({ custo: 100, atacado1: 110, atacado2: 0, varejo: 0 }), true)
})

test('tabela 1 no custo ou abaixo dele', () => {
  const noCusto = problemasDaEscada({ ...exemplo, atacado1: 100 })
  assert.equal(noCusto.length, 1)
  assert.equal(noCusto[0].chave, 'tabela_1_no_custo')
  assert.match(noCusto[0].texto, /Tabela 1/)

  const abaixo = problemasDaEscada({ ...exemplo, atacado1: 95 })
  assert.deepEqual(abaixo.map((p) => p.chave), ['tabela_1_no_custo'])
})

test('varejo no custo ou abaixo dele é prejuízo na certa', () => {
  const r = problemasDaEscada({ custo: 100, atacado1: 110, atacado2: 120, varejo: 100 })
  assert.ok(r.some((p) => p.chave === 'varejo_no_custo'))
  assert.ok(r.some((p) => p.chave === 'varejo_abaixo_da_2'))
})

test('tabela 2 abaixo da tabela 1', () => {
  const r = problemasDaEscada({ custo: 100, atacado1: 120, atacado2: 110, varejo: 130 })
  assert.deepEqual(r.map((p) => p.chave), ['tabela_2_abaixo_da_1'])
})

test('varejo abaixo da tabela 2', () => {
  const r = problemasDaEscada({ custo: 100, atacado1: 110, atacado2: 120, varejo: 115 })
  assert.deepEqual(r.map((p) => p.chave), ['varejo_abaixo_da_2'])
})

test('varejo um fiapo abaixo da tabela 2 é arredondamento de vitrine e não é quebra', () => {
  // 59,90 contra tabela 2 de 61,00 (1,8%) é preço de vitrine, não degrau furrado.
  assert.deepEqual(problemasDaEscada({ custo: 30, atacado1: 45, atacado2: 61, varejo: 59.9 }), [])
  assert.equal(escadaEmOrdem({ custo: 30, atacado1: 45, atacado2: 61, varejo: 59.9 }), true)
  // passou de 2% volta a ser quebra
  const acimaDoLimite = problemasDaEscada({ custo: 30, atacado1: 45, atacado2: 61, varejo: 59 })
  assert.deepEqual(acimaDoLimite.map((p) => p.chave), ['varejo_abaixo_da_2'])
})

test('escada colapsada no custo acusa tabela 1 e varejo no custo', () => {
  const r = problemasDaEscada({ custo: 25, atacado1: 25, atacado2: 25, varejo: 25 })
  assert.deepEqual(r.map((p) => p.chave).sort(), ['tabela_1_no_custo', 'varejo_no_custo'].sort())
})

test('degrau igual ao anterior não é degrau abaixo: só a igualdade no custo trava', () => {
  // varejo igual à tabela 2 é comum no catálogo (244 itens) e não é prejuízo.
  assert.equal(escadaEmOrdem({ custo: 100, atacado1: 110, atacado2: 120, varejo: 120 }), true)
})

test('não é porcentagem: salto grande em degrau válido passa', () => {
  // custo 0,01 e varejo 24,90 é escada em ordem (o custo é que está errado, e
  // disso cuida outro conferente) — a regra da escada não reprova.
  assert.equal(escadaEmOrdem({ custo: 0.01, atacado1: 12, atacado2: 27, varejo: 24.9 }), false) // varejo < tabela 2
  assert.equal(escadaEmOrdem({ custo: 0.01, atacado1: 12, atacado2: 20, varejo: 24.9 }), true)
})

test('texto junto sai legível para o dono', () => {
  const t = problemasTexto(problemasDaEscada({ custo: 100, atacado1: 90, atacado2: 120, varejo: 130 }))
  assert.ok(t.includes('Tabela 1 em R$'), t)
  assert.ok(t.includes('90,00'), t)
  assert.ok(t.includes('100,00'), t)
})

test('rótulo do motivo especial do dono', () => {
  assert.equal(motivoEscadaLabel(MOTIVO_LIBERADO_PELO_DONO), 'Liberado pelo dono')
  assert.equal(motivoEscadaLabel('promocao'), 'Promoção')
})
